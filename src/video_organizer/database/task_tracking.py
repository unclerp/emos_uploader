"""上传任务汇总和尝试历史；原始 task_history 始终保留。"""

import hashlib
import json
import threading
from datetime import datetime, timedelta
from pathlib import Path

from sqlalchemy import and_, literal, or_

from ..core.retry_policy import EMOS_CHALLENGE, RETRY_DELAYS
from .models import TaskHistory, UploadTask, UploadAttempt, UploadPause
from .session import get_session_local

# SQLite 写入与同一进程内的首次任务创建串行化。
lock = threading.RLock()


class TaskCancelled(Exception):
    """工作线程或自动监控遇到已经取消的任务。"""


class TaskNotReady(Exception):
    """扫描到的任务还未到重试时间，或已经结束。"""


def _identity(path, targets):
    path = Path(path).absolute()
    stat = path.stat()
    fingerprint = f"{stat.st_size}:{stat.st_mtime_ns}"
    target = ",".join(
        sorted(set(targets.split(",") if isinstance(targets, str) else targets))
    )
    key = hashlib.sha256(f"{path}\0{fingerprint}\0{target}".encode()).hexdigest()
    return str(path), target, fingerprint, key


def _append(db, task, history, retry=None):
    if history.status == "failed" and retry and retry.pause_emos:
        history.status = "paused"
    db.flush()
    db.add(UploadAttempt(task_id=task.id, history_id=history.id))
    task.status = history.status
    task.error_message = history.error_message
    task.updated_at = history.end_time or history.start_time or datetime.now()
    task.next_retry_at = None
    retry_count = task.retry_count or 0
    if (
        history.status == "failed"
        and retry
        and retry.transient
        and retry_count < len(RETRY_DELAYS)
    ):
        due = task.updated_at + timedelta(seconds=RETRY_DELAYS[retry_count])
        task.next_retry_at = max(due, retry.retry_after) if retry.retry_after else due
    task.auto_retry = task.next_retry_at is not None
    task.attempt_count = (task.attempt_count or 0) + 1
    task.failure_count = (task.failure_count or 0) + (history.status == "failed")
    task.cleared = False


def migrate_history(db):
    """幂等导入旧记录；历史无目标和文件指纹，明确标为未知。"""
    rows = (
        db.query(TaskHistory)
        .outerjoin(UploadAttempt, UploadAttempt.history_id == TaskHistory.id)
        .filter(UploadAttempt.id.is_(None))
        .order_by(TaskHistory.id)
        .all()
    )
    for row in rows:
        key = hashlib.sha256(("legacy\0" + row.file_path).encode()).hexdigest()
        task = db.query(UploadTask).filter_by(identity=key).first()
        if task is None:
            task = UploadTask(identity=key, file_path=row.file_path, targets="unknown")
            db.add(task)
            db.flush()
        _append(db, task, row)
    db.commit()


def prepare_task(
    path,
    targets,
    task_id=None,
    status="processing",
    tmdb_override=None,
    telegram_config=None,
    allow_cancelled=True,
    admission=None,
    queue_source=None,
):
    path, target, fingerprint, key = _identity(path, targets)
    with lock, get_session_local()() as db:
        task = (
            db.get(UploadTask, task_id)
            if task_id
            else db.query(UploadTask).filter_by(identity=key).first()
        )
        if task_id and task is None:
            raise ValueError("任务不存在")
        retrying = False
        if task is not None:
            if task.status in ("cancelling", "cancelled") and not allow_cancelled:
                raise TaskCancelled()
            if admission:
                retrying = (
                    admission in ("qb", "scheduled")
                    and task.status == "failed"
                    and task.auto_retry
                    and task.next_retry_at is not None
                    and task.next_retry_at <= datetime.now()
                    and task.retry_count < len(RETRY_DELAYS)
                )
                manual_retry = (
                    admission == "retry"
                    and task.status in ("failed", "paused")
                    and task.next_retry_at is None
                )
                queued = task.status == "queued" and admission in ("qb", "scheduled")
                if not (retrying or manual_retry or queued):
                    raise TaskNotReady()
            if str(Path(task.file_path).absolute()) != path:
                raise ValueError("任务路径不匹配")
            if task.targets not in ("unknown", target):
                raise ValueError("上传目标已变更，请按当前配置新建任务")
            if task.fingerprint and task.fingerprint != fingerprint:
                raise ValueError("文件已经变化，请新建任务，不能覆盖原文件的失败记录")
            collision = db.query(UploadTask).filter_by(identity=key).first()
            if collision and collision.id != task.id:
                raise ValueError("当前文件已有独立任务，请重试对应任务")
            task.identity, task.targets, task.fingerprint = key, target, fingerprint
        else:
            if admission in ("scheduled", "retry"):
                raise TaskNotReady()
            task = UploadTask(
                identity=key, file_path=path, targets=target, fingerprint=fingerprint
            )
            db.add(task)
        if tmdb_override:
            task.tmdb_override = json.dumps(tmdb_override)
        if queue_source == "qb" or (queue_source and task.queue_source is None):
            task.queue_source = queue_source
        if retrying:
            task.retry_count += 1
        task.auto_retry, task.next_retry_at = False, None
        task.status, task.updated_at, task.cleared = status, datetime.now(), False
        db.commit()
        result = task.id
    if telegram_config:
        from ..notifications.telegram import track_queue_task

        track_queue_task(telegram_config, result)
    return result


