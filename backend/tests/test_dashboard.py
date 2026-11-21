"""Tests du tableau de bord agrégé (``GET /api/v1/dashboard``).

Les données sont créées directement en base (aucun appel Gemini) afin de
contrôler précisément les compteurs, les moyennes et l'isolation par
utilisateur. Un test dédié vérifie que le nombre de requêtes SQL reste
constant, quel que soit le nombre de préparations.
"""
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Tuple

from fastapi.testclient import TestClient
from sqlalchemy import event
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.context import Context
from app.models.document import Document, DocumentType
from app.models.question import Question
from app.models.response import Response
from app.models.session import Session as InterviewSession, SessionStatus
from tests.conftest import engine

CRITERIA = ("pertinence", "structure", "clarte", "vocabulaire")


def _register_and_login(client: TestClient, email: str) -> Tuple[int, Dict[str, str]]:
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "secretpassword123", "full_name": "Dashboard User"},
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
    db: Session, user_id: int, suffix: str, n_questions: int = 3
) -> Tuple[int, List[int]]:
    cv = Document(
        user_id=user_id,
        document_type=DocumentType.CV,
        original_filename=f"cv_{suffix}.pdf",
        stored_filename=f"stored_cv_{suffix}.pdf",
        file_path=f"/tmp/cv_{suffix}.pdf",
        file_size=100,
        mime_type="application/pdf",
        extracted_text="CV",
    )
    job = Document(
        user_id=user_id,
        document_type=DocumentType.JOB_OFFER,
        original_filename=f"job_{suffix}.pdf",
        stored_filename=f"stored_job_{suffix}.pdf",
        file_path=f"/tmp/job_{suffix}.pdf",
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
    for index in range(n_questions):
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


def _analysis(score: float, criteria: Dict[str, float]) -> dict:
    return {
        "version": 1,
        "overall_score": score,
        "criteria": criteria,
        "strengths": ["Point fort"],
        "weaknesses": ["Point faible"],
        "advice": ["Conseil"],
        "responses": [],
        "model": "gemini-test",
        "generated_at": datetime.now(timezone.utc).isoformat(),
    }


def _add_session(
    db: Session,
    user_id: int,
    context_id: int,
    *,
    status: SessionStatus,
    started_at: datetime,
    analysis: dict | None = None,
    answered_question_ids: List[int] | None = None,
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
    for question_id in answered_question_ids or []:
        db.add(
            Response(
                session_id=db_session.id,
                question_id=question_id,
                text="Réponse de test",
            )
        )
    db.commit()
    return db_session.id


def _count_selects_during_dashboard(
    client: TestClient, headers: Dict[str, str]
) -> int:
    statements: List[str] = []

    def before_cursor_execute(conn, cursor, statement, parameters, context, executemany):
        if statement.lstrip().upper().startswith("SELECT"):
            statements.append(statement)

    event.listen(engine, "before_cursor_execute", before_cursor_execute)
    try:
        response = client.get("/api/v1/dashboard", headers=headers)
        assert response.status_code == 200, response.text
    finally:
        event.remove(engine, "before_cursor_execute", before_cursor_execute)
    return len(statements)


def test_dashboard_requires_auth(client: TestClient):
    assert client.get("/api/v1/dashboard").status_code == 401


def test_dashboard_empty_user(client: TestClient):
    _, headers = _register_and_login(client, "dash_empty@example.com")

    response = client.get("/api/v1/dashboard", headers=headers)
    assert response.status_code == 200, response.text
    data = response.json()

    assert data["counts"] == {
        "cv_documents": 0,
        "job_offer_documents": 0,
        "preparations": 0,
        "sessions_total": 0,
        "sessions_completed": 0,
        "sessions_in_progress": 0,
        "sessions_analyzed": 0,
    }
    assert data["average_score"] is None
    assert data["recent_sessions"] == []
    assert data["preparations"] == []
    assert data["in_progress_sessions"] == []
    assert data["weakest_criteria"] == []


def test_dashboard_mixed_data(client: TestClient):
    user_id, headers = _register_and_login(client, "dash_mixed@example.com")
    db = _db(client)
    try:
        ctx_a, questions_a = _create_preparation(db, user_id, "mixed_a", n_questions=3)
        ctx_b, questions_b = _create_preparation(db, user_id, "mixed_b", n_questions=4)

        _add_session(
            db,
            user_id,
            ctx_a,
            status=SessionStatus.COMPLETED,
            started_at=datetime(2026, 1, 1, 9, tzinfo=timezone.utc),
            analysis=_analysis(
                6.0,
                {"pertinence": 4.0, "structure": 8.0, "clarte": 6.0, "vocabulaire": 7.0},
            ),
            answered_question_ids=questions_a[:2],
        )
        _add_session(
            db,
            user_id,
            ctx_b,
            status=SessionStatus.COMPLETED,
            started_at=datetime(2026, 1, 2, 9, tzinfo=timezone.utc),
            analysis=_analysis(
                8.0,
                {"pertinence": 6.0, "structure": 8.0, "clarte": 6.0, "vocabulaire": 9.0},
            ),
            answered_question_ids=questions_b[:1],
        )
        _add_session(
            db,
            user_id,
            ctx_a,
            status=SessionStatus.IN_PROGRESS,
            started_at=datetime(2026, 1, 3, 9, tzinfo=timezone.utc),
        )
    finally:
        db.close()

    response = client.get("/api/v1/dashboard", headers=headers)
    assert response.status_code == 200, response.text
    data = response.json()

    assert data["counts"] == {
        "cv_documents": 2,
        "job_offer_documents": 2,
        "preparations": 2,
        "sessions_total": 3,
        "sessions_completed": 2,
        "sessions_in_progress": 1,
        "sessions_analyzed": 2,
    }
    assert data["average_score"] == 7.0

    # Sessions récentes : la plus récente d'abord (sans analyse comprise).
    assert [s["started_at"] for s in data["recent_sessions"]] == [
        "2026-01-03T09:00:00",
        "2026-01-02T09:00:00",
        "2026-01-01T09:00:00",
    ]
    latest = data["recent_sessions"][0]
    assert latest["status"] == "in_progress"
    assert latest["overall_score"] is None
    assert latest["analyzed"] is False
    assert latest["total_questions"] == 3
    assert latest["answered_count"] == 0

    by_id = {prep["id"]: prep for prep in data["preparations"]}
    prep_a = by_id[ctx_a]
    assert prep_a["questions_count"] == 3
    assert prep_a["sessions_count"] == 2
    assert prep_a["last_score"] == 6.0
    assert prep_a["last_session_at"] == "2026-01-03T09:00:00"
    assert prep_a["cv_filename"] == "cv_mixed_a.pdf"
    assert prep_a["job_filename"] == "job_mixed_a.pdf"

    prep_b = by_id[ctx_b]
    assert prep_b["questions_count"] == 4
    assert prep_b["sessions_count"] == 1
    assert prep_b["last_score"] == 8.0

    assert [s["id"] for s in data["in_progress_sessions"]] == [latest["id"]]

    # Moyennes : pertinence 5, structure 8, clarte 6, vocabulaire 8.
    assert data["weakest_criteria"] == [
        {"criterion": "pertinence", "average_score": 5.0},
        {"criterion": "clarte", "average_score": 6.0},
    ]


def test_dashboard_isolation_between_users(client: TestClient):
    owner_id, _ = _register_and_login(client, "dash_owner@example.com")
    _, intruder_headers = _register_and_login(client, "dash_intruder@example.com")

    db = _db(client)
    try:
        ctx, questions = _create_preparation(db, owner_id, "dash_iso")
        _add_session(
            db,
            owner_id,
            ctx,
            status=SessionStatus.COMPLETED,
            started_at=datetime(2026, 3, 1, 9, tzinfo=timezone.utc),
            analysis=_analysis(
                7.0,
                {"pertinence": 7.0, "structure": 7.0, "clarte": 7.0, "vocabulaire": 7.0},
            ),
            answered_question_ids=questions[:1],
        )
    finally:
        db.close()

    response = client.get("/api/v1/dashboard", headers=intruder_headers)
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["counts"]["sessions_total"] == 0
    assert data["counts"]["preparations"] == 0
    assert data["average_score"] is None
    assert data["recent_sessions"] == []
    assert data["preparations"] == []


def test_dashboard_query_count_is_constant(client: TestClient):
    user_id, headers = _register_and_login(client, "dash_query_count@example.com")

    db = _db(client)
    try:
        _create_preparation(db, user_id, "qcount_0")
    finally:
        db.close()

    with_one_preparation = _count_selects_during_dashboard(client, headers)

    db = _db(client)
    try:
        for index in range(1, 20):
            _create_preparation(db, user_id, f"qcount_{index}")
    finally:
        db.close()

    with_twenty_preparations = _count_selects_during_dashboard(client, headers)

    assert with_one_preparation == with_twenty_preparations
    # Garde-fou : auth (1) + documents (1) + contextes (1) + questions (1)
    # + sessions (1) + réponses des sessions récentes/en cours (1).
    assert with_twenty_preparations <= 8
