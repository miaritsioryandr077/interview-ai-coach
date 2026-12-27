import asyncio
import importlib.util
import json
import logging
import sys
from pathlib import Path
from unittest.mock import AsyncMock

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.models.document import Document, DocumentType
from app.models.document_chunk import DocumentChunk
from app.models.user import User
from app.services.auth import auth_service
from app.services.document_indexing import document_indexing_service
from app.services.embedding_service import EmbeddingError, EmbeddingService
from app.schemas.user import UserCreate

BACKEND_DIR = Path(__file__).resolve().parents[1]


def _vector(seed: int = 1) -> list[float]:
    values = [0.0] * settings.EMBEDDING_DIM
    values[seed % settings.EMBEDDING_DIM] = 1.0
    return values


def _create_user(db: Session, suffix: str) -> User:
    return auth_service.register_user(
        db,
        UserCreate(
            email=f"indexing_{suffix}@example.com",
            password="secretpassword123",
            full_name="Index User",
        ),
    )


def _create_document(db: Session, user_id: int, text: str | None) -> Document:
    doc = Document(
        user_id=user_id,
        document_type=DocumentType.CV,
        original_filename="cv.pdf",
        stored_filename=f"stored_{user_id}_{id(text)}.pdf",
        file_path="/tmp/cv.pdf",
        file_size=100,
        mime_type="application/pdf",
        extracted_text=text,
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)
    return doc


def test_embedding_service_uses_explicit_gemini_key_and_dimension(monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "gemini-test-key")
    monkeypatch.setattr(settings, "EMBEDDING_MODEL", "gemini-embedding-001")
    monkeypatch.setattr(settings, "EMBEDDING_DIM", 4)
    captured = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["url"] = str(request.url)
        captured["api_key"] = request.headers.get("x-goog-api-key")
        captured["body"] = json.loads(request.content)
        return httpx.Response(
            200, json={"embedding": {"values": [3.0, 4.0, 0.0, 0.0]}}
        )

    factory = lambda: httpx.AsyncClient(
        transport=httpx.MockTransport(handler), timeout=5.0
    )
    service = EmbeddingService(client_factory=factory)
    vector = asyncio.run(service.embed_documents(["Bonjour"]))

    assert captured["url"].endswith(
        "/v1beta/models/gemini-embedding-001:embedContent"
    )
    assert captured["api_key"] == "gemini-test-key"
    assert captured["body"]["taskType"] == "RETRIEVAL_DOCUMENT"
    assert captured["body"]["outputDimensionality"] == 4
    assert captured["body"]["content"]["parts"][0]["text"] == "Bonjour"
    # Vecteur normalisé L2.
    assert vector == [[0.6, 0.8, 0.0, 0.0]]


