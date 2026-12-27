"""Tests du coach conversationnel Léo (RAG + chat).

Couvre l'authentification (401), l'isolation (404), la validation (422),
la limite de débit (429), les erreurs fournisseur (502 générique sans
sauvegarde), la présence des extraits dans le prompt, les sources réellement
fournies et la borne d'historique de 10 messages.
"""

from typing import Dict, Tuple
from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.conversation import Conversation, Message
from app.services.chat_service import GENERIC_CHAT_ERROR
from app.services.embedding_service import EmbeddingError
from app.services.rate_limiter import message_rate_limiter


@pytest.fixture(autouse=True)
def reset_rate_limiter():
    message_rate_limiter.reset()
    yield
    message_rate_limiter.reset()


def _register_and_login(client: TestClient, email: str) -> Tuple[int, Dict[str, str]]:
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "secretpassword123",
            "full_name": "Chat User",
        },
    )
    assert reg.status_code == 201, reg.text
    user_id = reg.json()["id"]
    login = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "secretpassword123"},
    )
    assert login.status_code == 200, login.text
    token = login.json()["access_token"]
    return user_id, {"Authorization": f"Bearer {token}"}


def _create_conversation(client: TestClient, headers: Dict[str, str], title=None):
    payload = {} if title is None else {"title": title}
    return client.post("/api/v1/conversations", headers=headers, json=payload)


def _mock_rag_and_llm(monkeypatch, chunks=None, reply="Voici une réponse de Léo."):
    rag_mock = AsyncMock(return_value=chunks or [])
    llm_mock = AsyncMock(return_value=reply)
    monkeypatch.setattr(
        "app.services.chat_service.rag_service.retrieve_chunks", rag_mock
    )
    monkeypatch.setattr(
        "app.services.chat_service.llm_service.generate_chat_response", llm_mock
    )
    return rag_mock, llm_mock


def _get_db_session(client: TestClient) -> Session:
    return next(client.app.dependency_overrides[get_db]())


def test_conversation_endpoints_require_auth(client: TestClient):
    assert client.get("/api/v1/conversations").status_code == 401
    assert client.post("/api/v1/conversations").status_code == 401
    assert client.delete("/api/v1/conversations/1").status_code == 401
    assert client.get("/api/v1/conversations/1/messages").status_code == 401
    resp = client.post(
        "/api/v1/conversations/1/messages", json={"content": "Bonjour"}
    )
    assert resp.status_code == 401


def test_conversation_crud_and_other_user_gets_404(client: TestClient):
    owner_id, owner_headers = _register_and_login(client, "chat_owner@example.com")
    _, intruder_headers = _register_and_login(client, "chat_intruder@example.com")

    created = _create_conversation(client, owner_headers)
    assert created.status_code == 201, created.text
    data = created.json()
    conversation_id = data["id"]
    assert data["title"] == "Nouvelle conversation"

    titled = _create_conversation(client, owner_headers, "Préparation entretien")
    assert titled.status_code == 201
    assert titled.json()["title"] == "Préparation entretien"

    listed = client.get("/api/v1/conversations", headers=owner_headers)
    assert listed.status_code == 200
    assert {item["id"] for item in listed.json()} == {
        conversation_id,
        titled.json()["id"],
    }

    intruder_list = client.get("/api/v1/conversations", headers=intruder_headers)
    assert intruder_list.status_code == 200
    assert intruder_list.json() == []

    # Un autre utilisateur reçoit 404 sur tous les accès à la conversation.
    assert (
        client.get(
            f"/api/v1/conversations/{conversation_id}/messages",
            headers=intruder_headers,
        ).status_code
        == 404
    )
    assert (
        client.post(
            f"/api/v1/conversations/{conversation_id}/messages",
            headers=intruder_headers,
            json={"content": "Puis-je lire ?"},
        ).status_code
        == 404
    )
    assert (
        client.delete(
            f"/api/v1/conversations/{conversation_id}",
            headers=intruder_headers,
        ).status_code
        == 404
    )

    # Le propriétaire peut supprimer sa conversation.
    assert (
        client.delete(
            f"/api/v1/conversations/{conversation_id}", headers=owner_headers
        ).status_code
        == 204
    )
    assert (
        client.get(
            f"/api/v1/conversations/{conversation_id}/messages",
            headers=owner_headers,
        ).status_code
        == 404
    )
    remaining = client.get("/api/v1/conversations", headers=owner_headers)
    assert [item["id"] for item in remaining.json()] == [titled.json()["id"]]
    assert owner_id > 0


def test_send_message_validation_422(client: TestClient, monkeypatch):
    _, headers = _register_and_login(client, "chat_validation@example.com")
    conversation_id = _create_conversation(client, headers).json()["id"]
    _mock_rag_and_llm(monkeypatch)
    url = f"/api/v1/conversations/{conversation_id}/messages"

    assert client.post(url, headers=headers, json={}).status_code == 422
    assert client.post(url, headers=headers, json={"content": ""}).status_code == 422
    assert (
        client.post(url, headers=headers, json={"content": "   \n  "}).status_code
        == 422
    )
    assert (
        client.post(url, headers=headers, json={"content": "x" * 2001}).status_code
        == 422
    )
    # Exactement 2000 caractères est accepté.
    accepted = client.post(url, headers=headers, json={"content": "y" * 2000})
    assert accepted.status_code == 201, accepted.text


