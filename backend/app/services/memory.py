"""Keep analyst notes in Mem0. Notes never reach the scoring path."""

import logging
import os
import tempfile
from collections.abc import Callable
from pathlib import Path
from threading import Lock
from typing import Any

from pydantic import SecretStr

from backend.app.config import ApiSettings
from backend.app.schemas.assistant import Note
from backend.app.services.errors import ServiceError

log = logging.getLogger("uvicorn.error").getChild("needlecast.memory")


TABLE = "needlecast_notes"
EMBEDDING_MODEL = "models/gemini-embedding-001"
EMBEDDING_SIZE = 768
WAIT_SECONDS = 8


def prepare() -> None:
    # Mem0 reads these when it is imported. Containers run with a read-only home directory.
    os.environ.setdefault("MEM0_TELEMETRY", "False")
    os.environ.setdefault("MEM0_DIR", str(Path(tempfile.gettempdir()) / "needlecast-mem0"))


def connect_hosted(api_key: SecretStr) -> Any:
    prepare()
    import httpx
    from mem0 import MemoryClient

    return MemoryClient(api_key=api_key.get_secret_value(), client=httpx.Client(timeout=8))


class LocalMem0:
    """Open-source Mem0 with the hosted client's paging arguments."""

    def __init__(self, memory: Any) -> None:
        self._memory = memory
        self.add = memory.add
        self.search = memory.search
        self.get = memory.get
        self.delete = memory.delete

    def get_all(self, filters: dict[str, str], page: int, page_size: int) -> Any:
        return self._memory.get_all(filters=filters, top_k=page * page_size)


def connect_database(
    database_url: SecretStr, google_api_key: SecretStr, embedder: dict[str, Any] | None = None
) -> LocalMem0:
    """Open Mem0 on PostgreSQL. It creates the notes table if needed."""
    prepare()
    from mem0 import Memory
    from psycopg_pool import ConnectionPool

    url = database_url.get_secret_value()
    scheme, _, rest = url.partition("://")
    if scheme.partition("+")[0] not in {"postgresql", "postgres"}:
        raise ValueError("MEM0_DATABASE_URL must be a PostgreSQL URL.")
    pool = ConnectionPool(
        f"postgresql://{rest}",
        # Hold no idle connections, and cope with hosts that close them or pool transactions.
        min_size=0,
        max_size=3,
        max_idle=60,
        timeout=WAIT_SECONDS,
        check=ConnectionPool.check_connection,
        kwargs={"connect_timeout": WAIT_SECONDS, "prepare_threshold": None},
        open=True,
    )
    key = google_api_key.get_secret_value()
    try:
        memory = Memory.from_config(
            {
                "vector_store": {
                    "provider": "pgvector",
                    "config": {
                        "connection_pool": pool,
                        "collection_name": TABLE,
                        "embedding_model_dims": EMBEDDING_SIZE,
                    },
                },
                "embedder": embedder
                or {
                    "provider": "gemini",
                    "config": {
                        "api_key": key,
                        "model": EMBEDDING_MODEL,
                        "embedding_dims": EMBEDDING_SIZE,
                    },
                },
                # Mem0 needs a model to start. Notes are stored word for word, so it is never called.
                "llm": {"provider": "gemini", "config": {"api_key": key}},
                "history_db_path": ":memory:",
            }
        )
        # Create the table here, because two first requests at once would collide.
        if TABLE not in memory.vector_store.list_cols():
            memory.vector_store.create_col()
    except Exception:
        pool.close(timeout=1)
        raise
    return LocalMem0(memory)


def build_notes(settings: ApiSettings) -> "AnalystNotes":
    url, google = settings.mem0_database_url, settings.google_api_key
    if url is not None and google is not None:
        return AnalystNotes(lambda: connect_database(url, google))
    if url is not None:
        log.warning("MEM0_DATABASE_URL needs a Gemini key to make notes searchable.")
    hosted = settings.mem0_api_key
    return AnalystNotes(None if hosted is None else lambda: connect_hosted(hosted))


class AnalystNotes:
    def __init__(self, factory: Callable[[], Any] | None) -> None:
        self._factory = factory
        self._client: Any = None
        self._lock = Lock()

    @property
    def enabled(self) -> bool:
        return self._factory is not None

    def _call(self, operation: Callable[[Any], Any]) -> Any:
        if self._factory is None:
            raise ServiceError(503, "memory_disabled", "Analyst memory is not configured.")
        try:
            with self._lock:
                if self._client is None:
                    self._client = self._factory()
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
            note = client.get(note_id)
            if not note or note.get("user_id") != analyst_id:
                raise ServiceError(404, "note_missing", "This note is unavailable.")
            client.delete(note_id)

        self._call(remove)