def test_embedding_service_requires_key(monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", None)
    service = EmbeddingService()
    with pytest.raises(EmbeddingError):
        asyncio.run(service.embed_documents(["test"]))


def test_index_document_stores_chunks(mock_db_session, monkeypatch):
    user = _create_user(mock_db_session, "ok")
    long_text = "\n\n".join(
        [f"Paragraphe {i}. " + ("Expérience professionnelle détaillée. " * 80) for i in range(3)]
    )
    doc = _create_document(mock_db_session, user.id, long_text)
    embed_mock = AsyncMock(side_effect=lambda texts: [_vector(i) for i in range(len(texts))])
    monkeypatch.setattr(
        "app.services.document_indexing.embedding_service.embed_documents", embed_mock
    )

    count = asyncio.run(document_indexing_service.index_document(mock_db_session, doc))
    assert count > 1
    embed_mock.assert_awaited_once()

    rows = (
        mock_db_session.query(DocumentChunk)
        .filter(DocumentChunk.document_id == doc.id)
        .order_by(DocumentChunk.chunk_index)
        .all()
    )
    assert len(rows) == count
    assert [r.chunk_index for r in rows] == list(range(count))
    assert all(r.user_id == user.id for r in rows)
    assert all(r.content for r in rows)
    assert all(len(r.embedding) == settings.EMBEDDING_DIM for r in rows)
    # Le texte complet, y compris le dernier paragraphe, est couvert.
    assert any("Paragraphe 2." in r.content for r in rows)


def test_indexing_failure_logged_on_upload_and_keeps_upload_success(
    client: TestClient, mock_db_session, monkeypatch, caplog
):
    user = _create_user(mock_db_session, "upload_fail")
    token = auth_service.create_user_token(user)
    headers = {"Authorization": f"Bearer {token}"}

    monkeypatch.setattr(
        "app.services.document.extract_text_from_pdf",
        lambda _path: "Texte de CV suffisamment long pour être découpé et indexé.",
    )

    async def failing_embeddings(texts):
        raise EmbeddingError("panne simulée")

    monkeypatch.setattr(
        "app.services.document_indexing.embedding_service.embed_documents",
        failing_embeddings,
    )

    with caplog.at_level(logging.ERROR):
        response = client.post(
            "/api/v1/documents/upload/cv",
            headers=headers,
            files={"file": ("cv.pdf", b"%PDF-1.4 fake", "application/pdf")},
        )

    assert response.status_code == 201, response.text
    doc_id = response.json()["id"]
    assert (
        mock_db_session.query(DocumentChunk)
        .filter(DocumentChunk.document_id == doc_id)
        .count()
        == 0
    )
    assert any("Échec de l'indexation du document" in r.message for r in caplog.records)


def test_indexing_old_chunks_preserved_on_embedding_error(mock_db_session, monkeypatch):
    user = _create_user(mock_db_session, "preserve")
    doc = _create_document(mock_db_session, user.id, "Premier texte de CV.")
    monkeypatch.setattr(
        "app.services.document_indexing.embedding_service.embed_documents",
        AsyncMock(return_value=[_vector(1)]),
    )
    asyncio.run(document_indexing_service.index_document(mock_db_session, doc))
    old_chunks = mock_db_session.query(DocumentChunk).filter_by(document_id=doc.id).all()
    assert len(old_chunks) == 1

    async def fail(_texts):
        raise EmbeddingError("panne")

    monkeypatch.setattr(
        "app.services.document_indexing.embedding_service.embed_documents", fail
    )
    with pytest.raises(EmbeddingError):
        asyncio.run(document_indexing_service.index_document(mock_db_session, doc))
    current = mock_db_session.query(DocumentChunk).filter_by(document_id=doc.id).all()
    assert [c.content for c in current] == [old_chunks[0].content]


def test_reindex_script_is_idempotent(mock_db_session, monkeypatch):
    spec = importlib.util.spec_from_file_location(
        "reindex_documents", BACKEND_DIR / "scripts" / "reindex_documents.py"
    )
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)

    user = _create_user(mock_db_session, "reindex")
    text = "\n\n".join(
        [f"Bloc {i}. " + ("Compétence métier à indexer. " * 90) for i in range(4)]
    )
    doc = _create_document(mock_db_session, user.id, text)
    embed_mock = AsyncMock(side_effect=lambda texts: [_vector(2) for _ in texts])
    monkeypatch.setattr(
        "app.services.document_indexing.embedding_service.embed_documents", embed_mock
    )

    first = asyncio.run(module.reindex_documents(mock_db_session, document_id=doc.id))
    assert first["documents_indexed"] == 1
    assert first["documents_failed"] == 0
    count_first = (
        mock_db_session.query(DocumentChunk).filter_by(document_id=doc.id).count()
    )
    assert count_first == first["chunks_indexed"] > 0

    second = asyncio.run(module.reindex_documents(mock_db_session, document_id=doc.id))
    assert second["documents_indexed"] == 1
    assert second["chunks_indexed"] == first["chunks_indexed"]
    count_second = (
        mock_db_session.query(DocumentChunk).filter_by(document_id=doc.id).count()
    )
    assert count_second == count_first


def test_embedding_service_gemini2_prefix(monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "gemini-test-key")
    monkeypatch.setattr(settings, "EMBEDDING_MODEL", "gemini-embedding-2")
    monkeypatch.setattr(settings, "EMBEDDING_DIM", 2)
    captured = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["body"] = json.loads(request.content)
        return httpx.Response(200, json={"embedding": {"values": [1.0, 0.0]}})

    factory = lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler), timeout=5.0)
    service = EmbeddingService(client_factory=factory)
    asyncio.run(service.embed_query("Quelle expérience ?"))
    assert "taskType" not in captured["body"]
    assert captured["body"]["content"]["parts"][0]["text"].startswith(
        "task: search result | query:"
    )
