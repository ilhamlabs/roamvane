"""Concise structured logging with API key and token redaction."""

from __future__ import annotations

import logging
import re

_SECRET_PATTERNS = [
    re.compile(r"AIza[0-9A-Za-z_-]{20,60}"),
    re.compile(r"(token|invite_token|admin_token)=[A-Za-z0-9_-]{8,}"),
]


class RedactingFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        msg = record.getMessage()
        for pattern in _SECRET_PATTERNS:
            msg = pattern.sub("[REDACTED]", msg)
        record.msg = msg
        record.args = ()
        return True


def configure_logging(level: str = "INFO") -> None:
    logging.basicConfig(
        level=getattr(logging, level, logging.INFO),
        format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
    )
    redactor = RedactingFilter()
    for handler in logging.getLogger().handlers:
        handler.addFilter(redactor)
