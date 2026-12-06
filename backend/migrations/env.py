"""Apply run and job metadata migrations using the configured PostgreSQL URL."""

from alembic import context
from sqlalchemy import create_engine
from sqlalchemy.pool import NullPool

from backend.app.config import ApiSettings
from backend.app.services.database import metadata

url = ApiSettings().database_url
if url is None:
    raise RuntimeError("Set DATABASE_URL before running migrations.")

if context.is_offline_mode():
    context.configure(url=url.get_secret_value(), target_metadata=metadata, literal_binds=True)
    with context.begin_transaction():
        context.run_migrations()
else:
    engine = create_engine(url.get_secret_value(), poolclass=NullPool)
    with engine.connect() as connection:
        context.configure(connection=connection, target_metadata=metadata)
        with context.begin_transaction():
            context.run_migrations()
    engine.dispose()
