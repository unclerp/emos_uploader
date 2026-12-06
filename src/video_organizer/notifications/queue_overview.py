"""持久的 Telegram 队列总览，每轮在原消息中追加完成片单。"""

import re
import time
from collections import Counter
from datetime import datetime
from pathlib import Path

from ..core.post_upload import blocked_by_cancellation
from ..database.models import (
    DownloadFileBinding,
    PostUploadAction,
    TelegramDelivery,
    TelegramQueueItem,
    TelegramQueueRun,
    UploadTask,
)
from ..database.session import get_session_local
from .queue_media import completed_media_lines, summary_pages
from .telegram import digest, enabled

TERMINAL = {"completed", "skipped", "failed", "cancelled", "paused"}
CURRENT_FILE = "当前 "
_EPISODE = re.compile(r"(?i)(?<![a-z0-9])s\d{1,3}e\d{1,4}(?![a-z0-9])")


def display_filename(path):
    name = " ".join(Path(path).name.splitlines())
    head, tail = 47, 40
    if len(name) <= head + tail + 1:
        return name
    episode = _EPISODE.search(name)
    if episode and episode.end() > head and episode.start() < len(name) - tail:
        label = episode.group()
        end = name[max(len(name) - tail, episode.end()):]
        return f"{name[:head - len(label) - 1]}…{label}…{end}"
    return f"{name[:head]}…{name[-tail:]}"


def message_entities(text):
    """按最终发送正文的 UTF-16 偏移，仅把正在处理的文件名标为行内代码。"""
    entities = []
    offset = 0
    for line in text.split("\n"):
        if line.startswith((CURRENT_FILE, "当前：")):
            name, separator, _ = line[len(CURRENT_FILE):].rpartition(" · ")
            if separator and name:
                entities.append(
                    {
                        "type": "code",
                        "offset": offset + len(CURRENT_FILE),
                        "length": len(name.encode("utf-16-le")) // 2,
                    }
                )
        offset += len(line.encode("utf-16-le")) // 2 + 1
    return entities


def destination(config):
    return digest(
        "\0".join(
            str(config.get(k, "") or "").strip()
            for k in ("bot_token", "chat_id", "thread_id")
        )
    )