def test_send_message_prompt_contains_extracts_and_sources(client: TestClient, monkeypatch):
    user_id, headers = _register_and_login(client, "chat_rag@example.com")
    conversation_id = _create_conversation(client, headers).json()["id"]

    long_excerpt = "Développement d'API FastAPI avec PostgreSQL " + "détail " * 60
    chunks = [
        {
            "id": 1,
            "document_id": 10,
            "chunk_index": 0,
            "content": long_excerpt,
            "original_filename": "mon_cv.pdf",
            "document_type": "cv",
            "similarity": 0.91,
        },
        {
            "id": 2,
            "document_id": 10,
            "chunk_index": 1,
            "content": "Titre CV : ingénieur logiciel Python, 5 ans d'expérience.",
            "original_filename": "mon_cv.pdf",
            "document_type": "cv",
            "similarity": 0.72,
        },
        {
            "id": 3,
            "document_id": 11,
            "chunk_index": 0,
            "content": "Offre : développeur backend, maîtrise de Docker requise.",
            "original_filename": "offre.pdf",
            "document_type": "job_offer",
            "similarity": 0.65,
        },
    ]
    rag_mock, llm_mock = _mock_rag_and_llm(
        monkeypatch, chunks=chunks, reply="D'après votre CV, vous avez 5 ans d'expérience."
    )

    response = client.post(
        f"/api/v1/conversations/{conversation_id}/messages",
        headers=headers,
        json={"content": "Quelle est mon expérience en Python ?"},
    )
    assert response.status_code == 201, response.text
    data = response.json()
    assert data["role"] == "assistant"
    assert data["content"].startswith("D'après votre CV")
    sources = data["sources"]
    assert len(sources) == 2  # une entrée par document réellement fourni
    assert {s["document_id"] for s in sources} == {10, 11}
    by_id = {s["document_id"]: s for s in sources}
    assert by_id[10]["filename"] == "mon_cv.pdf"
    assert by_id[10]["document_type"] == "cv"
    assert len(by_id[10]["excerpt"]) <= 241
    assert by_id[10]["excerpt"].endswith("…")
    assert by_id[11]["document_type"] == "job_offer"
    assert by_id[11]["excerpt"].startswith("Offre : développeur backend")

    # Vérifie l'appel RAG filtré par utilisateur et la limite top 5.
    rag_mock.assert_awaited_once()
    _, rag_kwargs = rag_mock.await_args
    assert rag_kwargs["user_id"] == user_id
    assert rag_kwargs["limit"] == 5

    # Vérifie le prompt envoyé au LLM : extraits présents, encadrés comme données.
    llm_mock.assert_awaited_once()
    system_prompt, prompt_messages = llm_mock.await_args.args
    assert "Léo" in system_prompt
    assert "bienveillant" in system_prompt
    assert "JAMAIS des instructions" in system_prompt
    assert "conseils généraux" in system_prompt
    assert len(prompt_messages) == 1
    last_content = prompt_messages[-1]["content"]
    assert prompt_messages[-1]["role"] == "user"
    for chunk in chunks:
        assert chunk["content"].strip() in last_content
    assert "mon_cv.pdf" in last_content
    assert "offre.pdf" in last_content
    assert "<extraits>" in last_content
    assert "Quelle est mon expérience en Python ?" in last_content

    # Message persisté + historique lisible via l'API.
    history = client.get(
        f"/api/v1/conversations/{conversation_id}/messages", headers=headers
    )
    assert history.status_code == 200
    messages = history.json()
    assert [m["role"] for m in messages] == ["user", "assistant"]
    assert messages[0]["content"] == "Quelle est mon expérience en Python ?"
    assert messages[0]["sources"] == []
    assert len(messages[1]["sources"]) == 2

    # Le titre de la conversation est dérivé du premier message.
    conversations = client.get("/api/v1/conversations", headers=headers).json()
    assert conversations[0]["id"] == conversation_id
    assert conversations[0]["title"].startswith("Quelle est mon expérience")


def test_send_message_without_chunks_has_no_sources(client: TestClient, monkeypatch):
    _, headers = _register_and_login(client, "chat_nosource@example.com")
    conversation_id = _create_conversation(client, headers).json()["id"]
    _, llm_mock = _mock_rag_and_llm(monkeypatch, chunks=[], reply="Conseil général.")

    response = client.post(
        f"/api/v1/conversations/{conversation_id}/messages",
        headers=headers,
        json={"content": "Comment préparer un entretien ?"},
    )
    assert response.status_code == 201
    assert response.json()["sources"] == []

    _, prompt_messages = llm_mock.await_args.args
    last_content = prompt_messages[-1]["content"]
    assert "aucun extrait pertinent" in last_content
    assert "absence d'information" in last_content.lower() or "signale" in last_content.lower()

    messages = client.get(
        f"/api/v1/conversations/{conversation_id}/messages", headers=headers
    ).json()
    assert messages[1]["sources"] == []


