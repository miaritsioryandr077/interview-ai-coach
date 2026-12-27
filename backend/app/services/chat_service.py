"""Service métier du coach conversationnel Léo."""

import logging
from typing import List

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.conversation import Conversation, Message
from app.models.user import User
from app.repositories.conversation import conversation_repository
from app.services.llm_service import llm_service
from app.services.prompts.leo_chat import (
    LEO_SYSTEM_PROMPT,
    build_leo_user_prompt,
)
from app.services.rag_service import rag_service
from app.services.rate_limiter import message_rate_limiter

logger = logging.getLogger(__name__)

GENERIC_CHAT_ERROR = (
    "Le coach Léo est momentanément indisponible. Veuillez réessayer dans un instant."
)
HISTORY_MAX_MESSAGES = 10
DEFAULT_CONVERSATION_TITLE = "Nouvelle conversation"


class ChatService:
    def create_conversation(
        self, db: Session, user: User, title: str | None = None
    ) -> Conversation:
        return conversation_repository.create(db, user.id, title)

    def list_conversations(self, db: Session, user: User) -> List[Conversation]:
        return conversation_repository.list_by_user(db, user.id)

    def get_conversation_or_404(
        self, db: Session, user: User, conversation_id: int
    ) -> Conversation:
        conversation = conversation_repository.get_by_id_and_user(
            db, conversation_id, user.id
        )
        if conversation is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Conversation non trouvée",
            )
        return conversation

    def delete_conversation(self, db: Session, user: User, conversation_id: int) -> None:
        conversation = self.get_conversation_or_404(db, user, conversation_id)
        conversation_repository.delete(db, conversation)

    def get_messages(
        self, db: Session, user: User, conversation_id: int
    ) -> List[Message]:
        conversation = self.get_conversation_or_404(db, user, conversation_id)
        return conversation_repository.get_messages(db, conversation.id)

    @staticmethod
    def _history_for_prompt(db: Session, conversation_id: int) -> list[dict]:
        # 9 messages précédents + le message courant = 10 messages max.
        previous_count = HISTORY_MAX_MESSAGES - 1
        rows = conversation_repository.get_recent_messages(
            db, conversation_id, limit=previous_count
        )
        history = [
            {"role": row.role, "content": row.content}
            for row in rows
            if row.role in ("user", "assistant")
        ]
        # Un historique envoyé à Gemini doit commencer par un message user.
        while history and history[0]["role"] != "user":
            history.pop(0)
        return history

    @staticmethod
    def _derive_title(content: str) -> str:
        compact = " ".join(content.split()).strip()
        if len(compact) <= 60:
            return compact or DEFAULT_CONVERSATION_TITLE
        return compact[:57].rstrip() + "…"

    async def send_message(
        self,
        db: Session,
        user: User,
        conversation_id: int,
        content: str,
    ) -> Message:
        conversation = self.get_conversation_or_404(db, user, conversation_id)
        message_rate_limiter.check_and_record(user.id)

        try:
            chunks = await rag_service.retrieve_chunks(
                db, user_id=user.id, query=content, limit=5
            )
        except Exception:  # noqa: BLE001 - erreur fournisseur/embedding -> 502 générique
            logger.exception("Échec de la recherche RAG pour l'utilisateur %s", user.id)
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=GENERIC_CHAT_ERROR,
            )

        sources = rag_service.build_sources(chunks)
        history = self._history_for_prompt(db, conversation.id)
        user_prompt = build_leo_user_prompt(content, chunks)
        messages = history + [{"role": "user", "content": user_prompt}]

        try:
            reply = await llm_service.generate_chat_response(
                LEO_SYSTEM_PROMPT, messages
            )
        except Exception:  # noqa: BLE001 - jamais de détail technique au client
            logger.exception("Échec de la réponse LLM pour la conversation %s", conversation.id)
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=GENERIC_CHAT_ERROR,
            )

        if not reply or not reply.strip():
            logger.error("Réponse vide du LLM pour la conversation %s", conversation.id)
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=GENERIC_CHAT_ERROR,
            )

        try:
            conversation_repository.add_message(
                db,
                conversation=conversation,
                role="user",
                content=content,
                sources=None,
            )
            assistant_message = conversation_repository.add_message(
                db,
                conversation=conversation,
                role="assistant",
                content=reply.strip(),
                sources=sources,
            )
            new_title = None
            if (conversation.title or DEFAULT_CONVERSATION_TITLE) == DEFAULT_CONVERSATION_TITLE:
                new_title = self._derive_title(content)
            conversation_repository.touch(db, conversation, title=new_title)
            conversation_repository.commit(db)
            db.refresh(assistant_message)
            return assistant_message
        except Exception:
            db.rollback()
            logger.exception("Échec d'enregistrement des messages de la conversation %s", conversation.id)
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=GENERIC_CHAT_ERROR,
            )


chat_service = ChatService()
