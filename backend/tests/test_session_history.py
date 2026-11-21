"""Tests de l'historique avancé et du comparateur de sessions.

Couvre ``GET /api/v1/sessions`` (pagination, filtres, tri, validation) et
``GET /api/v1/sessions/compare``. Aucun appel Gemini : les sessions et leurs
analyses sont insérées directement en base.
"""
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional, Tuple

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.context import Context
from app.models.document import Document, DocumentType
from app.models.question import Question
from app.models.session import Session as InterviewSession, SessionStatus


def _register_and_login(client: TestClient, email: str) -> Tuple[int, Dict[str, str]]:
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "secretpassword123", "full_name": "History User"},
    )
    assert reg.status_code == 201, reg.text
    login = client.post(
        "/api/v1/auth/login", json={"email": email, "password": "secretpassword123"}
    )
    assert login.status_code == 200, login.text
    return reg.json()["id"], {"Authorization": f"Bearer {login.json()['access_token']}"}


def _db(client: TestClient) -> Session:
    return next(client.app.dependency_overrides[get_db]())


def _create_preparation(
    db: Session, user_id: int, suffix: str
) -> Tuple[int, List[int]]:
    cv = Document(
        user_id=user_id,
        document_type=DocumentType.CV,
        original_filename=f"cv_{suffix}.pdf",
        stored_filename=f"hist_cv_{suffix}.pdf",
        file_path=f"/tmp/hist_cv_{suffix}.pdf",
        file_size=100,
        mime_type="application/pdf",
        extracted_text="CV",
    )
    job = Document(
        user_id=user_id,
        document_type=DocumentType.JOB_OFFER,
        original_filename=f"job_{suffix}.pdf",
        stored_filename=f"hist_job_{suffix}.pdf",
        file_path=f"/tmp/hist_job_{suffix}.pdf",
        file_size=100,
        mime_type="application/pdf",
        extracted_text="Job",
    )
    db.add_all([cv, job])
    db.commit()
    db.refresh(cv)
    db.refresh(job)

    context = Context(user_id=user_id, cv_id=cv.id, job_id=job.id)
    db.add(context)
    db.commit()
    db.refresh(context)

    question_ids = []
    for index in range(3):
        question = Question(
            context_id=context.id,
            text=f"Question {suffix} {index}",
            category="general",
            difficulty="medium",
            order_index=index,
            expected_duration_seconds=120,
        )
        db.add(question)
        db.flush()
        question_ids.append(question.id)
    db.commit()
    return context.id, question_ids


def _analysis(score: float, generated_at: datetime) -> dict:
    return {
        "version": 1,
        "overall_score": score,
        "criteria": {
            "pertinence": score,
            "structure": score,
            "clarte": score,
            "vocabulaire": score,
        },
        "strengths": [],
        "weaknesses": [],
        "advice": [],
        "responses": [],
        "model": "gemini-test",
        "generated_at": generated_at.isoformat(),
    }


def _add_session(
    db: Session,
    user_id: int,
    context_id: int,
    *,
    status: SessionStatus,
    started_at: datetime,
    analysis: Optional[dict] = None,
) -> int:
    db_session = InterviewSession(
        context_id=context_id,
        user_id=user_id,
        status=status,
        started_at=started_at,
        ended_at=started_at + timedelta(hours=1)
        if status == SessionStatus.COMPLETED
        else None,
        analysis=analysis,
    )
    db.add(db_session)
    db.commit()
    db.refresh(db_session)
    return db_session.id


