"""INI 为业务配置来源，历史数据库配置不可编辑也不覆盖 INI。"""
from copy import deepcopy
from pathlib import Path
from unittest.mock import MagicMock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from video_organizer.core.config_loader import DEFAULT_CONFIG, load_config, update_config
from video_organizer.core.effective_config import normalize_config
from video_organizer.core.renamer import VideoRenamer
from video_organizer.database import config_operations
from video_organizer.database.models import (
    Base, AuthUser, ManualRule, ReleaseGroupMapping, LlmProvider, RuntimeConfig,
)
from video_organizer.web.routers import config as config_routes
from video_organizer.web.routers.manual import get_manual_mounts, mounted_data_directories


@pytest.fixture
def client():
    app = FastAPI()
    app.include_router(config_routes.router, prefix="/api/config")
    with TestClient(app) as instance:
        yield instance


def test_manual_directory_shortcuts_survive_ini_round_trip(tmp_path):
    path = tmp_path / "config.ini"
    config = deepcopy(DEFAULT_CONFIG)
    config.pop("manual_processing")
    update_config(config, str(path))
    assert load_config(str(path))["manual_processing"] == {"roots": []}

    config["manual_processing"] = {
        "root_dir": str(tmp_path / "media100%"),
        "directories": [
            {"name": "电影,经典", "path": "电影"},
            {"name": "日剧", "path": "剧集/日剧", "default": True},
        ],
    }
    update_config(config, str(path))
    migrated = load_config(str(path))["manual_processing"]
    assert migrated["roots"][0]["path"] == str(tmp_path / "media100%")
    assert migrated["roots"][0]["default"] is True
    assert migrated["roots"][0]["directories"][1]["default"] is True
    config["manual_processing"] = migrated
    config["manual_processing"]["roots"].append({
        "path": str(tmp_path / "archive"),
        "directories": [{"name": "归档日剧", "path": "剧集/日剧"}],
    })
    config = normalize_config(config)
    update_config(config, str(path))
    assert load_config(str(path))["manual_processing"] == config["manual_processing"]
    config["manual_processing"]["roots"][0]["directories"][0]["path"] = "../别的目录"
    with pytest.raises(ValueError, match="根目录下的相对路径"):
        normalize_config(config)


def test_manual_mounts_only_return_directory_mount_targets(monkeypatch):
    monkeypatch.setattr(Path, "is_dir", lambda path: path.suffix != ".ini")
    mountinfo = "\n".join([
        "19 1 0:1 / / rw - overlay overlay rw",
        "20 19 0:6 / /dev rw - tmpfs tmpfs rw",
        "21 19 8:1 /host/ready /input ro - ext4 /dev/sda1 rw",
        "29 21 8:2 / /input/storage ro - xfs /dev/sdb1 rw",
        r"22 19 8:1 /host/library /archive\040media rw shared:1 - ext4 /dev/sda1 rw",
        "23 19 8:1 /host/state /app/data rw - ext4 /dev/sda1 rw",
        "24 19 8:1 /host/logs /app/logs rw - ext4 /dev/sda1 rw",
        "25 19 8:1 /host/database /app/src/video_organizer/data rw - ext4 /dev/sda1 rw",
        "26 19 8:1 /host/settings /settings.ini rw - ext4 /dev/sda1 rw",
        "27 19 8:1 /host/extra /app/media rw - ext4 /dev/sda1 rw",
        "28 19 8:1 /host/ready /input ro - ext4 /dev/sda1 rw",
    ])
    assert mounted_data_directories(mountinfo) == ["/input", "/app/media", "/archive media"]
    assert mounted_data_directories(mountinfo, {"/input", "/archive media"}) == [
        "/input", "/archive media",
    ]
    assert mounted_data_directories(mountinfo, {"/input", "/input/storage"}) == [
        "/input", "/input/storage",
    ]


def test_docker_mount_inventory_stays_authoritative_when_empty(monkeypatch):
    monkeypatch.setattr(Path, "is_file", lambda path: str(path) == "/.dockerenv")
    monkeypatch.setattr(Path, "is_dir", lambda path: True)
    monkeypatch.setattr(
        Path, "read_text", lambda *args, **kwargs: "21 19 8:1 /host/ready /input ro - ext4 /dev/sda1 rw"
    )
    monkeypatch.setenv("VIDEO_ORGANIZER_COMPOSE_SERVICE", "video-organizer")
    monkeypatch.setenv(
        "VIDEO_ORGANIZER_COMPOSE_MOUNTS",
        '{"video-organizer": [], "video-organizer-dev": ["/input"]}',
    )
    assert get_manual_mounts() == {"docker": True, "paths": []}
    monkeypatch.setenv("VIDEO_ORGANIZER_COMPOSE_SERVICE", "video-organizer-dev")
    assert get_manual_mounts() == {"docker": True, "paths": ["/input"]}


