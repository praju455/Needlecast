"""Load M00 service configuration and the workspace version."""

from pathlib import Path
from typing import Literal

from needlecast_ml.config import Settings
from pydantic import Field, SecretStr, field_validator

ROOT = Path(__file__).resolve().parents[2]
VERSION = (ROOT / "VERSION").read_text().strip()


class ApiSettings(Settings):
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"
    allowed_origins: list[str] = []
    bundle_dir: Path = Path("artifacts")
    database_url: SecretStr | None = None
    job_api_token: SecretStr | None = None
    quantum_workers: int = Field(default=2, ge=1, le=16)
    # Audit endpoints stay closed until a token is set. The viewer token can only read.
    audit_analyst_token: SecretStr | None = None
    audit_viewer_token: SecretStr | None = None
    # Clerk Frontend API URL. When set, the audit trail accepts only Clerk sign-ins.
    clerk_issuer: str | None = None
    clerk_authorized_parties: list[str] = []
    # LangChain "provider:model" name, such as "groq:<model>". Leave unset for rule-based verdicts.
    llm_model: str | None = None
    llm_api_key: SecretStr | None = None
    # Answers when the first model fails, such as during an outage or at a rate limit.
    llm_backup_model: str | None = None
    llm_backup_api_key: SecretStr | None = None
    llm_timeout_seconds: float = Field(default=25, gt=0, le=60)
    assistant_calls_per_minute: int = Field(default=30, ge=1, le=600)
    # Analyst notes use open-source Mem0 in this PostgreSQL database, or else Mem0's hosted service.
    mem0_database_url: SecretStr | None = None
    mem0_api_key: SecretStr | None = None

    @field_validator(
        "llm_model",
        "llm_api_key",
        "llm_backup_model",
        "llm_backup_api_key",
        "mem0_database_url",
        "mem0_api_key",
        "clerk_issuer",
        mode="before",
    )
    @classmethod
    def blank_is_unset(cls, value: object) -> object:
        """Compose passes an empty string for a variable that is not set."""
        return None if value == "" else value

    @property
    def google_api_key(self) -> SecretStr | None:
        """The Gemini key, whether Gemini is the main or the backup model."""
        for name, key in (
            (self.llm_model, self.llm_api_key),
            (self.llm_backup_model, self.llm_backup_api_key),
        ):
            if name and name.startswith("google_genai:") and key is not None:
                return key
        return None
