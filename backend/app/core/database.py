from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.core.config import settings


class Base(DeclarativeBase):
    pass


def get_engine():
    url = settings.database_url
    try:
        engine = create_engine(url, pool_pre_ping=True)
        with engine.connect():
            pass
        return engine
    except Exception:
        # Keep local development usable until PostgreSQL is started.
        return create_engine("sqlite:///./cinemind.db", connect_args={"check_same_thread": False})


engine = get_engine()
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
