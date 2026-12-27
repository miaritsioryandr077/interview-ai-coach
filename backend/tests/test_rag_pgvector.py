"""Tests RAG pgvector sur une base PostgreSQL éphémère séparée.

Un conteneur Docker ``pgvector/pgvector:pg16`` jetable est démarré sur un port
aléatoire et supprimé en fin de module. Les tests couvrent :

* la migration Alembic upgrade -> downgrade -> upgrade ;
* la recherche cosinus top 5 avec seuil configurable ;
* l'isolation stricte entre deux utilisateurs (A/B) dans la requête SQL ;
* les suppressions en cascade (document -> chunks, conversation -> messages,
  utilisateur -> documents/chunks/conversations/messages).

Ces tests ne touchent jamais la base applicative (port 5433).
"""

import asyncio
import shutil
import subprocess
import time
import uuid
from unittest.mock import AsyncMock

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import sessionmaker

from app.core.config import settings
from app.models.conversation import Conversation, Message
from app.models.document import Document, DocumentType
from app.models.document_chunk import DocumentChunk
from app.models.user import User
from app.repositories.document_chunk import document_chunk_repository
from app.services.rag_service import rag_service

BACKEND_DIR = __import__("pathlib").Path(__file__).resolve().parents[1]
HEAD_REVISION = "d5e6f7a8b9c0"
PREVIOUS_REVISION = "c3d4e5f6a7b8"


def _alembic_config(url: str) -> Config:
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    cfg.set_main_option("sqlalchemy.url", url)
    return cfg


def _run_alembic(url: str, action: str, revision: str | None = None) -> None:
    cfg = _alembic_config(url)
    if action == "upgrade":
        command.upgrade(cfg, revision or "head")
    elif action == "downgrade":
        command.downgrade(cfg, revision)
    else:  # pragma: no cover
        raise ValueError(action)


@pytest.fixture(scope="module")
def pgvector_url():
    if shutil.which("docker") is None:
        pytest.skip("Docker indisponible pour le test pgvector éphémère")

    name = f"interviewai-pgvector-test-{uuid.uuid4().hex[:8]}"
    run = subprocess.run(
        [
            "docker",
            "run",
            "-d",
            "--rm",
            "--name",
            name,
            "-e",
            "POSTGRES_USER=postgres",
            "-e",
            "POSTGRES_PASSWORD=postgres",
            "-e",
            "POSTGRES_DB=rag_test",
            "-p",
            "127.0.0.1::5432",
            "pgvector/pgvector:pg16",
        ],
        capture_output=True,
        text=True,
    )
    if run.returncode != 0:
        pytest.skip(f"Impossible de démarrer pgvector éphémère : {run.stderr.strip()}")

    try:
        ready = False
        deadline = time.time() + 60
        while time.time() < deadline:
            check = subprocess.run(
                ["docker", "exec", name, "pg_isready", "-U", "postgres", "-d", "rag_test"],
                capture_output=True,
                text=True,
            )
            if check.returncode == 0:
                ready = True
                break
            time.sleep(0.5)
        if not ready:
            pytest.skip("Le conteneur pgvector éphémère n'est pas devenu prêt")

        port_run = subprocess.run(
            ["docker", "port", name, "5432/tcp"], capture_output=True, text=True
        )
        port = port_run.stdout.strip().splitlines()[0].rsplit(":", 1)[1]
        url = f"postgresql+psycopg2://postgres:postgres@127.0.0.1:{port}/rag_test"
        yield url
    finally:
        subprocess.run(
            ["docker", "rm", "-f", name], capture_output=True, text=True
        )


@pytest.fixture(scope="module")
def migrated_url(pgvector_url):
    _run_alembic(pgvector_url, "upgrade", "head")
    return pgvector_url


@pytest.fixture()
def pg_session(migrated_url):
    engine = create_engine(migrated_url)
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
        engine.dispose()


