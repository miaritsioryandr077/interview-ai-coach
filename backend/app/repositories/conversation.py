from datetime import datetime, timezone
from typing import List, Optional

from sqlalchemy.orm import Session

from app.models.conversation import Conversation, Message


class ConversationRepository:
    def create(self, db: Session, user_id: int, title: Optional[str] = None) -> Conversation:
        conversation = Conversation(
            user_id=user_id,
            title=(title or "").strip() or "Nouvelle conversation",
        )
        db.add(conversation)
        db.commit()
        db.refresh(conversation)
        return conversation

    def get_by_id_and_user(
        self, db: Session, conversation_id: int, user_id: int
    ) -> Optional[Conversation]:
        return (
            db.query(Conversation)
            .filter(
                Conversation.id == conversation_id,
                Conversation.user_id == user_id,
            )
            .first()
        )

    def list_by_user(self, db: Session, user_id: int) -> List[Conversation]:
        return (
            db.query(Conversation)
            .filter(Conversation.user_id == user_id)
            .order_by(Conversation.updated_at.desc(), Conversation.id.desc())
            .all()
        )

    def delete(self, db: Session, conversation: Conversation) -> None:
        db.delete(conversation)
        db.commit()

    def get_messages(self, db: Session, conversation_id: int) -> List[Message]:
        return (
            db.query(Message)
            .filter(Message.conversation_id == conversation_id)
            .order_by(Message.id.asc())
            .all()
        )

    def get_recent_messages(
        self, db: Session, conversation_id: int, limit: int
    ) -> List[Message]:
        """Retourne au maximum ``limit`` derniers messages, en ordre chronologique."""
        if limit <= 0:
            return []
        rows = (
            db.query(Message)
            .filter(Message.conversation_id == conversation_id)
            .order_by(Message.id.desc())
            .limit(limit)
            .all()
        )
        rows.reverse()
        return rows

    def add_message(
        self,
        db: Session,
        *,
        conversation: Conversation,
        role: str,
        content: str,
        sources: Optional[list[dict]] = None,
    ) -> Message:
        message = Message(
            conversation_id=conversation.id,
            role=role,
            content=content,
            sources=sources,
        )
        db.add(message)
        return message

    def touch(self, db: Session, conversation: Conversation, title: Optional[str] = None) -> None:
        conversation.updated_at = datetime.now(timezone.utc)
        if title:
            conversation.title = title
        db.add(conversation)

    def commit(self, db: Session) -> None:
        db.commit()


conversation_repository = ConversationRepository()