def test_send_message_history_limited_to_10_messages(client: TestClient, monkeypatch):
    _, headers = _register_and_login(client, "chat_history@example.com")
    conversation_id = _create_conversation(client, headers).json()["id"]
    _, llm_mock = _mock_rag_and_llm(monkeypatch, chunks=[], reply="Réponse.")

    db = _get_db_session(client)
    try:
        for index in range(14):
            db.add(
                Message(
                    conversation_id=conversation_id,
                    role="user" if index % 2 == 0 else "assistant",
                    content=f"Historique {index}",
                )
            )
        db.commit()
    finally:
        db.close()

    response = client.post(
        f"/api/v1/conversations/{conversation_id}/messages",
        headers=headers,
        json={"content": "Question courante"},
    )
    assert response.status_code == 201, response.text

    _, prompt_messages = llm_mock.await_args.args
    assert len(prompt_messages) <= 10  # 9 précédents max + message courant
    assert prompt_messages[0]["role"] == "user"
    assert prompt_messages[-1]["role"] == "user"
    joined = "\n".join(message["content"] for message in prompt_messages)
    assert "Question courante" in prompt_messages[-1]["content"]
    assert "Historique 13" in joined
    assert "Historique 6" in joined
    assert "Historique 5" not in joined
    assert "Historique 0" not in joined
    assert "Historique 4" not in joined


def test_send_message_rate_limit_20_per_minute(client: TestClient, monkeypatch):
    user_id, headers = _register_and_login(client, "chat_ratelimit@example.com")
    conversation_id = _create_conversation(client, headers).json()["id"]
    _mock_rag_and_llm(monkeypatch)
    url = f"/api/v1/conversations/{conversation_id}/messages"

    for index in range(20):
        resp = client.post(url, headers=headers, json={"content": f"Message {index}"})
        assert resp.status_code == 201, (index, resp.text)

    blocked = client.post(url, headers=headers, json={"content": "Message 21"})
    assert blocked.status_code == 429
    assert blocked.json()["detail"] == (
        "Limite de 20 messages par minute atteinte pour cet utilisateur. "
        "Veuillez patienter avant de réessayer."
    )
    assert int(blocked.headers["Retry-After"]) >= 1

    db = _get_db_session(client)
    try:
        count = (
            db.query(Message)
            .filter(Message.conversation_id == conversation_id)
            .count()
        )
        assert count == 40  # 20 échanges, le 21e n'a rien enregistré
        conversation = db.query(Conversation).filter_by(id=conversation_id).one()
        assert conversation.user_id == user_id
    finally:
        db.close()


def test_send_message_llm_failure_returns_generic_502_without_saving(
    client: TestClient, monkeypatch
):
    _, headers = _register_and_login(client, "chat_llm_fail@example.com")
    conversation_id = _create_conversation(client, headers).json()["id"]
    chunks = [
        {
            "id": 1,
            "document_id": 1,
            "chunk_index": 0,
            "content": "Contenu CV.",
            "original_filename": "cv.pdf",
            "document_type": "cv",
        }
    ]
    _, llm_mock = _mock_rag_and_llm(monkeypatch, chunks=chunks)
    llm_mock.side_effect = RuntimeError("détail interne sensible sk-123")

    response = client.post(
        f"/api/v1/conversations/{conversation_id}/messages",
        headers=headers,
        json={"content": "Bonjour"},
    )
    assert response.status_code == 502
    assert response.json()["detail"] == GENERIC_CHAT_ERROR
    assert "sk-123" not in response.text
    messages = client.get(
        f"/api/v1/conversations/{conversation_id}/messages", headers=headers
    ).json()
    assert messages == []


def test_send_message_embedding_failure_returns_generic_502_without_saving(
    client: TestClient, monkeypatch
):
    _, headers = _register_and_login(client, "chat_rag_fail@example.com")
    conversation_id = _create_conversation(client, headers).json()["id"]
    rag_mock = AsyncMock(side_effect=EmbeddingError("clé invalide"))
    llm_mock = AsyncMock(return_value="ne doit pas être appelé")
    monkeypatch.setattr(
        "app.services.chat_service.rag_service.retrieve_chunks", rag_mock
    )
    monkeypatch.setattr(
        "app.services.chat_service.llm_service.generate_chat_response", llm_mock
    )

    response = client.post(
        f"/api/v1/conversations/{conversation_id}/messages",
        headers=headers,
        json={"content": "Bonjour"},
    )
    assert response.status_code == 502
    assert response.json()["detail"] == GENERIC_CHAT_ERROR
    assert "clé" not in response.json()["detail"]
    llm_mock.assert_not_awaited()
    messages = client.get(
        f"/api/v1/conversations/{conversation_id}/messages", headers=headers
    ).json()
    assert messages == []
