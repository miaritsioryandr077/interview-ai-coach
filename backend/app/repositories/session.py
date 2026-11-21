from datetime import datetime
from typing import List, Optional, Tuple

from sqlalchemy import func, select
from sqlalchemy.orm import Session as DBSession, joinedload

from app.models.context import Context
from app.models.question import Question
from app.models.response import Response
from app.models.session import Session, SessionStatus


class SessionRepository:
    def create(self, db: DBSession, context_id: int, user_id: int) -> Session:
        db_session = Session(
            context_id=context_id,
            user_id=user_id,
            status=SessionStatus.IN_PROGRESS,
        )
        db.add(db_session)
        db.commit()
        db.refresh(db_session)
        return db_session

    def get_by_id(self, db: DBSession, session_id: int) -> Optional[Session]:
        return db.query(Session).options(
            joinedload(Session.context),
            joinedload(Session.responses),
        ).filter(Session.id == session_id).first()

    def get_by_id_and_user(
        self, db: DBSession, session_id: int, user_id: int
    ) -> Optional[Session]:
        """Retourne la session uniquement si elle appartient à l'utilisateur."""
        return db.query(Session).options(
            joinedload(Session.context),
            joinedload(Session.responses),
        ).filter(Session.id == session_id, Session.user_id == user_id).first()

    def get_by_user_id(self, db: DBSession, user_id: int) -> List[Session]:
        return (
            db.query(Session)
            .options(joinedload(Session.context))
            .filter(Session.user_id == user_id)
            .order_by(Session.started_at.desc())
            .all()
        )

    def _list_filters(
        self,
        user_id: int,
        status: Optional[SessionStatus] = None,
        context_id: Optional[int] = None,
        analyzed: Optional[bool] = None,
        date_from: Optional[datetime] = None,
        date_to: Optional[datetime] = None,
    ) -> list:
        conditions = [Session.user_id == user_id]
        if status is not None:
            conditions.append(Session.status == status)
        if context_id is not None:
            conditions.append(Session.context_id == context_id)
        # ``analysis`` est un type JSON : selon la façon dont la valeur a été
        # écrite, une session non analysée peut être SQL NULL *ou* le JSON
        # ``null``. On teste donc la présence du score, ce qui fonctionne de
        # façon identique sur SQLite et PostgreSQL.
        score_expression = Session.analysis["overall_score"].as_float()
        if analyzed is True:
            conditions.append(score_expression.isnot(None))
        elif analyzed is False:
            conditions.append(score_expression.is_(None))
        if date_from is not None:
            conditions.append(Session.started_at >= date_from)
        if date_to is not None:
            conditions.append(Session.started_at <= date_to)
        return conditions

    def list_for_user(
        self,
        db: DBSession,
        user_id: int,
        *,
        limit: int,
        offset: int,
        status: Optional[SessionStatus] = None,
        context_id: Optional[int] = None,
        analyzed: Optional[bool] = None,
        date_from: Optional[datetime] = None,
        date_to: Optional[datetime] = None,
        sort: str = "started_at",
        order: str = "desc",
    ) -> Tuple[List[tuple], int]:
        """Liste paginée et filtrée, avec compteurs calculés en SQL.

        Deux requêtes au total (count + page), sans boucle par session.
        """
        conditions = self._list_filters(
            user_id=user_id,
            status=status,
            context_id=context_id,
            analyzed=analyzed,
            date_from=date_from,
            date_to=date_to,
        )

        total = (
            db.query(func.count(Session.id)).filter(*conditions).scalar() or 0
        )

        question_count = (
            select(func.count(Question.id))
            .where(Question.context_id == Session.context_id)
            .correlate(Session)
            .scalar_subquery()
        )
        answered_count = (
            select(func.count(Response.id))
            .where(
                Response.session_id == Session.id,
                func.length(func.trim(Response.text)) > 0,
            )
            .correlate(Session)
            .scalar_subquery()
        )

        query = (
            db.query(
                Session,
                question_count.label("total_questions"),
                answered_count.label("answered_count"),
            )
            .filter(*conditions)
            .options(joinedload(Session.context).joinedload(Context.job))
        )

        if sort == "score":
            order_column = Session.analysis["overall_score"].as_float()
        else:
            order_column = Session.started_at

        if order == "asc":
            query = query.order_by(
                order_column.asc().nulls_last(), Session.id.asc()
            )
        else:
            query = query.order_by(
                order_column.desc().nulls_last(), Session.id.desc()
            )

        rows = query.offset(offset).limit(limit).all()
        return rows, int(total)

    def get_by_ids_and_user(
        self, db: DBSession, session_ids: List[int], user_id: int
    ) -> List[Session]:
        """Sessions appartenant à l'utilisateur, relations pré-chargées."""
        if not session_ids:
            return []
        return (
            db.query(Session)
            .options(joinedload(Session.context).joinedload(Context.job))
            .filter(Session.id.in_(session_ids), Session.user_id == user_id)
            .all()
        )

    def complete(self, db: DBSession, db_session: Session) -> Session:
        db_session.status = SessionStatus.COMPLETED
        db.add(db_session)
        db.commit()
        db.refresh(db_session)
        return db_session


session_repository = SessionRepository()
