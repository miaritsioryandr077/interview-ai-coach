from typing import Generator
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, Session
from sqlalchemy.pool import StaticPool

import app.main as main_module
from app.main import app
from app.core import database
from app.core.database import get_db
from app.db.base import Base
from app.services.embedding_service import embedding_service
from app.core.config import settings

SQLALCHEMY_TEST_DATABASE_URL = "sqlite:///:memory:"

engine = create_engine(
    SQLALCHEMY_TEST_DATABASE_URL,
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def override_get_db() -> Generator[Session, None, None]:
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture(autouse=True)
def block_real_ai(monkeypatch: pytest.MonkeyPatch) -> None:
    """Aucun appel réseau réel aux embeddings Gemini pendant les tests."""
    monkeypatch.setattr(settings, "GEMINI_API_KEY", None)

    async def _blocked(*args, **kwargs):
        raise AssertionError("Appel réel aux embeddings interdit pendant les tests")

    monkeypatch.setattr(embedding_service, "_embed_one", _blocked)


@pytest.fixture(scope="module", autouse=True)
def setup_db() -> Generator[None, None, None]:
    """
    Create database tables before tests run and drop after module completion.
    Les tâches de fond (indexation) et le lifespan FastAPI utilisent aussi la
    base SQLite de test pour ne jamais toucher la base PostgreSQL réelle.
    """
    old_main_engine = main_module.engine
    old_session_local = database.SessionLocal
    main_module.engine = engine
    database.SessionLocal = TestingSessionLocal
    Base.metadata.create_all(bind=engine)
    try:
        yield
    finally:
        Base.metadata.drop_all(bind=engine)
        main_module.engine = old_main_engine
        database.SessionLocal = old_session_local


@pytest.fixture(scope="module")
def client() -> Generator[TestClient, None, None]:
    """
    Pytest fixture providing a TestClient instance with database override for API tests.
    """
    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()



@pytest.fixture()
def mock_db_session() -> Generator[Session, None, None]:
    """
    Pytest fixture providing a database session for tests that need direct DB access.
    """
    app.dependency_overrides[get_db] = override_get_db
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()
        app.dependency_overrides.clear()
