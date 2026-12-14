import importlib.util
import json
import threading
from pathlib import Path
from unittest.mock import Mock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from video_organizer.core import service_restart as runtime
from video_organizer.core.config_loader import load_config, update_config
from video_organizer.web.routers import config as routes


def test_restart_drains_active_jobs_and_refuses_new_work(monkeypatch):
    restart = runtime.ServiceRestart()
    stopped = threading.Event()
    monkeypatch.setattr(runtime.os, "kill", lambda *_: stopped.set())
    assert restart.begin_job()
    assert restart.schedule()
    assert not restart.schedule()
    assert not restart.begin_job()
    waiting = threading.Thread(target=restart.wait_and_stop)
    waiting.start()
    try:
        assert not stopped.wait(0.05)
    finally:
        restart.finish_job()
        waiting.join(2)
    assert stopped.is_set()


def test_saved_rate_is_pending_until_restart(tmp_path, monkeypatch):
    config_path = tmp_path / "config.ini"
    update_config({"network_limit": {"egress_mbit": 0}}, config_path)
    state = Mock()
    state.get_config_path.return_value = config_path
    state.get_saved_config.side_effect = lambda: load_config(config_path)
    state.apply_config.return_value = {"applied": True, "message": "已应用"}
    state.get_config_application_status.return_value = {"version": 1}
    restart = runtime.ServiceRestart()
    stop = Mock()
    monkeypatch.setattr(restart, "wait_and_stop", stop)
    monkeypatch.setattr(routes, "service_restart", restart)
    monkeypatch.setattr(routes, "get_state_manager", lambda: state)
    monkeypatch.setenv("VIDEO_ORGANIZER_TBF_RATE", "0")
    monkeypatch.setenv("VIDEO_ORGANIZER_TBF_SUPPORTED", "1")

    app = FastAPI()
    app.include_router(routes.router, prefix='/api/config')
    with TestClient(app) as client:
        assert client.post("/api/config/restart").status_code == 409
        for value in (-1, 5.5):
            bad = client.put("/api/config/section", json={
                "section": "network_limit", "values": {"egress_mbit": value},
            })
            assert bad.status_code == 422

        saved = client.put("/api/config/section", json={
            "section": "network_limit", "values": {"egress_mbit": 850},
        })
        assert saved.status_code == 200
        assert "重启服务后生效" in saved.json()["message"]
        status = client.get("/api/config/application-status").json()["restart"]
        assert status["saved_mbit"] == 850
        assert status["applied_mbit"] == 0
        assert status["pending"]
        assert client.post("/api/config/restart").status_code == 202
        assert client.post("/api/config/restart").status_code == 202
        stop.assert_called_once()
        monkeypatch.setenv("VIDEO_ORGANIZER_TBF_RATE", "850")
        assert not client.get("/api/config/application-status").json()["restart"]["pending"]


@pytest.mark.parametrize(
    ("rate", "queue", "link_kind", "operation"),
    [
        (850, {"kind": "noqueue", "handle": "0:", "root": True}, "veth", "add"),
        (750, {"kind": "tbf", "handle": "10e0:", "root": True}, "veth", "change"),
        (0, {"kind": "tbf", "handle": "10e0:", "root": True}, "veth", "del"),
        (850, {}, None, None),
        (850, {"kind": "htb", "handle": "1:", "root": True}, "veth", None),
    ],
)
def test_entrypoint_changes_only_container_egress(monkeypatch, rate, queue, link_kind, operation):
    script_path = Path(__file__).resolve().parents[3] / "docker" / "configure-tbf.py"
    spec = importlib.util.spec_from_file_location("configure_tbf", script_path)
    script = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(script)
    monkeypatch.setattr(script, "Path", lambda _: Mock(read_text=lambda: "CapEff:\t00001000"))
    commands = []

    def run(*command):
        commands.append(command)
        if command == ("ip", "-j", "route", "show", "default"):
            return json.dumps([{"dev": "eth9"}])
        if command[0:3] == ("ip", "-6", "-j"):
            return "[]"
        if command == ("ip", "-j", "-d", "link", "show"):
            return json.dumps([
                {"ifname": "lo"},
                {"ifname": "eth9", "linkinfo": {"info_kind": link_kind}},
            ])
        if command == ("tc", "-j", "qdisc", "show", "dev", "eth9"):
            return json.dumps([queue])
        return ""

    monkeypatch.setattr(script, "run", run)
    if operation is None:
        with pytest.raises(ValueError):
            script.configure(rate)
        assert not any(c[:2] == ("tc", "qdisc") for c in commands)
    else:
        assert script.configure(rate)
        assert commands[-1][:8] == ("tc", "qdisc", operation, "dev", "eth9", "root", "handle", "10e0:")
        if rate:
            assert commands[-1][8:11] == ("tbf", "rate", f"{rate}mbit")
