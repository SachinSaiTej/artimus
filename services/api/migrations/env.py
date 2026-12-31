from alembic import context

from artimus_api.database import make_engine
from artimus_api.settings import Settings
from artimus_api.tables import Base

settings = context.config.attributes.get("settings") or Settings()
engine = make_engine(settings)
with engine.connect() as connection:
    context.configure(connection=connection, target_metadata=Base.metadata)
    with context.begin_transaction():
        context.run_migrations()
engine.dispose()
