import datetime
from typing import Optional

from sqlalchemy import Column, Integer, String, DateTime, Text, Boolean, Float, JSON
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class TaskHistory(Base):
    __tablename__ = "task_history"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    file_path: Mapped[str] = mapped_column(String(1024), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    start_time: Mapped[Optional[datetime.datetime]] = mapped_column(
        DateTime, nullable=True
    )
    end_time: Mapped[Optional[datetime.datetime]] = mapped_column(
        DateTime, nullable=True
    )
    retry_count: Mapped[int] = mapped_column(Integer, default=0)


class ManualRule(Base):
    __tablename__ = "config_manual_rule"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    rule_text: Mapped[str] = mapped_column(Text, nullable=False)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[Optional[datetime.datetime]] = mapped_column(
        DateTime, nullable=True
    )
    updated_at: Mapped[Optional[datetime.datetime]] = mapped_column(
        DateTime, nullable=True
    )


class ReleaseGroupMapping(Base):
    __tablename__ = "config_release_group"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    group_name: Mapped[str] = mapped_column(String(128), nullable=False, unique=True)
    content_type: Mapped[str] = mapped_column(
        String(32), nullable=False
    )  # anime, drama, movie
    created_at: Mapped[Optional[datetime.datetime]] = mapped_column(
        DateTime, nullable=True
    )
    updated_at: Mapped[Optional[datetime.datetime]] = mapped_column(
        DateTime, nullable=True
    )


class LlmProvider(Base):
    __tablename__ = "config_llm_provider"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(64), nullable=False)
    api_url: Mapped[str] = mapped_column(String(1024), nullable=False)
    api_key: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    model: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    weight: Mapped[int] = mapped_column(Integer, default=1)
    timeout: Mapped[int] = mapped_column(Integer, default=30)
    max_retries: Mapped[int] = mapped_column(Integer, default=2)
    created_at: Mapped[Optional[datetime.datetime]] = mapped_column(
        DateTime, nullable=True
    )
    updated_at: Mapped[Optional[datetime.datetime]] = mapped_column(
        DateTime, nullable=True
    )


class AuthUser(Base):
    __tablename__ = "config_auth_user"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    username: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    password_hash: Mapped[str] = mapped_column(String(256), nullable=False)
    role: Mapped[str] = mapped_column(String(32), default="admin")
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[Optional[datetime.datetime]] = mapped_column(
        DateTime, nullable=True
    )
    updated_at: Mapped[Optional[datetime.datetime]] = mapped_column(
        DateTime, nullable=True
    )


class AuthApiKey(Base):
    __tablename__ = "config_auth_api_key"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(128), nullable=False, default="")
    api_key_hash: Mapped[str] = mapped_column(String(256), nullable=False, unique=True)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    last_used_at: Mapped[Optional[datetime.datetime]] = mapped_column(
        DateTime, nullable=True
    )
    created_at: Mapped[Optional[datetime.datetime]] = mapped_column(
        DateTime, nullable=True
    )
    updated_at: Mapped[Optional[datetime.datetime]] = mapped_column(
        DateTime, nullable=True
    )


class RuntimeConfig(Base):
    __tablename__ = "config_runtime"

    key: Mapped[str] = mapped_column(String(128), primary_key=True)
    value: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    description: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    updated_at: Mapped[Optional[datetime.datetime]] = mapped_column(
        DateTime, nullable=True
    )


class UploadTask(Base):
    """一个文件版本及目标组合的当前状态，历史尝试单独保留。"""

    __tablename__ = "upload_task"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    identity: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    file_path: Mapped[str] = mapped_column(Text, nullable=False, index=True)
    targets: Mapped[str] = mapped_column(String(128), default="unknown")
    fingerprint: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="failed", index=True)
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    attempt_count: Mapped[int] = mapped_column(Integer, default=0)
    failure_count: Mapped[int] = mapped_column(Integer, default=0)
    updated_at: Mapped[Optional[datetime.datetime]] = mapped_column(
        DateTime, nullable=True
    )
    cleared: Mapped[bool] = mapped_column(Boolean, default=False)
    tmdb_override: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    auto_retry: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    retry_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    next_retry_at: Mapped[Optional[datetime.datetime]] = mapped_column(DateTime, nullable=True)
    queue_source: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)


class UploadPause(Base):
    __tablename__ = "upload_pause"

    target: Mapped[str] = mapped_column(String(32), primary_key=True)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    probe_query: Mapped[Optional[str]] = mapped_column(Text, nullable=True)


class UploadAttempt(Base):
    """关联原始历史表，不删除或改写已有的失败原因。"""

    __tablename__ = "upload_attempt"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    task_id: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    history_id: Mapped[int] = mapped_column(Integer, nullable=False, unique=True)


class UploadMediaResult(Base):
    """成功上传时保存 TMDB 标题及季集，供本轮片单统计。"""

    __tablename__ = "upload_media_result"
    history_id: Mapped[int] = mapped_column(
        Integer, primary_key=True, autoincrement=False
    )
    tmdb_id: Mapped[str] = mapped_column(String(32), nullable=False)
    media_type: Mapped[str] = mapped_column(String(16), nullable=False)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    season_episode: Mapped[str] = mapped_column(String(64), nullable=False)


