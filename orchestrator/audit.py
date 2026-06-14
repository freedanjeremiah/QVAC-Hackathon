"""Append-only JSONL audit logger with an in-memory ring for the dashboard.

Each ``record(...)`` call stamps an ISO ``ts``, appends one JSON line to the
log file, and keeps the last ``max_events`` entries in memory (exposed via the
``events`` property for the dashboard / ``/api/state``).
"""
from __future__ import annotations

import json
import logging
import os
from collections import deque
from datetime import datetime, timezone
from typing import Any, Deque


logger = logging.getLogger("discom.audit")


class AuditLog:
    def __init__(self, path: str = "logs/orchestrator.jsonl", max_events: int = 500) -> None:
        self.path = path
        self.max_events = max_events
        self._ring: Deque[dict] = deque(maxlen=max_events)
        # Ensure the logs/ directory exists.
        directory = os.path.dirname(os.path.abspath(path))
        if directory:
            os.makedirs(directory, exist_ok=True)

    def record(self, **fields: Any) -> None:
        """Add an ISO ``ts``, append a JSON line, and keep it in the ring."""
        entry = dict(fields)
        entry.setdefault("ts", datetime.now(timezone.utc).isoformat())
        self._ring.append(entry)
        try:
            with open(self.path, "a", encoding="utf-8") as fh:
                fh.write(json.dumps(entry, default=str) + "\n")
        except OSError:
            # Audit logging must never break a request.
            logger.exception("failed to append audit entry to %s", self.path)

    @property
    def events(self) -> list[dict]:
        return list(self._ring)