@pytest.mark.parametrize("method,path,body", [
    ("GET", "/db/manual-rules", None),
    ("POST", "/db/manual-rules", {"rule_text": "replace: A -> B"}),
    ("PUT", "/db/manual-rules/1", {"rule_text": "replace: A -> B"}),
    ("DELETE", "/db/manual-rules/1", None),
    ("GET", "/db/release-groups", None),
    ("POST", "/db/release-groups", {"group_name": "test", "content_type": "tv"}),
    ("PUT", "/db/release-groups/1", {"group_name": "test", "content_type": "tv"}),
    ("DELETE", "/db/release-groups/1", None),
    ("GET", "/db/runtime", None),
    ("PUT", "/db/runtime/delete_after_upload", {"value": "true"}),
])
def test_duplicate_endpoints_never_touch_database(client, monkeypatch, method, path, body):
    database = MagicMock(side_effect=AssertionError("不应访问历史配置表"))
    monkeypatch.setattr(config_routes, "get_session_local", database)
    response = client.request(method, "/api/config" + path, json=body)
    assert response.status_code == 409
    assert "INI" in response.json()["detail"]
    database.assert_not_called()


def test_llm_provider_still_prefers_database(monkeypatch):
    import sys
    from types import SimpleNamespace
    from video_organizer.core.renamer import renamer as module
    provider = {"name": "database-provider", "api_url": "https://example.com", "api_key": "db-key", "model": "db-model"}
    database = MagicMock(return_value=[provider])
    monkeypatch.setattr(config_operations, "get_llm_providers", database)
    factory = MagicMock()
    factory.return_value.enabled = True
    factory.return_value.providers = [provider]
    factory.return_value.strategy.value = "round_robin"
    monkeypatch.setattr(module, "LLMTranslator", factory)
    VideoRenamer(tmdb_api_key="", config={"llm_fallback": {"enabled": True}, "llm_provider_1": {"enabled": True, "name": "ini-provider"}})
    assert factory.call_args.kwargs["providers"] == [provider]
    database.assert_called_once()


def test_llm_database_api_still_accessible(client, monkeypatch):
    sessions = MagicMock()
    sessions.return_value.return_value.__enter__.return_value.query.return_value.order_by.return_value.all.return_value = []
    monkeypatch.setattr(config_routes, "get_session_local", sessions)
    response = client.get("/api/config/db/llm-providers")
    assert response.status_code == 200
    assert response.json()["providers"] == []
    sessions.assert_called_once()


def test_seed_keeps_existing_data_and_only_initializes_auth(tmp_path, monkeypatch):
    engine = create_engine(f"sqlite:///{tmp_path / 'config.db'}")
    Base.metadata.create_all(engine)
    sessions = sessionmaker(bind=engine)
    monkeypatch.setattr(config_operations, "get_session_local", lambda: sessions)
    with sessions() as db:
        db.add(ManualRule(rule_text="old rule", sort_order=0))
        db.add(RuntimeConfig(key="delete_after_upload", value="True"))
        db.commit()
    config = {"manual_rules": {"enabled": True, "rules": [{"rule": "new rule"}]},
              "release_group_mapping": {"NewGroup": "drama"},
              "llm_provider_1": {"enabled": True, "name": "new provider"},
              "processing": {"delete_after_upload": False}}
    assert config_operations.seed_from_ini(config)
    assert not config_operations.seed_from_ini(config)
    with sessions() as db:
        assert db.query(AuthUser).count() == 1
        assert [r.rule_text for r in db.query(ManualRule)] == ["old rule"]
        assert db.get(RuntimeConfig, "delete_after_upload").value == "True"
        assert db.query(ReleaseGroupMapping).count() == 0
        assert db.query(LlmProvider).count() == 1
    engine.dispose()


def test_removed_ini_rules_do_not_reappear_after_save(tmp_path):
    path = tmp_path / "config.ini"
    config = deepcopy(DEFAULT_CONFIG)
    config["manual_rules"].update(enabled=True, rule1="replace: Old -> New", rules=[])
    update_config(config, str(path))
    assert load_config(str(path))["manual_rules"]["rules"] == []
    config["manual_rules"]["rules"] = [{"rule": "when: Show => {[tmdbid=123;type=tv]}"}]
    update_config(config, str(path))
    rules = load_config(str(path))["manual_rules"]["rules"]
    assert rules == [{"rule": "when: Show => {[tmdbid=123;type=tv]}", "enabled": True}]


def test_ini_runtime_endpoint_remains_editable(client, monkeypatch, tmp_path):
    config = deepcopy(DEFAULT_CONFIG)
    path = tmp_path / "config.ini"
    update_config(config, str(path))
    state = MagicMock()
    state.get_config.return_value = config
    state.get_saved_config.return_value = config
    state.apply_config.return_value = {"applied": True, "message": "配置已保存并应用"}
    state.get_config_path.return_value = path
    monkeypatch.setattr(config_routes, "get_state_manager", lambda: state)
    response = client.put("/api/config/section", json={"section": "processing", "values": {"delete_after_upload": True}})
    assert response.status_code == 200
    assert load_config(str(path))["processing"]["delete_after_upload"] is True


def test_mapping_replacement_removes_old_entries(client, monkeypatch, tmp_path):
    config = deepcopy(DEFAULT_CONFIG)
    config["release_group_mapping"] = {"OldGroup": "anime"}
    path = tmp_path / "config.ini"
    update_config(config, str(path))
    state = MagicMock()
    state.get_config.return_value = config
    state.get_saved_config.return_value = config
    state.apply_config.return_value = {"applied": True, "message": "配置已保存并应用"}
    state.get_config_path.return_value = path
    monkeypatch.setattr(config_routes, "get_state_manager", lambda: state)
    response = client.put("/api/config/section", json={"section": "release_group_mapping", "values": {"NewGroup": "drama"}, "replace": True})
    assert response.status_code == 200
    assert load_config(str(path))["release_group_mapping"] == {"newgroup": "drama"}