class DownloadFileBinding(Base):
    """qB 种子文件与上传任务的稳定关联，移动不改变上传历史。"""

    __tablename__ = "download_file_binding"
    identity: Mapped[str] = mapped_column(String(64), primary_key=True)
    group_key: Mapped[str] = mapped_column(String(64), index=True)
    downloader_key: Mapped[str] = mapped_column(String(64), index=True)
    torrent_hash: Mapped[str] = mapped_column(String(128), index=True)
    task_id: Mapped[int] = mapped_column(Integer, index=True)
    file_index: Mapped[int] = mapped_column(Integer)
    file_size: Mapped[int] = mapped_column(Integer)
    source_path: Mapped[str] = mapped_column(Text)
    current_path: Mapped[str] = mapped_column(Text, index=True)
    pending_path: Mapped[Optional[str]] = mapped_column(Text, nullable=True, index=True)


class PostUploadAction(Base):
    """整种子的上传后操作，失败与上传结果分开持久保存。"""

    __tablename__ = "post_upload_action"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    identity: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    downloader_key: Mapped[str] = mapped_column(String(64), index=True)
    torrent_hash: Mapped[str] = mapped_column(String(128))
    torrent_name: Mapped[str] = mapped_column(Text, default="")
    targets: Mapped[str] = mapped_column(String(128))
    kind: Mapped[str] = mapped_column(String(16))
    destination: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(32), default="waiting", index=True)
    error: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    attempt_count: Mapped[int] = mapped_column(Integer, default=0)
    requested_at: Mapped[Optional[datetime.datetime]] = mapped_column(
        DateTime, nullable=True
    )
    updated_at: Mapped[datetime.datetime] = mapped_column(
        DateTime, default=datetime.datetime.now
    )


class TelegramDelivery(Base):
    """通知最新状态和投递进度；只保存 Bot 指纹，不保存 Token。"""

    __tablename__ = "telegram_delivery"
    identity: Mapped[str] = mapped_column(String(64), primary_key=True)
    bot_key: Mapped[str] = mapped_column(String(64), index=True)
    scope: Mapped[str] = mapped_column(String(160), index=True)
    chat_id: Mapped[str] = mapped_column(String(128))
    thread_id: Mapped[str] = mapped_column(String(64), default="")
    message_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    text: Mapped[str] = mapped_column(Text)
    terminal: Mapped[bool] = mapped_column(Boolean, default=False)
    revision: Mapped[int] = mapped_column(Integer, default=0)
    delivered_revision: Mapped[int] = mapped_column(Integer, default=0)
    pending: Mapped[bool] = mapped_column(Boolean, default=True, index=True)
    failure_count: Mapped[int] = mapped_column(Integer, default=0)
    blocked: Mapped[bool] = mapped_column(Boolean, default=False)
    next_attempt_at: Mapped[datetime.datetime] = mapped_column(
        DateTime, default=datetime.datetime.now
    )
    updated_at: Mapped[datetime.datetime] = mapped_column(
        DateTime, default=datetime.datetime.now
    )


class SeekSnapshot(Base):
    """仅保存最近一轮完整的未认领求片列表。"""

    __tablename__ = "seek_snapshot"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    source: Mapped[str] = mapped_column(String(64))
    items: Mapped[list] = mapped_column(JSON)
    checked_at: Mapped[datetime.datetime] = mapped_column(DateTime)


class TelegramQueueRun(Base):
    """每个通知目的地的一轮队列；不保存 Bot Token。"""

    __tablename__ = "telegram_queue_run"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    destination: Mapped[str] = mapped_column(String(64), index=True)
    started_at: Mapped[datetime.datetime] = mapped_column(
        DateTime, default=datetime.datetime.now
    )
    finished_at: Mapped[Optional[datetime.datetime]] = mapped_column(
        DateTime, nullable=True
    )
    idle_since: Mapped[Optional[datetime.datetime]] = mapped_column(
        DateTime, nullable=True
    )
    last_text: Mapped[str] = mapped_column(Text, default="")
    last_published_at: Mapped[Optional[datetime.datetime]] = mapped_column(
        DateTime, nullable=True
    )
    summary_queued: Mapped[bool] = mapped_column(Boolean, default=False)
    pinned_message_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    unpin_done: Mapped[bool] = mapped_column(Boolean, default=False)
    pin_blocked: Mapped[bool] = mapped_column(Boolean, default=False)
    pin_failures: Mapped[int] = mapped_column(Integer, default=0)
    pin_retry_at: Mapped[Optional[datetime.datetime]] = mapped_column(
        DateTime, nullable=True
    )


class TelegramQueueItem(Base):
    """本轮成员按任务 ID 去重；重试不重复增加文件数。"""

    __tablename__ = "telegram_queue_item"
    run_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    task_id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)


class TelegramFailureGroup(Base):
    """一分钟内的失败合并提醒，重试继续更新原消息。"""

    __tablename__ = "telegram_failure_group"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    destination: Mapped[str] = mapped_column(String(64), index=True)
    opened_at: Mapped[datetime.datetime] = mapped_column(
        DateTime, default=datetime.datetime.now
    )
    resolved: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    last_text: Mapped[str] = mapped_column(Text, default="")
    last_published_at: Mapped[Optional[datetime.datetime]] = mapped_column(
        DateTime, nullable=True
    )


class TelegramFailureItem(Base):
    __tablename__ = "telegram_failure_item"
    group_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    task_id: Mapped[int] = mapped_column(Integer, primary_key=True)
