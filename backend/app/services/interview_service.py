from datetime import date, datetime, time, timezone
from typing import List, Optional

from fastapi import HTTPException, status
from sqlalchemy.orm import Session as DBSession

from app.models.context import Context
from app.models.question import Question
from app.models.session import Session, SessionStatus
from app.models.user import User
from app.repositories.context import context_repository
from app.repositories.question import question_repository
from app.repositories.response import response_repository
from app.repositories.session import session_repository
from app.schemas.analysis import AnalysisResponse, CriterionScores
from app.schemas.session import (
    SessionComparisonAnalysis,
    SessionComparisonItem,
    SessionComparisonResponse,
    SessionListResponse,
    SessionResponse,
    SessionSummary,
)
from app.services.llm_service import llm_service


class InterviewService:
    """Logique métier des sessions d'entretien (démarrage, réponses, fin)."""

    def _build_session_response(
        self, db: DBSession, db_session: Session
    ) -> SessionResponse:
        """Construit la réponse API : session + questions ordonnées + réponses."""
        questions = question_repository.get_by_context_id(db, db_session.context_id)
        raw_responses = response_repository.get_by_session_id(db, db_session.id)
        # Une réponse vide (ou ne contenant que des espaces) est traitée
        # comme non répondue, côté comptage et affichage.
        responses = [r for r in raw_responses if r.text and r.text.strip()]

        payload = SessionResponse.model_validate(db_session)
        payload.total_questions = len(questions)
        payload.questions = questions
        payload.responses = responses
        return payload

    def start_session(self, db: DBSession, user: User, context_id: int) -> SessionResponse:
        """Démarre une session à partir d'un Context appartenant à l'utilisateur."""
        context: Context | None = context_repository.get_by_id_and_user(
            db, context_id, user.id
        )
        if not context:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Préparation non trouvée",
            )

        # La session ne génère AUCUNE question : elle réutilise celles existantes.
        questions = question_repository.get_by_context_id(db, context_id)
        if not questions:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Aucune question générée pour cette préparation.",
            )

        db_session = session_repository.create(db, context_id=context.id, user_id=user.id)
        return self._build_session_response(db, db_session)

    def get_session(self, db: DBSession, user: User, session_id: int) -> SessionResponse:
        """Retourne une session de l'utilisateur avec ses questions ordonnées."""
        db_session = session_repository.get_by_id_and_user(db, session_id, user.id)
        if not db_session:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Session non trouvée",
            )
        return self._build_session_response(db, db_session)

    def get_my_sessions(self, db: DBSession, user: User):
        sessions = session_repository.get_by_user_id(db, user.id)
        result = []
        for db_session in sessions:
            questions = question_repository.get_by_context_id(db, db_session.context_id)
            raw_responses = response_repository.get_by_session_id(db, db_session.id)
            responses = [r for r in raw_responses if r.text and r.text.strip()]
            payload = SessionResponse.model_validate(db_session)
            payload.total_questions = len(questions)
            payload.questions = []
            payload.responses = responses
            result.append(payload)
        return result

    @staticmethod
    def _preparation_title(db_session: Session) -> str:
        context = getattr(db_session, "context", None)
        job = getattr(context, "job", None) if context is not None else None
        if job is not None and getattr(job, "original_filename", None):
            return job.original_filename
        return f"Préparation #{db_session.context_id}"

    @staticmethod
    def _score_of(db_session: Session) -> Optional[float]:
        analysis = db_session.analysis
        if not isinstance(analysis, dict):
            return None
        score = analysis.get("overall_score")
        if isinstance(score, bool) or not isinstance(score, (int, float)):
            return None
        return float(score)

    def _build_summary(
        self, db_session: Session, total_questions: int, answered_count: int
    ) -> SessionSummary:
        return SessionSummary(
            id=db_session.id,
            context_id=db_session.context_id,
            preparation_title=self._preparation_title(db_session),
            status=db_session.status,
            started_at=db_session.started_at,
            ended_at=db_session.ended_at,
            total_questions=total_questions,
            answered_count=answered_count,
            overall_score=self._score_of(db_session),
            analyzed=isinstance(db_session.analysis, dict),
        )

    def list_sessions(
        self,
        db: DBSession,
        user: User,
        *,
        limit: int = 20,
        offset: int = 0,
        session_status: Optional[SessionStatus] = None,
        context_id: Optional[int] = None,
        analyzed: Optional[bool] = None,
        date_from: Optional[date] = None,
        date_to: Optional[date] = None,
        sort: str = "started_at",
        order: str = "desc",
    ) -> SessionListResponse:
        """Liste paginée et filtrée des sessions de l'utilisateur.

        Un ``context_id`` appartenant à un autre utilisateur renvoie 404 (choix
        documenté : isolation stricte, cohérent avec le reste de l'API).
        """
        if date_from is not None and date_to is not None and date_from > date_to:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="date_from doit être antérieure ou égale à date_to.",
            )

        if context_id is not None:
            context = context_repository.get_by_id_and_user(db, context_id, user.id)
            if not context:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Préparation non trouvée",
                )

        def _start_of_day(value: date) -> datetime:
            return datetime.combine(value, time.min, tzinfo=timezone.utc)

        def _end_of_day(value: date) -> datetime:
            return datetime.combine(value, time.max, tzinfo=timezone.utc)

        rows, total = session_repository.list_for_user(
            db,
            user.id,
            limit=limit,
            offset=offset,
            status=session_status,
            context_id=context_id,
            analyzed=analyzed,
            date_from=_start_of_day(date_from) if date_from else None,
            date_to=_end_of_day(date_to) if date_to else None,
            sort=sort,
            order=order,
        )

        items = [
            self._build_summary(db_session, total_questions or 0, answered_count or 0)
            for db_session, total_questions, answered_count in rows
        ]
        return SessionListResponse(
            items=items, total=total, limit=limit, offset=offset
        )

    def compare_sessions(
        self, db: DBSession, user: User, ids: str
    ) -> SessionComparisonResponse:
        """Compare 2 à 4 sessions appartenant à l'utilisateur.

        Une session non analysée est incluse avec ``analysis = null``.
        """
        raw_parts = [part.strip() for part in (ids or "").split(",") if part.strip()]
        if not 2 <= len(raw_parts) <= 4:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Fournir entre 2 et 4 identifiants de session.",
            )
        try:
            session_ids = [int(part) for part in raw_parts]
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Les identifiants doivent être des entiers séparés par des virgules.",
            )
        if len(set(session_ids)) != len(session_ids):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Les identifiants de session doivent être uniques.",
            )

        found = session_repository.get_by_ids_and_user(db, session_ids, user.id)
        if len(found) != len(session_ids):
            # Un id inexistant ou appartenant à un autre utilisateur.
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Session non trouvée",
            )
        by_id = {db_session.id: db_session for db_session in found}

        items = [
            self._build_comparison_item(by_id[session_id])
            for session_id in session_ids
        ]
        return SessionComparisonResponse(items=items)

    def _build_comparison_item(self, db_session: Session) -> SessionComparisonItem:
        analysis = db_session.analysis if isinstance(db_session.analysis, dict) else None
        comparison_analysis = None
        if analysis is not None:
            try:
                comparison_analysis = SessionComparisonAnalysis(
                    overall_score=analysis["overall_score"],
                    criteria=CriterionScores.model_validate(analysis["criteria"]),
                    generated_at=analysis["generated_at"],
                )
            except (KeyError, TypeError, ValueError):
                # Analyse stockée incomplète : on la traite comme absente
                # plutôt que de faire échouer toute la comparaison.
                comparison_analysis = None

        return SessionComparisonItem(
            session_id=db_session.id,
            context_id=db_session.context_id,
            preparation_title=self._preparation_title(db_session),
            status=db_session.status,
            started_at=db_session.started_at,
            ended_at=db_session.ended_at,
            analysis=comparison_analysis,
        )

    def save_response(
        self, db: DBSession, user: User, session_id: int, question_id: int, text: str
    ):
        """Enregistre (ou remplace) la réponse à une question d'une session en cours."""
        db_session = session_repository.get_by_id_and_user(db, session_id, user.id)
        if not db_session:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Session non trouvée",
            )

        if db_session.status != SessionStatus.IN_PROGRESS:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cette session est terminée, impossible d'y répondre.",
            )

        # On ne fait JAMAIS confiance au question_id du frontend : on recharge la
        # question depuis la base et on vérifie qu'elle appartient bien au Context
        # de la session.
        question: Question | None = (
            db.query(Question).filter(Question.id == question_id).first()
        )
        if not question:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Question non trouvée",
            )
        if question.context_id != db_session.context_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cette question n'appartient pas à la préparation de la session.",
            )

        if not text or not text.strip():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Le texte de la réponse ne peut pas être vide.",
            )

        existing = response_repository.get_by_session_and_question(
            db, session_id, question_id
        )
        if existing:
            return response_repository.update(db, existing, text)
        return response_repository.create(db, session_id, question_id, text)

    def analyze_session(self, db: DBSession, user: User, session_id: int) -> AnalysisResponse:
        """Analyse une session terminée (idempotent, version++)."""
        db_session = session_repository.get_by_id_and_user(db, session_id, user.id)
        if not db_session:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Session non trouvée")
        if db_session.status != SessionStatus.COMPLETED:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="La session doit être terminée pour être analysée.")

        questions = question_repository.get_by_context_id(db, db_session.context_id)
        responses = response_repository.get_by_session_id(db, db_session.id)
        resp_map = {r.question_id: r for r in responses if r.text and r.text.strip()}

        qa_list = []
        for q in questions:
            r = resp_map.get(q.id)
            qa_list.append({
                "question_id": q.id,
                "question": q.text,
                "answer": r.text if r else None,
            })

        non_empty = [item for item in qa_list if item["answer"]]
        if not non_empty:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Aucune réponse à analyser")

        import asyncio
        try:
            raw = asyncio.run(llm_service.analyze_interview(qa_list))
        except Exception as e:
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"Analyse IA indisponible : {e}")

        from datetime import datetime, timezone
        try:
            resp_by_id = {r["question_id"]: r for r in raw.get("responses", [])}
            normalized_responses = []
            for item in qa_list:
                qid = item["question_id"]
                r = resp_by_id.get(qid, {})
                answered = bool(item["answer"])
                if not answered:
                    normalized_responses.append({
                        "question_id": qid,
                        "question": item["question"],
                        "answered": False,
                        "score": None,
                        "feedback": None,
                        "improved_answer": None,
                    })
                else:
                    normalized_responses.append({
                        "question_id": qid,
                        "question": item["question"],
                        "answered": True,
                        "score": r.get("score"),
                        "feedback": r.get("feedback"),
                        "improved_answer": r.get("improved_answer"),
                    })
            raw["responses"] = normalized_responses

            prev = db_session.analysis if isinstance(db_session.analysis, dict) else {}
            version = (prev.get("version", 0) if isinstance(prev, dict) else 0) + 1
            raw["version"] = version
            raw["model"] = getattr(llm_service, "model", "gemini")
            raw["generated_at"] = datetime.now(timezone.utc).isoformat()

            analysis = AnalysisResponse.model_validate(raw)
        except Exception as e:
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"Analyse IA invalide : {e}")

        db_session.analysis = analysis.model_dump(mode="json")
        db.add(db_session)
        db.commit()
        db.refresh(db_session)
        return analysis


    def complete_session(self, db: DBSession, user: User, session_id: int) -> SessionResponse:
        """Termine une session en cours."""
        db_session = session_repository.get_by_id_and_user(db, session_id, user.id)
        if not db_session:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Session non trouvée",
            )

        if db_session.status != SessionStatus.IN_PROGRESS:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cette session est déjà terminée.",
            )

        db_session.status = SessionStatus.COMPLETED
        db_session.ended_at = datetime.now(timezone.utc)
        db.add(db_session)
        db.commit()
        db.refresh(db_session)

        # Analyse IA best-effort : ne bloque jamais la clôture.
        non_empty = [
            r for r in response_repository.get_by_session_id(db, db_session.id)
            if r.text and r.text.strip()
        ]
        if non_empty:
            try:
                self.analyze_session(db, user, db_session.id)
            except Exception as e:
                import logging
                logging.getLogger(__name__).warning(
                    "Analyse IA échouée pour la session %s : %s", db_session.id, e
                )

        return self._build_session_response(db, db_session)


interview_service = InterviewService()
