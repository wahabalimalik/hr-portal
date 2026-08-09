"""
HR Portal API - configuration via OS environment variables.

ALL settings are read from the process environment. Sensible localhost
defaults are provided for local development so the service can boot
with zero configuration.

Override any value by exporting the matching env var before starting
uvicorn, e.g.::

    export DATABASE_URL=postgresql://user:pass@host:5432/hr_portal
    export FRONTEND_URL=https://hr.example.com
"""

from __future__ import annotations

import logging
import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import List

logger = logging.getLogger(__name__)

try:
    from dotenv import load_dotenv

    _ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
    load_dotenv(_ENV_PATH, override=False)
except Exception:  # pragma: no cover
    pass


def _env_bool(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None or raw == "":
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _env_int(name: str, default: int) -> int:
    raw = os.getenv(name)
    if raw is None or raw == "":
        return default
    try:
        return int(raw)
    except ValueError:
        logger.warning("Invalid integer for %s=%r, using default %s", name, raw, default)
        return default


def _env_list(name: str, default: List[str]) -> List[str]:
    raw = os.getenv(name)
    if raw is None:
        return list(default)
    parts = [p.strip() for p in raw.split(",") if p.strip()]
    return parts if parts else list(default)


@dataclass(frozen=True)
class AppConfig:
    name: str
    version: str
    debug: bool
    secret_key: str


@dataclass(frozen=True)
class DatabaseConfig:
    url: str
    pool_size: int
    max_overflow: int


@dataclass(frozen=True)
class CorsConfig:
    origins: List[str]
    allow_credentials: bool
    allow_methods: List[str]
    allow_headers: List[str]


@dataclass(frozen=True)
class LoggingConfig:
    level: str
    format: str


@dataclass(frozen=True)
class ServerConfig:
    host: str
    port: int
    workers: int


@dataclass(frozen=True)
class EmailConfig:
    enabled: bool
    provider: str  # "smtp", "brevo", or "" (log only)
    api_key: str
    smtp_host: str
    smtp_port: int
    smtp_user: str
    smtp_password: str
    use_tls: bool
    use_ssl: bool
    from_email: str
    from_name: str
    frontend_url: str


@dataclass(frozen=True)
class LeaveConfig:
    """Leave duration conversion settings."""

    hours_per_day: float


@dataclass(frozen=True)
class Settings:
    app: AppConfig
    database: DatabaseConfig
    cors: CorsConfig
    logging: LoggingConfig
    server: ServerConfig
    email: EmailConfig
    leave: LeaveConfig
    enable_scheduler: bool

    @property
    def app_name(self) -> str:
        return self.app.name

    @property
    def debug(self) -> bool:
        return self.app.debug

    @property
    def secret_key(self) -> str:
        return self.app.secret_key

    @property
    def database_url(self) -> str:
        return self.database.url

    @property
    def hours_per_day(self) -> float:
        return self.leave.hours_per_day


def _env_float(name: str, default: float) -> float:
    raw = os.getenv(name)
    if raw is None or raw == "":
        return default
    try:
        return float(raw)
    except ValueError:
        logger.warning("Invalid float for %s=%r, using default %s", name, raw, default)
        return default


@lru_cache()
def get_settings() -> Settings:
    settings = Settings(
        app=AppConfig(
            name=os.getenv("APP_NAME", "HR Portal API"),
            version=os.getenv("APP_VERSION", "1.0.0"),
            debug=_env_bool("APP_DEBUG", True),
            secret_key=os.getenv("APP_SECRET_KEY", "dev-secret-change-me"),
        ),
        database=DatabaseConfig(
            url=os.getenv(
                "DATABASE_URL",
                "postgresql://localhost/hr_portal",
            ),
            pool_size=_env_int("DATABASE_POOL_SIZE", 5),
            max_overflow=_env_int("DATABASE_MAX_OVERFLOW", 10),
        ),
        cors=CorsConfig(
            origins=_env_list("CORS_ORIGINS", []),
            allow_credentials=_env_bool("CORS_ALLOW_CREDENTIALS", True),
            allow_methods=_env_list("CORS_ALLOW_METHODS", ["*"]),
            allow_headers=_env_list("CORS_ALLOW_HEADERS", ["*"]),
        ),
        logging=LoggingConfig(
            level=os.getenv("LOG_LEVEL", "INFO"),
            format=os.getenv(
                "LOG_FORMAT",
                "%(asctime)s [%(levelname)s] %(name)s: %(message)s",
            ),
        ),
        server=ServerConfig(
            host=os.getenv("SERVER_HOST", "0.0.0.0"),
            port=_env_int("SERVER_PORT", 8001),
            workers=_env_int("SERVER_WORKERS", 1),
        ),
        email=EmailConfig(
            enabled=_env_bool("EMAIL_ENABLED", False),
            provider=os.getenv("EMAIL_PROVIDER", "smtp").strip().lower(),
            api_key=os.getenv("EMAIL_API_KEY", ""),
            smtp_host=os.getenv("SMTP_HOST", "smtp.gmail.com"),
            smtp_port=_env_int("SMTP_PORT", 587),
            smtp_user=os.getenv("SMTP_USER", ""),
            smtp_password=os.getenv("SMTP_PASSWORD", ""),
            use_tls=_env_bool("SMTP_USE_TLS", True),
            use_ssl=_env_bool("SMTP_USE_SSL", False),
            from_email=os.getenv("SMTP_FROM_EMAIL", os.getenv("SMTP_USER", "noreply@localhost")),
            from_name=os.getenv("SMTP_FROM_NAME", "HR Portal"),
            frontend_url=os.getenv("FRONTEND_URL", "http://localhost:3001"),
        ),
        leave=LeaveConfig(
            hours_per_day=_env_float("HOURS_PER_DAY", 8.0),
        ),
        enable_scheduler=_env_bool("ENABLE_SCHEDULER", True),
    )

    logging.basicConfig(level=settings.logging.level, format=settings.logging.format)
    logger.info("HR Portal configuration loaded from environment")
    logger.info("Database URL: %s", settings.database_url)
    if not settings.email.enabled:
        _email_status = "disabled (OTP/reset links will be logged only)"
    elif settings.email.provider == "brevo":
        _email_status = "enabled (Brevo HTTPS API)"
    else:
        _email_status = "enabled (SMTP %s:%s)" % (
            settings.email.smtp_host,
            settings.email.smtp_port,
        )
    logger.info("Email sending: %s", _email_status)
    logger.info("Debug mode: %s", settings.debug)
    logger.info("Scheduler: %s", "enabled" if settings.enable_scheduler else "disabled")
    return settings


settings = get_settings()
