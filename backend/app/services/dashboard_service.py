"""Logique métier du tableau de bord agrégé.

Le service reçoit des données déjà chargées par le repository et effectue les
calculs en Python (moyennes, tri, agrégats). Il ne contient aucun accès direct
à la base : la séparation endpoint → service → repository reste respectée.
"""
from typing import Dict, List, Optional, Sequence

from sqlalchemy.orm import Session as DBSession

from app.models.context import Context
from app.models.session import Session, SessionStatus
from app.models.user import User
from app.repositories.dashboard import dashboard_repository
from app.schemas.dashboard import (
    DashboardCounts,
    DashboardPreparation,
    DashboardResponse,
    WeakestCriterion,
)
from app.schemas.session import SessionSummary

CRITERIA = ("pertinence", "structure", "clarte", "vocabulaire")


def _number(value) -> Optional[float]:
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value)
    return None


def _analysis_of(session: Session) -> Optional[dict]:
    return session.analysis if isinstance(session.analysis, dict) else None


def _score_of(session: Session) -> Optional[float]:
    analysis = _analysis_of(session)
    if not analysis:
        return None
    return _number(analysis.get("overall_score"))


def _preparation_title(context: Context) -> str:
    job = context.job.original_filename if context.job else None
    cv = context.cv.original_filename if context.cv else None
    if job and cv:
        return f"{job} · {cv}"
    return job or cv or f"Préparation #{context.id}"


class DashboardService:
    def get_dashboard(self, db: DBSession, user: User) -> DashboardResponse:
        # Les appels ci-dessous sont exécutés une seule fois chacun, quel que
        # soit le nombre de préparations : le nombre total de requêtes SQL est
        # donc constant.
        document_counts = dashboard_repository.count_documents_by_type(db, user.id)
        contexts = dashboard_repository.get_contexts_with_documents(db, user.id)
        questions_by_context = dashboard_repository.count_questions_by_context(db, user.id)
        sessions = dashboard_repository.get_sessions_with_analysis(db, user.id)

        sessions_by_context: Dict[int, List[Session]] = {}
        for session in sessions:
            sessions_by_context.setdefault(session.context_id, []).append(session)

        analyzed_sessions = [s for s in sessions if _analysis_of(s) is not None]
        scores = [score for s in analyzed_sessions if (score := _score_of(s)) is not None]

        counts = DashboardCounts(
            cv_documents=document_counts.get("cv", 0),
            job_offer_documents=document_counts.get("job_offer", 0),
            preparations=len(contexts),
            sessions_total=len(sessions),
            sessions_completed=sum(
                1 for s in sessions if s.status == SessionStatus.COMPLETED
            ),
            sessions_in_progress=sum(
                1 for s in sessions if s.status == SessionStatus.IN_PROGRESS
            ),
            sessions_analyzed=len(analyzed_sessions),
        )

        average_score = round(sum(scores) / len(scores), 2) if scores else None

        titles = {context.id: _preparation_title(context) for context in contexts}

        recent_sessions = sessions[:5]
        in_progress = [s for s in sessions if s.status == SessionStatus.IN_PROGRESS]

        summary_ids = list({s.id for s in recent_sessions} | {s.id for s in in_progress})
        answered_counts = dashboard_repository.count_answered_responses(db, summary_ids)

        def summary(session: Session) -> SessionSummary:
            analysis = _analysis_of(session)
            return SessionSummary(
                id=session.id,
                context_id=session.context_id,
                preparation_title=titles.get(
                    session.context_id, f"Préparation #{session.context_id}"
                ),
                status=session.status,
                started_at=session.started_at,
                ended_at=session.ended_at,
                total_questions=questions_by_context.get(session.context_id, 0),
                answered_count=answered_counts.get(session.id, 0),
                overall_score=_score_of(session),
                analyzed=analysis is not None,
            )

        preparations = [
            self._build_preparation(
                context,
                sessions_by_context.get(context.id, []),
                questions_by_context.get(context.id, 0),
            )
            for context in contexts
        ]

        return DashboardResponse(
            counts=counts,
            average_score=average_score,
            recent_sessions=[summary(s) for s in recent_sessions],
            preparations=preparations,
            in_progress_sessions=[summary(s) for s in in_progress],
            weakest_criteria=self._weakest_criteria(analyzed_sessions),
        )

    def _build_preparation(
        self, context: Context, sessions: Sequence[Session], questions_count: int
    ) -> DashboardPreparation:
        last_session_at = max((s.started_at for s in sessions), default=None)
        last_score = next(
            (
                score
                for s in sessions
                if (score := _score_of(s)) is not None
            ),
            None,
        )
        return DashboardPreparation(
            id=context.id,
            title=_preparation_title(context),
            cv_filename=context.cv.original_filename if context.cv else None,
            job_filename=context.job.original_filename if context.job else None,
            questions_count=questions_count,
            sessions_count=len(sessions),
            last_score=last_score,
            last_session_at=last_session_at,
        )

    def _weakest_criteria(
        self, analyzed_sessions: Sequence[Session]
    ) -> List[WeakestCriterion]:
        values: Dict[str, List[float]] = {criterion: [] for criterion in CRITERIA}
        for session in analyzed_sessions:
            criteria = (_analysis_of(session) or {}).get("criteria") or {}
            for criterion in CRITERIA:
                value = _number(criteria.get(criterion))
                if value is not None:
                    values[criterion].append(value)

        averages = [
            WeakestCriterion(
                criterion=criterion,
                average_score=round(sum(scores) / len(scores), 2),
            )
            for criterion, scores in values.items()
            if scores
        ]
        averages.sort(key=lambda item: (item.average_score, item.criterion))
        return averages[:2]


dashboard_service = DashboardService()