def _seed_history(client: TestClient, email: str):
    """Crée 2 préparations et 4 sessions contrôlées.

    S1 : prépa A, terminée, analysée (score 5), 2026-02-01
    S2 : prépa A, terminée, analysée (score 9), 2026-02-02
    S3 : prépa B, en cours, non analysée, 2026-02-03
    S4 : prépa B, terminée, non analysée, 2026-02-04
    """
    user_id, headers = _register_and_login(client, email)
    db = _db(client)
    try:
        ctx_a, _ = _create_preparation(db, user_id, f"{email.split('@')[0]}_a")
        ctx_b, _ = _create_preparation(db, user_id, f"{email.split('@')[0]}_b")

        s1 = _add_session(
            db,
            user_id,
            ctx_a,
            status=SessionStatus.COMPLETED,
            started_at=datetime(2026, 2, 1, 9, tzinfo=timezone.utc),
            analysis=_analysis(5.0, datetime(2026, 2, 1, 10, tzinfo=timezone.utc)),
        )
        s2 = _add_session(
            db,
            user_id,
            ctx_a,
            status=SessionStatus.COMPLETED,
            started_at=datetime(2026, 2, 2, 9, tzinfo=timezone.utc),
            analysis=_analysis(9.0, datetime(2026, 2, 2, 10, tzinfo=timezone.utc)),
        )
        s3 = _add_session(
            db,
            user_id,
            ctx_b,
            status=SessionStatus.IN_PROGRESS,
            started_at=datetime(2026, 2, 3, 9, tzinfo=timezone.utc),
        )
        s4 = _add_session(
            db,
            user_id,
            ctx_b,
            status=SessionStatus.COMPLETED,
            started_at=datetime(2026, 2, 4, 9, tzinfo=timezone.utc),
        )
    finally:
        db.close()

    return {
        "user_id": user_id,
        "headers": headers,
        "ctx_a": ctx_a,
        "ctx_b": ctx_b,
        "s1": s1,
        "s2": s2,
        "s3": s3,
        "s4": s4,
    }


def test_sessions_list_requires_auth(client: TestClient):
    assert client.get("/api/v1/sessions").status_code == 401


def test_sessions_list_default_and_legacy_compatibility(client: TestClient):
    data = _seed_history(client, "hist_default@example.com")
    headers = data["headers"]

    response = client.get("/api/v1/sessions", headers=headers)
    assert response.status_code == 200, response.text
    body = response.json()

    assert body["total"] == 4
    assert body["limit"] == 20
    assert body["offset"] == 0
    assert [item["id"] for item in body["items"]] == [
        data["s4"],
        data["s3"],
        data["s2"],
        data["s1"],
    ]
    first = body["items"][0]
    assert "responses" not in first
    assert "questions" not in first
    assert first["preparation_title"] == "job_hist_default_a.pdf" or first[
        "preparation_title"
    ].startswith("job_")
    assert first["answered_count"] == 0
    assert first["total_questions"] == 3

    # L'ancien endpoint (slash final) reste un tableau complet.
    legacy = client.get("/api/v1/sessions/", headers=headers)
    assert legacy.status_code == 200, legacy.text
    assert isinstance(legacy.json(), list)
    assert len(legacy.json()) == 4
    assert "responses" in legacy.json()[0]