def get_file_task(path, targets):
    """查询同一文件版本和目标的任务，供下载器重扫和重启去重使用。"""
    _, _, _, key = _identity(path, targets)
    with lock, get_session_local()() as db:
        task = db.query(UploadTask).filter_by(identity=key).first()
        if task is None:
            return None
        result = serialize(task)
        result["updated_at"] = task.updated_at
        result["auto_retry"] = task.auto_retry
        return result


def append_result(db, history, task_id=None, targets="unknown", retry=None):
    task = db.get(UploadTask, task_id) if task_id else None
    if task is None:
        try:
            path, target, fingerprint, key = _identity(history.file_path, targets)
        except OSError:
            path, target, fingerprint = history.file_path, targets, None
            key = hashlib.sha256(f"missing\0{path}\0{target}".encode()).hexdigest()
        task = db.query(UploadTask).filter_by(identity=key).first()
        if task is None:
            task = UploadTask(
                identity=key, file_path=path, targets=target, fingerprint=fingerprint
            )
            db.add(task)
            db.flush()
    _append(db, task, history, retry=retry)
    return task


def serialize(task):
    from ..core.post_upload import task_action

    return {
        "post_upload": task_action(task),
        "id": task.id,
        "path": task.file_path,
        "status": task.status,
        "error": task.error_message,
        "time": task.updated_at.isoformat() if task.updated_at else None,
        "targets": task.targets,
        "attempt_count": task.attempt_count,
        "failure_count": task.failure_count,
        "retry_count": task.retry_count,
        "next_retry_at": task.next_retry_at.astimezone().isoformat() if task.next_retry_at else None,
        "resolved": task.status in ("completed", "skipped") and task.failure_count > 0,
    }


def query_tasks(db, status=None, search=None):
    query = db.query(UploadTask).filter_by(cleared=False)
    if status == "resolved":
        query = query.filter(
            UploadTask.status.in_(["completed", "skipped"]),
            UploadTask.failure_count > 0,
        )
    elif status == "issues":
        query = query.filter(UploadTask.failure_count > 0)
    elif status == "failed":
        query = query.filter(
            or_(
                UploadTask.status == "paused",
                and_(
                    UploadTask.status.in_(["failed", "queued", "processing", "uploading"]),
                    UploadTask.failure_count > 0,
                ),
            ),
        )
    elif status == "active_processing":
        query = query.filter(
            UploadTask.status.in_(["processing", "uploading", "cancelling", "finalizing"])
        )
    elif status:
        query = query.filter(UploadTask.status == status)
    if search:
        query = query.filter(UploadTask.file_path.contains(search))
    return query


def get_attempts(task_id):
    with get_session_local()() as db:
        task = db.get(UploadTask, task_id)
        if task is None:
            return None
        rows = (
            db.query(TaskHistory)
            .join(UploadAttempt, UploadAttempt.history_id == TaskHistory.id)
            .filter(UploadAttempt.task_id == task_id)
            .order_by(TaskHistory.id)
            .all()
        )
        return {
            "task": serialize(task),
            "tmdb_override": (
                json.loads(task.tmdb_override) if task.tmdb_override else None
            ),
            "attempts": [
                {
                    "status": r.status,
                    "error": r.error_message,
                    "time": (
                        (r.end_time or r.start_time).isoformat()
                        if r.end_time or r.start_time
                        else None
                    ),
                }
                for r in rows
            ],
        }


