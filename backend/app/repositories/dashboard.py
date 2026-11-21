"""Accès aux données agrégées du tableau de bord.

Toutes les méthodes sont filtrées par ``user_id`` (isolation stricte) et
n'exécutent qu'un nombre **constant** de requêtes SQL, quel que soit le nombre
de préparations de l'utilisateur. La lecture du JSON d'analyse est faite en
Python après une requête unique, conformément à la consigne (pas d'expression
JSONB fragile côté SQL).
"""
from collections import defaultdict
from typing import Dict, List

from sqlalchemy import func
from sqlalchemy.orm import Session as DBSession, joinedload

from app.models.context import Context
from app.models.document import Document
from app.models.question import Question
from app.models.response import Response
from app.models.session import Session


class DashboardRepository:
    def count_documents_by_type(
        self, db: DBSession, user_id: int
    ) -> Dict[str, int]:
        rows = (
            db.query(Document.document_type, func.count(Document.id))
            .filter(Document.user_id == user_id)
            .group_by(Document.document_type)
            .all()
        )
        counts: Dict[str, int] = defaultdict(int)
        for document_type, count in rows:
            key = getattr(document_type, "value", document_type)
            counts[str(key)] += count
        return dict(counts)

    def get_contexts_with_documents(
        self, db: DBSession, user_id: int
    ) -> List[Context]:
        """Une seule requête (deux LEFT JOIN vers documents, aliasés)."""
        return (
            db.query(Context)
            .options(joinedload(Context.cv), joinedload(Context.job))
            .filter(Context.user_id == user_id)
            .order_by(Context.created_at.desc())
            .all()
        )

    def count_questions_by_context(
        self, db: DBSession, user_id: int
    ) -> Dict[int, int]:
        rows = (
            db.query(Question.context_id, func.count(Question.id))
            .join(Context, Context.id == Question.context_id)
            .filter(Context.user_id == user_id)
            .group_by(Question.context_id)
            .all()
        )
        return {context_id: count for context_id, count in rows}

    def get_sessions_with_analysis(
        self, db: DBSession, user_id: int
    ) -> List[Session]:
        """Une requête unique : le JSON d'analyse est lu en Python ensuite."""
        return (
            db.query(Session)
            .filter(Session.user_id == user_id)
            .order_by(Session.started_at.desc())
            .all()
        )

    def count_answered_responses(
        self, db: DBSession, session_ids: List[int]
    ) -> Dict[int, int]:
        """Nombre de réponses non vides par session (réponses vides ignorées)."""
        if not session_ids:
            return {}
        rows = (
            db.query(Response.session_id, func.count(Response.id))
            .filter(
                Response.session_id.in_(session_ids),
                func.length(func.trim(Response.text)) > 0,
            )
            .group_by(Response.session_id)
            .all()
        )
        return {session_id: count for session_id, count in rows}


dashboard_repository = DashboardRepository()
