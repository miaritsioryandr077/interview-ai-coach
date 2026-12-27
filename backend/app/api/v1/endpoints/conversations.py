from typing import List, Optional

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db
from app.models.user import User
from app.schemas.chat import (
    ChatMessageCreate,
    ConversationCreate,
    ConversationResponse,
    MessageResponse,
)
from app.services.chat_service import chat_service

router = APIRouter()


@router.post("", response_model=ConversationResponse, status_code=status.HTTP_201_CREATED)
@router.post("/", response_model=ConversationResponse, status_code=status.HTTP_201_CREATED, include_in_schema=False)
def create_conversation(
    payload: Optional[ConversationCreate] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Crée une conversation de chat pour l'utilisateur authentifié."""
    title = payload.title if payload else None
    return chat_service.create_conversation(db, current_user, title)


@router.get("", response_model=List[ConversationResponse])
@router.get("/", response_model=List[ConversationResponse], include_in_schema=False)
def list_conversations(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Liste les conversations de l'utilisateur (plus récentes en premier)."""
    return chat_service.list_conversations(db, current_user)


@router.delete("/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_conversation(
    conversation_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Supprime une conversation et ses messages (404 si autre utilisateur)."""
    chat_service.delete_conversation(db, current_user, conversation_id)


@router.get("/{conversation_id}/messages", response_model=List[MessageResponse])
def get_conversation_messages(
    conversation_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retourne les messages d'une conversation de l'utilisateur."""
    return chat_service.get_messages(db, current_user, conversation_id)


@router.post(
    "/{conversation_id}/messages",
    response_model=MessageResponse,
    status_code=status.HTTP_201_CREATED,
)
async def send_message(
    conversation_id: int,
    payload: ChatMessageCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Envoie un message à Léo et retourne la réponse assistant (non streamée)."""
    return await chat_service.send_message(
        db, current_user, conversation_id, payload.content
    )
