"""Upload retries are opt-in, based on structured failures."""

from dataclasses import dataclass
from datetime import datetime, timedelta
from email.utils import parsedate_to_datetime
from typing import Dict, Optional

from requests import exceptions


RETRY_DELAYS = (60, 300, 900)
EMOS_CHALLENGE = "EMOS 要求 Cloudflare 浏览器验证"


@dataclass(frozen=True)
class RetryDecision:
    transient: bool = False
    retry_after: Optional[datetime] = None
    pause_emos: bool = False
    probe_query: Optional[Dict[str, str]] = None


def retry_after_time(header):
    if not header:
        return None
    try:
        if header.isascii() and header.isdecimal():
            return datetime.now() + timedelta(seconds=int(header))
        date = parsedate_to_datetime(header)
        return date.astimezone().replace(tzinfo=None) if date.tzinfo else None
    except (ValueError, OverflowError, TypeError):
        return None


def classify_request_failure(error, *, emos=False):
    if isinstance(error, exceptions.HTTPError) and error.response is not None:
        response = error.response
        if emos and response.headers.get("CF-Mitigated", "").lower() == "challenge":
            return RetryDecision(pause_emos=True)
        if response.status_code in (408, 429, 500, 502, 503, 504):
            return RetryDecision(
                transient=True,
                retry_after=retry_after_time(response.headers.get("Retry-After")),
            )
    if isinstance(error, (exceptions.SSLError, exceptions.ProxyError)):
        return RetryDecision()
    if isinstance(error, (exceptions.Timeout, exceptions.ConnectionError)):
        return RetryDecision(transient=True)
    return RetryDecision()


class UploadFailure(Exception):
    def __init__(self, message, retry=None):
        super().__init__(message)
        self.retry = retry

    @classmethod
    def from_request(cls, error, *, service):
        retry = classify_request_failure(error, emos=service == "EMOS")
        if retry.pause_emos:
            return cls(EMOS_CHALLENGE, retry)
        if isinstance(error, exceptions.HTTPError) and error.response is not None:
            return cls(f"{service} API 请求失败（HTTP {error.response.status_code}）", retry)
        return cls(f"{service} API 请求失败（{type(error).__name__}）", retry)