def _create_user(db, label: str) -> User:
    user = User(
        email=f"{label}-{uuid.uuid4().hex[:8]}@example.com",
        hashed_password="not-used-in-tests",
        full_name=f"User {label}",
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def _create_document(db, user: User, filename: str) -> Document:
    doc = Document(
        user_id=user.id,
        document_type=DocumentType.CV,
        original_filename=filename,
        stored_filename=f"{uuid.uuid4().hex}_{filename}",
        file_path=f"/tmp/{filename}",
        file_size=100,
        mime_type="application/pdf",
        extracted_text="Texte",
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)
    return doc


def _vector_with_similarity(similarity: float) -> list[float]:
    """Vecteur unitaire dont le cosinus avec e0 vaut ``similarity``."""
    values = [0.0] * settings.EMBEDDING_DIM
    values[0] = float(similarity)
    values[1] = (1.0 - float(similarity) ** 2) ** 0.5
    return values


def _add_chunk(
    db,
    *,
    document: Document,
    index: int,
    content: str,
    embedding: list[float] | None,
) -> DocumentChunk:
    chunk = DocumentChunk(
        document_id=document.id,
        user_id=document.user_id,
        chunk_index=index,
        content=content,
        token_count=10,
        embedding=embedding,
    )
    db.add(chunk)
    db.commit()
    db.refresh(chunk)
    return chunk


def test_migration_upgrade_downgrade_upgrade(pgvector_url):
    url = pgvector_url
    engine = create_engine(url)
    try:
        _run_alembic(url, "upgrade", "head")
        with engine.connect() as conn:
            tables = set(inspect(conn).get_table_names())
            assert {"document_chunks", "conversations", "messages"} <= tables
            assert conn.execute(
                text("SELECT extname FROM pg_extension WHERE extname = 'vector'")
            ).scalar() == "vector"
            assert conn.execute(
                text("SELECT version_num FROM alembic_version")
            ).scalar() == HEAD_REVISION
            embedding_type = conn.execute(
                text(
                    """
                    SELECT format_type(a.atttypid, a.atttypmod)
                    FROM pg_attribute a
                    JOIN pg_class c ON c.oid = a.attrelid
                    WHERE c.relname = 'document_chunks'
                      AND a.attname = 'embedding'
                      AND NOT a.attisdropped
                    """
                )
            ).scalar()
            assert embedding_type == "vector(1536)"

        _run_alembic(url, "downgrade", PREVIOUS_REVISION)
        with engine.connect() as conn:
            tables = set(inspect(conn).get_table_names())
            assert "document_chunks" not in tables
            assert "conversations" not in tables
            assert "messages" not in tables
            # Les tables existantes et l'extension partagée sont conservées.
            assert {"users", "documents", "contexts", "questions"} <= tables
            assert conn.execute(
                text("SELECT extname FROM pg_extension WHERE extname = 'vector'")
            ).scalar() == "vector"
            assert conn.execute(
                text("SELECT version_num FROM alembic_version")
            ).scalar() == PREVIOUS_REVISION

        _run_alembic(url, "upgrade", "head")
        with engine.connect() as conn:
            tables = set(inspect(conn).get_table_names())
            assert {"document_chunks", "conversations", "messages"} <= tables
            assert conn.execute(
                text("SELECT version_num FROM alembic_version")
            ).scalar() == HEAD_REVISION
    finally:
        engine.dispose()


def test_pgvector_search_cosine_top5_threshold_and_user_isolation(pg_session, monkeypatch):
    db = pg_session
    user_a = _create_user(db, "iso-a")
    user_b = _create_user(db, "iso-b")

    doc_a1 = _create_document(db, user_a, "cv_a.pdf")
    doc_a2 = _create_document(db, user_a, "offre_a.pdf")
    doc_b = _create_document(db, user_b, "cv_b.pdf")

    # 7 chunks pour A avec similarités décroissantes par rapport à e0.
    sims = [1.0, 0.9, 0.8, 0.7, 0.6, 0.5, 0.1]
    chunk_ids_a = []
    for index, sim in enumerate(sims):
        chunk = _add_chunk(
            db,
            document=doc_a1 if index < 4 else doc_a2,
            index=index if index < 4 else index - 4,
            content=f"Chunk A similarité {sim}",
            embedding=_vector_with_similarity(sim),
        )
        chunk_ids_a.append(chunk.id)

    # B possède un chunk de similarité parfaite 1.0 qui ne doit jamais fuiter.
    chunk_b = _add_chunk(
        db,
        document=doc_b,
        index=0,
        content="Chunk confidentiel de B",
        embedding=_vector_with_similarity(1.0),
    )

    query_embedding = _vector_with_similarity(1.0)

    results = document_chunk_repository.search_similar_chunks(
        db,
        user_id=user_a.id,
        query_embedding=query_embedding,
        threshold=settings.RAG_SIMILARITY_THRESHOLD,
        limit=5,
    )
    assert len(results) == 5
    assert [round(row["similarity"], 6) for row in results] == [
        1.0,
        0.9,
        0.8,
        0.7,
        0.6,
    ]
    assert all(row["document_id"] in (doc_a1.id, doc_a2.id) for row in results)
    assert chunk_b.id not in {row["id"] for row in results}

    # Isolation stricte : même avec un seuil bas et une grande limite, aucun
    # chunk de B n'apparaît pour l'utilisateur A.
    all_a = document_chunk_repository.search_similar_chunks(
        db,
        user_id=user_a.id,
        query_embedding=query_embedding,
        threshold=-1.0,
        limit=100,
    )
    assert {row["id"] for row in all_a} == set(chunk_ids_a)
    assert chunk_b.id not in {row["id"] for row in all_a}
    # Le chunk à similarité 0.1 est filtré avec le seuil par défaut 0.30.
    assert len(results) == 5 and 0.1 < settings.RAG_SIMILARITY_THRESHOLD

    # B ne voit que son propre chunk.
    results_b = document_chunk_repository.search_similar_chunks(
        db,
        user_id=user_b.id,
        query_embedding=query_embedding,
        threshold=-1.0,
        limit=100,
    )
    assert [row["id"] for row in results_b] == [chunk_b.id]

    # Seuil configurable via le service RAG (top 5 max, seuil 0.75 => 3 chunks).
    monkeypatch.setattr(
        "app.services.rag_service.embedding_service.embed_query",
        AsyncMock(return_value=query_embedding),
    )
    monkeypatch.setattr(settings, "RAG_SIMILARITY_THRESHOLD", 0.75)
    strict = asyncio.run(
        rag_service.retrieve_chunks(db, user_id=user_a.id, query="expérience")
    )
    assert [round(row["similarity"], 6) for row in strict] == [1.0, 0.9, 0.8]

    monkeypatch.setattr(settings, "RAG_SIMILARITY_THRESHOLD", 0.30)
    default = asyncio.run(
        rag_service.retrieve_chunks(db, user_id=user_a.id, query="expérience")
    )
    assert len(default) == 5
    assert all(row["similarity"] >= 0.30 for row in default)

    # Les sources ne référencent que les documents réellement fournis.
    sources = rag_service.build_sources(default)
    assert {s["document_id"] for s in sources} <= {doc_a1.id, doc_a2.id}
    assert doc_b.id not in {s["document_id"] for s in sources}
    assert all(len(s["excerpt"]) <= 241 for s in sources)


def test_pgvector_cascade_delete(pg_session):
    db = pg_session
    user_a = _create_user(db, "cascade-a")
    user_b = _create_user(db, "cascade-b")

    doc_a = _create_document(db, user_a, "cascade_cv_a.pdf")
    doc_b = _create_document(db, user_b, "cascade_cv_b.pdf")
    chunk_a = _add_chunk(
        db,
        document=doc_a,
        index=0,
        content="Chunk A",
        embedding=_vector_with_similarity(1.0),
    )
    chunk_b = _add_chunk(
        db,
        document=doc_b,
        index=0,
        content="Chunk B",
        embedding=_vector_with_similarity(1.0),
    )
    conv_a = Conversation(user_id=user_a.id, title="Conv A")
    conv_b = Conversation(user_id=user_b.id, title="Conv B")
    db.add_all([conv_a, conv_b])
    db.commit()
    db.refresh(conv_a)
    db.refresh(conv_b)
    msg_a = Message(conversation_id=conv_a.id, role="user", content="Bonjour A")
    msg_b = Message(conversation_id=conv_b.id, role="user", content="Bonjour B")
    db.add_all([msg_a, msg_b])
    db.commit()
    msg_a_id, msg_b_id = msg_a.id, msg_b.id
    chunk_a_id, chunk_b_id = chunk_a.id, chunk_b.id
    conv_a_id, conv_b_id = conv_a.id, conv_b.id
    doc_a_id, doc_b_id = doc_a.id, doc_b.id
    user_a_id, user_b_id = user_a.id, user_b.id

    # Suppression SQL directe d'un document => ses chunks partent, pas ceux de B.
    db.execute(text("DELETE FROM documents WHERE id = :id"), {"id": doc_a_id})
    db.commit()
    assert db.get(DocumentChunk, chunk_a_id) is None
    assert db.get(DocumentChunk, chunk_b_id) is not None

    # Suppression SQL directe d'une conversation => ses messages partent.
    db.execute(text("DELETE FROM conversations WHERE id = :id"), {"id": conv_a_id})
    db.commit()
    assert db.get(Message, msg_a_id) is None
    assert db.get(Message, msg_b_id) is not None

    # Suppression SQL directe de l'utilisateur B => cascade documents, chunks,
    # conversations et messages restants.
    db.execute(text("DELETE FROM users WHERE id = :id"), {"id": user_b_id})
    db.commit()
    db.expire_all()
    assert db.get(Document, doc_b_id) is None
    assert db.get(DocumentChunk, chunk_b_id) is None
    assert db.get(Conversation, conv_b_id) is None
    assert db.get(Message, msg_b_id) is None
    assert db.get(User, user_a_id) is not None
