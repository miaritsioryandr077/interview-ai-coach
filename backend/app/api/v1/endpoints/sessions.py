from datetime import date
from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy.orm import Session
from app.api.deps import get_current_user, get_db
from app.models.session import SessionStatus
from app.models.user import User
from app.repositories.session import session_repository
from app.schemas.analysis import AnalysisResponse
from app.schemas.response import ResponseCreate, TranscriptionResponse
from app.schemas.response import ResponseResponse as ResponseSchema
from app.schemas.session import (
    SessionComparisonResponse,
    SessionListResponse,
    SessionResponse,
)
from app.services.audio_service import audio_service
from app.services.interview_service import interview_service

router = APIRouter()


@router.get("/", response_model=List[SessionResponse])
def get_my_sessions(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Liste historique (rétrocompatible) des sessions de l'utilisateur.

    Conservée telle quelle pour le frontend existant. La version paginée et
    filtrable est ``GET /api/v1/sessions`` (sans slash final).
    """
    return interview_service.get_my_sessions(db, current_user)


@router.get("", response_model=SessionListResponse)
def list_sessions(
    limit: int = Query(20, ge=1, le=100, description="Taille de page (max 100)"),
    offset: int = Query(0, ge=0, description="Décalage de pagination"),
    session_status: Optional[SessionStatus] = Query(
        None, alias="status", description="in_progress ou completed"
    ),
    context_id: Optional[int] = Query(None, ge=1, description="Filtrer par préparation"),
    analyzed: Optional[bool] = Query(None, description="Filtrer sur l'existence d'une analyse"),
    date_from: Optional[date] = Query(None, description="Date de début minimale (incluse)"),
    date_to: Optional[date] = Query(None, description="Date de début maximale (incluse)"),
    sort: Literal["started_at", "score"] = Query("started_at"),
    order: Literal["asc", "desc"] = Query("desc"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Liste paginée, filtrée et triable des sessions.

    ``context_id`` appartenant à un autre utilisateur → 404 (isolation stricte).
    """
    return interview_service.list_sessions(
        db,
        current_user,
        limit=limit,
        offset=offset,
        session_status=session_status,
        context_id=context_id,
        analyzed=analyzed,
        date_from=date_from,
        date_to=date_to,
        sort=sort,
        order=order,
    )


@router.get("/compare", response_model=SessionComparisonResponse)
def compare_sessions(
    ids: str = Query(
        ...,
        description="2 à 4 identifiants de session séparés par des virgules, ex: 1,2",
    ),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Compare les scores de 2 à 4 sessions de l'utilisateur."""
    return interview_service.compare_sessions(db, current_user, ids)


@router.get("/{session_id}", response_model=SessionResponse)
def get_session(
    session_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retourne une session (questions ordonnées + réponses) de l'utilisateur."""
    return interview_service.get_session(db, current_user, session_id)


@router.post("/{session_id}/responses", response_model=ResponseSchema, status_code=201)
def save_response(
    session_id: int,
    payload: ResponseCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Enregistre la réponse à une question d'une session en cours."""
    return interview_service.save_response(
        db, current_user, session_id, payload.question_id, payload.text
    )


@router.post(
    "/{session_id}/responses/{question_id}/audio",
    response_model=ResponseSchema,
    status_code=201,
)
async def upload_response_audio(
    session_id: int,
    question_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Enregistre la réponse vocale (webm/wav/mp3/ogg, 10 Mo max) d'une question."""
    return audio_service.upload_audio(
        db, current_user, session_id, question_id, file
    )


@router.post(
    "/{session_id}/responses/{question_id}/transcribe",
    response_model=TranscriptionResponse,
)
async def transcribe_response_audio(
    session_id: int,
    question_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Transcrit l'audio de la réponse via Gemini et met à jour son texte."""
    return await audio_service.transcribe(db, current_user, session_id, question_id)


@router.post("/{session_id}/analyze", response_model=AnalysisResponse)
def analyze_session(
    session_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Analyse IA d'une session terminée."""
    return interview_service.analyze_session(db, current_user, session_id)


@router.get("/{session_id}/analysis", response_model=Optional[AnalysisResponse])
def get_analysis(
    session_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Renvoie l'analyse existante (ou null)."""
    db_session = session_repository.get_by_id_and_user(db, session_id, current_user.id)
    if not db_session:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Session non trouvée")
    if db_session.analysis is None:
        return None
    return AnalysisResponse.model_validate(db_session.analysis)
@router.post("/{session_id}/complete", response_model=SessionResponse)
def complete_session(
    session_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Termine une session d'entretien en cours."""
    return interview_service.complete_session(db, current_user, session_id)
