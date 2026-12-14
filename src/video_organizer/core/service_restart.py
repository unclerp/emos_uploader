"""在不打断已领取任务的前提下，让 Docker 重新启动服务。"""

import os
import signal
import threading


class ServiceRestart:
    def __init__(self):
        self._condition = threading.Condition()
        self._active = 0
        self._requested = False

    @property
    def requested(self):
        with self._condition:
            return self._requested

    def begin_job(self):
        with self._condition:
            if self._requested:
                return False
            self._active += 1
            return True

    def finish_job(self):
        with self._condition:
            self._active -= 1
            self._condition.notify_all()

    def schedule(self):
        with self._condition:
            if self._requested:
                return False
            self._requested = True
            return True

    def wait_and_stop(self):
        with self._condition:
            self._condition.wait_for(lambda: not self._active)
        os.kill(os.getpid(), signal.SIGTERM)

    def status(self, config):
        applied = int(os.environ.get("VIDEO_ORGANIZER_TBF_RATE", "0"))
        available = os.environ.get("VIDEO_ORGANIZER_TBF_SUPPORTED") == "1"
        saved = config.get("network_limit", {}).get("egress_mbit", 0)
        with self._condition:
            return {
                "available": available,
                "saved_mbit": saved,
                "applied_mbit": applied,
                "pending": saved != applied,
                "scheduled": self._requested,
                "active_jobs": self._active,
            }


service_restart = ServiceRestart()