def recover_interrupted(db):
    """进程重启后不把中断中的重试误报成已解决。"""
    legacy_pause = db.get(UploadPause, "emos")
    blocked = and_(
        UploadTask.status == "failed", UploadTask.error_message.contains(EMOS_CHALLENGE)
    )
    if legacy_pause:
        blocked = or_(
            blocked,
            UploadTask.status == "queued",
            and_(UploadTask.status == "failed", UploadTask.next_retry_at.is_not(None)),
        )
    db.query(UploadTask).filter(
        UploadTask.cleared.is_(False),
        (literal(",") + UploadTask.targets + ",").like("%,emos,%"),
        blocked,
    ).update(
        {
            UploadTask.status: "paused",
            UploadTask.error_message: EMOS_CHALLENGE,
            UploadTask.auto_retry: False,
            UploadTask.next_retry_at: None,
        },
        synchronize_session=False,
    )
    if legacy_pause:
        db.delete(legacy_pause)
    for task in db.query(UploadTask).filter_by(status="cancelling"):
        _append_cancellation(db, task)
    db.query(UploadTask).filter(
        UploadTask.auto_retry.is_(True), UploadTask.next_retry_at.is_(None)
    ).update({UploadTask.auto_retry: False})
    for task in db.query(UploadTask).filter(or_(
        UploadTask.status.in_(["processing", "uploading", "finalizing"]),
        and_(UploadTask.status == "queued", UploadTask.queue_source.is_(None)),
    )):
        finalizing = task.status == "finalizing"
        history = TaskHistory(
            file_path=task.file_path,
            status="failed",
            error_message=(
                "服务重启，上传确认结果未知，请检查远端后手动重试"
                if finalizing
                else "服务重启，前次处理未完成，请重试"
            ),
            end_time=datetime.now(),
        )
        db.add(history)
        _append(db, task, history)
    db.commit()


def list_ready_local_tasks():
    with get_session_local()() as db:
        tasks = db.query(UploadTask).filter(
            or_(UploadTask.queue_source != "qb", UploadTask.queue_source.is_(None)),
            or_(
                and_(UploadTask.status == "queued", UploadTask.queue_source == "local"),
                and_(
                    UploadTask.status == "failed",
                    UploadTask.auto_retry.is_(True),
                    UploadTask.next_retry_at <= datetime.now(),
                    UploadTask.retry_count < len(RETRY_DELAYS),
                ),
            ),
        )
        return [
            (task.id, task.file_path)
            for task in tasks.order_by(UploadTask.updated_at, UploadTask.id).limit(100)
        ]


def fail_waiting_task(task_id, reason):
    with lock, get_session_local()() as db:
        task = db.get(UploadTask, task_id)
        if task and (task.status == "queued" or (task.status == "failed" and task.auto_retry)):
            history = TaskHistory(
                file_path=task.file_path, status="failed", error_message=reason,
                end_time=datetime.now(),
            )
            db.add(history)
            _append(db, task, history)
            db.commit()


def set_task_status(task_id, status):
    with lock, get_session_local()() as db:
        task = db.get(UploadTask, task_id)
        if task and task.status in ("cancelling", "cancelled"):
            return False
        if task:
            task.status, task.updated_at = status, datetime.now()
            db.commit()
        return True


def check_cancellation(task_id):
    if not task_id:
        return
    with get_session_local()() as db:
        task = db.get(UploadTask, task_id)
        if task and task.status in ("cancelling", "cancelled"):
            raise TaskCancelled()


def _append_cancellation(db, task):
    history = TaskHistory(
        file_path=task.file_path, status="cancelled", end_time=datetime.now(),
        error_message=task.error_message if task.status == "failed" else None,
    )
    db.add(history)
    _append(db, task, history)


def cancel_task(task_id):
    """排队任务立即取消。工作线程中的任务在安全边界确认停止。"""
    with lock, get_session_local()() as db:
        task = db.get(UploadTask, task_id)
        if task is None:
            return None
        was_queued = task.status == "queued"
        if task.status in ("queued", "paused") or (task.status == "failed" and task.auto_retry):
            _append_cancellation(db, task)
            db.commit()
        elif task.status in ("processing", "uploading"):
            task.status, task.updated_at = "cancelling", datetime.now()
            task.auto_retry = False
            task.next_retry_at = None
            db.commit()
        elif task.status == "finalizing":
            raise ValueError("已开始向服务端确认上传结果，请等待确认完成")
        elif task.status not in ("cancelling", "cancelled"):
            raise ValueError("任务已结束，无法取消")
        return task.status, task.file_path, was_queued