def test_sessions_list_pagination(client: TestClient):
    data = _seed_history(client, "hist_pagination@example.com")
    headers = data["headers"]

    response = client.get(
        "/api/v1/sessions?limit=2&offset=1", headers=headers
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["total"] == 4
    assert body["limit"] == 2
    assert body["offset"] == 1
    assert [item["id"] for item in body["items"]] == [data["s3"], data["s2"]]


def test_sessions_list_filters(client: TestClient):
    data = _seed_history(client, "hist_filters@example.com")
    headers = data["headers"]

    completed = client.get("/api/v1/sessions?status=completed", headers=headers).json()
    assert completed["total"] == 3
    assert {item["id"] for item in completed["items"]} == {
        data["s1"],
        data["s2"],
        data["s4"],
    }

    in_progress = client.get(
        "/api/v1/sessions?status=in_progress", headers=headers
    ).json()
    assert in_progress["total"] == 1
    assert in_progress["items"][0]["id"] == data["s3"]

    by_context = client.get(
        f"/api/v1/sessions?context_id={data['ctx_a']}", headers=headers
    ).json()
    assert by_context["total"] == 2
    assert {item["id"] for item in by_context["items"]} == {data["s1"], data["s2"]}

    analyzed = client.get("/api/v1/sessions?analyzed=true", headers=headers).json()
    assert analyzed["total"] == 2
    assert {item["id"] for item in analyzed["items"]} == {data["s1"], data["s2"]}

    not_analyzed = client.get(
        "/api/v1/sessions?analyzed=false", headers=headers
    ).json()
    assert not_analyzed["total"] == 2
    assert {item["id"] for item in not_analyzed["items"]} == {data["s3"], data["s4"]}

    ranged = client.get(
        "/api/v1/sessions?date_from=2026-02-02&date_to=2026-02-03", headers=headers
    ).json()
    assert ranged["total"] == 2
    assert {item["id"] for item in ranged["items"]} == {data["s2"], data["s3"]}

    # La borne haute inclut toute la journée.
    same_day = client.get(
        "/api/v1/sessions?date_from=2026-02-04&date_to=2026-02-04", headers=headers
    ).json()
    assert same_day["total"] == 1
    assert same_day["items"][0]["id"] == data["s4"]


def test_sessions_list_sorting_by_score(client: TestClient):
    data = _seed_history(client, "hist_sort@example.com")
    headers = data["headers"]

    descending = client.get(
        "/api/v1/sessions?sort=score&order=desc", headers=headers
    ).json()
    scores = [item["overall_score"] for item in descending["items"]]
    assert scores == [9.0, 5.0, None, None]

    ascending = client.get(
        "/api/v1/sessions?sort=score&order=asc", headers=headers
    ).json()
    scores = [item["overall_score"] for item in ascending["items"]]
    # Les sessions non analysées restent en fin de liste (NULLS LAST).
    assert scores == [5.0, 9.0, None, None]


def test_sessions_list_invalid_parameters(client: TestClient):
    data = _seed_history(client, "hist_invalid@example.com")
    headers = data["headers"]

    for query in [
        "limit=0",
        "limit=101",
        "offset=-1",
        "status=bogus",
        "sort=bogus",
        "order=bogus",
        "date_from=not-a-date",
        "date_from=2026-02-05&date_to=2026-02-01",
    ]:
        response = client.get(f"/api/v1/sessions?{query}", headers=headers)
        assert response.status_code == 422, f"{query} -> {response.status_code}"


def test_sessions_list_foreign_context_returns_404(client: TestClient):
    data = _seed_history(client, "hist_foreign_ctx@example.com")
    _, intruder_headers = _register_and_login(client, "hist_foreign_intruder@example.com")

    response = client.get(
        f"/api/v1/sessions?context_id={data['ctx_a']}", headers=intruder_headers
    )
    assert response.status_code == 404


def test_sessions_list_isolation_between_users(client: TestClient):
    _seed_history(client, "hist_iso_owner@example.com")
    _, intruder_headers = _register_and_login(client, "hist_iso_intruder@example.com")

    response = client.get("/api/v1/sessions", headers=intruder_headers)
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["total"] == 0
    assert body["items"] == []


def test_compare_two_sessions(client: TestClient):
    data = _seed_history(client, "hist_compare_ok@example.com")
    headers = data["headers"]

    response = client.get(
        f"/api/v1/sessions/compare?ids={data['s1']},{data['s3']}", headers=headers
    )
    assert response.status_code == 200, response.text
    items = response.json()["items"]
    assert [item["session_id"] for item in items] == [data["s1"], data["s3"]]

    analyzed = items[0]
    assert analyzed["analysis"]["overall_score"] == 5.0
    assert analyzed["analysis"]["criteria"] == {
        "pertinence": 5.0,
        "structure": 5.0,
        "clarte": 5.0,
        "vocabulaire": 5.0,
    }
    assert analyzed["analysis"]["generated_at"] is not None

    not_analyzed = items[1]
    assert not_analyzed["analysis"] is None
    assert not_analyzed["status"] == "in_progress"


def test_compare_foreign_session_returns_404(client: TestClient):
    data = _seed_history(client, "hist_compare_owner@example.com")
    _, intruder_headers = _register_and_login(client, "hist_compare_intruder@example.com")

    response = client.get(
        f"/api/v1/sessions/compare?ids={data['s1']},{data['s2']}",
        headers=intruder_headers,
    )
    assert response.status_code == 404


def test_compare_invalid_ids(client: TestClient):
    data = _seed_history(client, "hist_compare_invalid@example.com")
    headers = data["headers"]
    ids = [data["s1"], data["s2"], data["s3"], data["s4"]]

    assert client.get("/api/v1/sessions/compare", headers=headers).status_code == 422
    assert (
        client.get(
            f"/api/v1/sessions/compare?ids={ids[0]}", headers=headers
        ).status_code
        == 422
    )
    assert (
        client.get(
            f"/api/v1/sessions/compare?ids={','.join(map(str, ids))},{ids[0]}",
            headers=headers,
        ).status_code
        == 422
    )
    assert (
        client.get(
            f"/api/v1/sessions/compare?ids={ids[0]},abc", headers=headers
        ).status_code
        == 422
    )
    assert (
        client.get(
            f"/api/v1/sessions/compare?ids={ids[0]},{ids[0]}", headers=headers
        ).status_code
        == 422
    )


def test_compare_requires_auth(client: TestClient):
    assert client.get("/api/v1/sessions/compare?ids=1,2").status_code == 401
