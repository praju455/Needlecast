"""Keep analyst notes in Mem0. Notes never reach the scoring path."""

import logging
import os
import tempfile
from collections.abc import Callable
from pathlib import Path
from threading import Lock
from typing import Any

from pydantic import SecretStr

from backend.app.schemas.assistant import Note
from backend.app.services.errors import ServiceError

log = logging.getLogger("uvicorn.error").getChild("needlecast.memory")


def connect(api_key: SecretStr) -> Any:
    # Mem0 reads these when it is imported. Containers run with a read-only home directory.
    os.environ.setdefault("MEM0_TELEMETRY", "False")
    os.environ.setdefault("MEM0_DIR", str(Path(tempfile.gettempdir()) / "needlecast-mem0"))
    import httpx
    from mem0 import MemoryClient

    return MemoryClient(api_key=api_key.get_secret_value(), client=httpx.Client(timeout=8))


class AnalystNotes:
    def __init__(
        self, api_key: SecretStr | None, factory: Callable[[SecretStr], Any] = connect
    ) -> None:
        self._api_key = api_key
        self._factory = factory
        self._client: Any = None
        self._lock = Lock()

    @property
    def enabled(self) -> bool:
        return self._api_key is not None

    def _call(self, operation: Callable[[Any], Any]) -> Any:
        if self._api_key is None:
            raise ServiceError(503, "memory_disabled", "Analyst memory is not configured.")
        try:
            with self._lock:
                if self._client is None:
                    self._client = self._factory(self._api_key)
            return operation(self._client)
        except ServiceError:
            raise
        except Exception as error:
            # Log the type only, because client messages can contain note text.
            log.warning("Mem0 request failed: %s", type(error).__name__)
            if type(error).__name__ in {"RateLimitError", "MemoryQuotaExceededError"}:
                raise ServiceError(
                    503,
                    "memory_limit",
                    "Mem0 refused this request because of its plan or rate limit. "
                    "Check the Mem0 account.",
                ) from error
            raise ServiceError(
                503, "memory_unavailable", "Analyst memory is unavailable. Try again shortly."
            ) from error

    def add(self, analyst_id: str, text: str) -> None:
        self._call(
            lambda client: client.add(
                [{"role": "user", "content": text}], user_id=analyst_id, infer=False
            )
        )

    def find(self, analyst_id: str, query: str = "", limit: int = 5) -> list[Note]:
        filters = {"user_id": analyst_id}
        if query.strip():
            found = self._call(lambda c: c.search(query, filters=filters, top_k=limit))
        else:
            found = self._call(lambda c: c.get_all(filters=filters, page=1, page_size=50))
        rows = found.get("results", []) if isinstance(found, dict) else found
        return [
            Note(
                id=str(row["id"]), text=str(row["memory"])[:2500], created_at=row.get("created_at")
            )
            for row in rows
            if row.get("id") and row.get("memory")
        ]

    def delete(self, analyst_id: str, note_id: str) -> None:
        def remove(client: Any) -> None:
            if client.get(note_id).get("user_id") != analyst_id:
                raise ServiceError(404, "note_missing", "This note is unavailable.")
            client.delete(note_id)

        self._call(remove)