class QueueOverview:
    def __init__(self, dispatcher):
        self.dispatcher = dispatcher
        self.configs = {}
        self.next_tick = 0.0

    def configure(self, config):
        """热更新后停止旧目的地的总览投递，不补发启用前的历史任务。"""
        with self.dispatcher.lock, get_session_local()() as db:
            previous = self.configs
            self.configs = (
                {destination(config): dict(config)} if enabled(config, "queue") else {}
            )
            for key, old in previous.items():
                if key not in self.configs:
                    self._deliveries(db, old).filter(
                        TelegramDelivery.scope.like("queue-%")
                    ).update(
                        {TelegramDelivery.pending: False}, synchronize_session=False
                    )
            if (
                not enabled(config, "queue")
                and config.get("bot_token")
                and config.get("chat_id")
            ):
                self._deliveries(db, config).filter(
                    TelegramDelivery.scope.like("queue-%")
                ).update({TelegramDelivery.pending: False}, synchronize_session=False)
            if enabled(config, "queue"):
                runs = (
                    db.query(TelegramQueueRun)
                    .filter_by(destination=destination(config), finished_at=None)
                    .all()
                )
                for run in runs:
                    run.last_text = ""
                active = [
                    row[0]
                    for row in db.query(UploadTask.id).filter(
                        UploadTask.status.in_(
                            ["queued", "processing", "uploading", "cancelling", "finalizing"]
                        )
                    )
                ]
            else:
                active = []
            db.commit()
        for task_id in active:
            self.track(config, task_id)
        self.next_tick = 0

    def track(self, config, task_id):
        if not enabled(config, "queue"):
            return
        with self.dispatcher.lock, get_session_local()() as db:
            if db.get(UploadTask, task_id) is None:
                return
            key = destination(config)
            self.configs[key] = dict(config)
            run = (
                db.query(TelegramQueueRun)
                .filter_by(destination=key, finished_at=None)
                .first()
            )
            if run is None:
                run = TelegramQueueRun(destination=key)
                db.add(run)
                db.flush()
            if db.get(TelegramQueueItem, (run.id, task_id)) is None:
                db.add(TelegramQueueItem(run_id=run.id, task_id=task_id))
            run.idle_since = None
            db.commit()
        self.dispatcher.register(config)
        self.dispatcher.wake.set()

    @staticmethod
    def _deliveries(db, config):
        return db.query(TelegramDelivery).filter_by(
            bot_key=digest(str(config["bot_token"]).strip()),
            chat_id=str(config["chat_id"]).strip(),
            thread_id=str(config.get("thread_id", "") or "").strip(),
        )

    def _state(self, db, run):
        tasks = (
            db.query(UploadTask)
            .join(TelegramQueueItem, TelegramQueueItem.task_id == UploadTask.id)
            .filter(TelegramQueueItem.run_id == run.id)
            .order_by(UploadTask.id)
            .all()
        )
        counts = Counter(task.status for task in tasks)
        active = [task for task in tasks if task.status not in TERMINAL | {"queued"}]
        actions = (
            db.query(PostUploadAction)
            .join(
                DownloadFileBinding,
                DownloadFileBinding.group_key == PostUploadAction.identity,
            )
            .join(
                TelegramQueueItem,
                TelegramQueueItem.task_id == DownloadFileBinding.task_id,
            )
            .filter(TelegramQueueItem.run_id == run.id)
            .distinct()
            .all()
        )
        operations = Counter()
        for action in actions:
            if action.status == "waiting":
                if blocked_by_cancellation(db, action):
                    operations["blocked_cancelled"] += 1
                    continue
                blocked = {
                    status
                    for (status,) in db.query(UploadTask.status)
                    .join(
                        DownloadFileBinding,
                        DownloadFileBinding.task_id == UploadTask.id,
                    )
                    .filter(
                        DownloadFileBinding.group_key == action.identity,
                        UploadTask.status.in_(("failed", "paused")),
                    )
                    .distinct()
                }
                if "failed" in blocked:
                    operations["blocked"] += 1
                elif "paused" in blocked:
                    operations["blocked_paused"] += 1
                else:
                    operations["pending"] += 1
            elif action.status in ("moving", "deleting"):
                operations["pending"] += 1
            elif action.status == "failed":
                operations["failed"] += 1
            elif action.status in ("moved", "deleted"):
                operations["completed"] += 1
        return tasks, counts, active, operations

    def _text(self, run, tasks, counts, active, operations):
        total = len(tasks)
        ended = sum(counts[s] for s in TERMINAL)
        issues = counts["failed"] + operations["failed"] + operations["blocked"]
        label = (
            (
                "⚠️ 本轮结束，有失败待处理"
                if issues
                else "⚠️ 本轮结束，有暂停待处理" if counts["paused"]
                else "📋 本轮结束" if counts["cancelled"] else "✅ 本轮全部完成"
            )
            if run.finished_at
            else "📋 本轮队列总览"
        )
        filled = int(10 * ended / total) if total else 0
        lines = [
            label,
            f"已处理 {ended} / {total}",
            "▰" * filled + "▱" * (10 - filled),
            f"✅ 上传成功：{counts['completed']}",
            f"⏭️ 已跳过：{counts['skipped']}",
            f"❌ 上传失败：{counts['failed']}",
            f"⬆️ 正在处理：{len(active)}",
            f"⏳ 等待处理：{counts['queued']}",
        ]
        if counts["cancelled"]:
            lines.insert(6, f"🛑 已取消：{counts['cancelled']}")
        if counts["paused"]:
            lines.insert(6, f"⏸️ 已暂停：{counts['paused']}")
        for task in active[:8]:
            scope = f"task:{task.id}"
            progress = self.dispatcher.latest_progress.get(scope)
            detail = {"cancelling": "取消中", "finalizing": "正在确认上传结果"}.get(task.status) or (
                "100% · 等待最终确认"
                if progress is not None and progress >= 100
                else (
                    f"{progress:.1f}%"
                    if progress is not None
                    else "上传中" if task.status == "uploading" else "识别／处理中"
                )
            )
            lines.extend(("", f"{CURRENT_FILE}{display_filename(task.file_path)} · {detail}"))
            if progress is not None:
                filled_file = min(10, max(0, int(progress / 10)))
                lines.append("▰" * filled_file + "▱" * (10 - filled_file))
                details = self.dispatcher.latest_details.get(scope, "").splitlines()
                uploaded = next(
                    (line[:100] for line in details if line.startswith("已上传")),
                    "",
                )
                speed = ""
                if task.status == "uploading" and progress < 100:
                    speed = next(
                        (
                            line.partition("：")[2].strip()
                            for line in details
                            if line.startswith(("平均速度：", "速度："))
                        ),
                        "",
                    )
                if uploaded and speed:
                    lines.append(f"{uploaded} · {speed}")
                elif uploaded or speed:
                    lines.append(uploaded or f"速度：{speed}")
        if len(active) > 8:
            lines.append(f"另有 {len(active) - 8} 个文件正在处理")
        if operations:
            lines.extend(
                [
                    f"📦 上传后操作：等待／执行中 {operations['pending']} 个种子",
                    f"已完成 {operations['completed']} · 失败 {operations['failed']} · 被上传失败阻塞 {operations['blocked']}",
                ]
            )
            if operations["blocked_cancelled"]:
                lines.append(f"被上传取消阻塞 {operations['blocked_cancelled']}")
            if operations["blocked_paused"]:
                lines.append(f"被上传暂停阻塞 {operations['blocked_paused']}")
        if active:
            lines.append("")
        lines.append(f"本轮开始：{run.started_at:%m-%d %H:%M}")
        return "\n".join(lines)

    def tick(self, now=None):
        """后台刷新，单条总览最多每五秒编辑一次，结束立即更新。"""
        if not self.configs:
            return
        now = now or datetime.now()
        if time.monotonic() < self.next_tick:
            return
        self.next_tick = time.monotonic() + 1
        with self.dispatcher.lock, get_session_local()() as db:
            for key, config in list(self.configs.items()):
                runs = (
                    db.query(TelegramQueueRun)
                    .filter_by(destination=key)
                    .filter(
                        (TelegramQueueRun.finished_at.is_(None))
                        | (TelegramQueueRun.summary_queued.is_(False))
                    )
                    .all()
                )
                for run in runs:
                    published_at = now
                    if (
                        run.finished_at
                        and run.last_text
                        and run.last_published_at
                        and run.last_published_at >= run.finished_at
                    ):
                        # 升级前已生成最终总览的轮次，沿用冻结的统计和时间。
                        text, published_at = run.last_text, run.last_published_at
                    else:
                        tasks, counts, active, operations = self._state(db, run)
                        if not run.finished_at:
                            busy = active or counts["queued"] or operations["pending"]
                            if busy:
                                run.idle_since = None
                            elif run.idle_since is None:
                                run.idle_since = now
                            elif (now - run.idle_since).total_seconds() >= int(
                                config.get("queue_idle_seconds", 120)
                            ):
                                run.finished_at = now
                        text = self._text(run, tasks, counts, active, operations)

                    if run.finished_at:
                        self._stage_finished(db, config, run, text, published_at)
                    elif text != run.last_text and (
                        run.last_published_at is None
                        or (now - run.last_published_at).total_seconds() >= 5
                    ):
                        if self.dispatcher.stage(
                            db,
                            config,
                            f"queue-overview:{run.id}",
                            text + f"\n更新于 {now:%H:%M:%S}",
                            terminal=False,
                            restart=True,
                        ):
                            run.last_text, run.last_published_at = text, now
            db.commit()

    def _stage_finished(self, db, config, run, text, published_at):
        # 和结束状态一同提交，重启后由原投递记录继续编辑同一条消息。
        pages = summary_pages(
            text + f"\n更新于 {published_at:%H:%M:%S}",
            completed_media_lines(db, run),
        )
        self.dispatcher.stage(db, config, f"queue-overview:{run.id}", pages[0])
        for page, content in enumerate(pages[1:], start=1):
            self.dispatcher.stage(
                db, config, f"queue-final-extra:{run.id}:{page}", content
            )
        run.last_text = text
        run.last_published_at = published_at
        run.summary_queued = True
