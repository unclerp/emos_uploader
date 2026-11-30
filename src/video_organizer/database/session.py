import os
import sys
import logging
import threading
from pathlib import Path
from typing import Generator

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import sessionmaker, Session

from .models import Base

logger = logging.getLogger(__name__)

_engine = None
_SessionLocal = None
_init_lock = threading.RLock()


def get_db_path() -> Path:
    """获取数据库文件路径，存储在 data 目录下"""
    if getattr(sys, "frozen", False):
        base = Path(sys.executable).resolve().parent
    else:
        base = Path(__file__).resolve().parent.parent
    data_dir = base / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    return data_dir / "video_organizer.db"


def init_db(db_path: str = None) -> str:
    """
    初始化数据库引擎和表结构

    Args:
        db_path: 数据库文件路径，None 则使用默认路径

    Returns:
        实际使用的数据库路径
    """
    with _init_lock:
        return _initialize_db(db_path)


def _initialize_db(db_path):
    global _engine, _SessionLocal
    path = db_path or str(get_db_path())
    engine = create_engine(
        f"sqlite:///{path}",
        echo=False,
        connect_args={"check_same_thread": False},
    )
    session_local = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    Base.metadata.create_all(bind=engine)
    # 已有 SQLite 表不会由 create_all 自动补列；保留所有原记录并幂等升级。
    schema = inspect(engine)
    columns = {c["name"] for c in schema.get_columns("upload_task")}
    pause_columns = {c["name"] for c in schema.get_columns("upload_pause")}
    with engine.begin() as connection:
        for column, definition in (
            ("auto_retry", "BOOLEAN NOT NULL DEFAULT 0"),
            ("retry_count", "INTEGER NOT NULL DEFAULT 0"),
            ("next_retry_at", "DATETIME"),
            ("queue_source", "VARCHAR(16)"),
        ):
            if column not in columns:
                connection.execute(
                    text(f"ALTER TABLE upload_task ADD COLUMN {column} {definition}")
                )
        if "probe_query" not in pause_columns:
            connection.execute(text("ALTER TABLE upload_pause ADD COLUMN probe_query TEXT"))
    from .task_tracking import migrate_history, recover_interrupted

    with session_local() as db:
        migrate_history(db)
        recover_interrupted(db)
    _engine, _SessionLocal = engine, session_local
    logger.info(f"数据库已初始化: {path}")
    return path


def get_engine():
    get_session_local()
    return _engine


def get_session_local():
    if _SessionLocal is None:
        with _init_lock:
            if _SessionLocal is None:
                _initialize_db(None)
    return _SessionLocal


def get_db() -> Generator[Session, None, None]:
    """FastAPI 依赖：获取数据库会话"""
    db = get_session_local()()
    try:
        yield db
    finally:
        db.close()
