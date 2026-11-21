from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, ConfigDict
from app.models.session import SessionStatus
from app.schemas.analysis import AnalysisResponse, CriterionScores
from app.schemas.question import QuestionResponse
from app.schemas.response import ResponseResponse


class SessionSummary(BaseModel):
    """Résumé d'une session pour les listes (dashboard, historique).

    Contrairement à ``SessionResponse``, ce schéma ne contient ni les questions
    ni les réponses : il est conçu pour rester léger et paginable.
    """

    id: int
    context_id: int
    preparation_title: str
    status: SessionStatus
    started_at: datetime
    ended_at: Optional[datetime] = None
    total_questions: int = 0
    answered_count: int = 0
    overall_score: Optional[float] = None
    analyzed: bool = False


class SessionListResponse(BaseModel):
    """Réponse paginée de ``GET /api/v1/sessions``."""

    items: List[SessionSummary] = []
    total: int
    limit: int
    offset: int


class SessionComparisonAnalysis(BaseModel):
    """Partie analyse d'une session comparée (scores uniquement)."""

    overall_score: float
    criteria: CriterionScores
    generated_at: datetime


class SessionComparisonItem(BaseModel):
    """Une session dans le comparateur (analyse nullable)."""

    session_id: int
    context_id: int
    preparation_title: str
    status: SessionStatus
    started_at: datetime
    ended_at: Optional[datetime] = None
    analysis: Optional[SessionComparisonAnalysis] = None


class SessionComparisonResponse(BaseModel):
    """Réponse de ``GET /api/v1/sessions/compare?ids=1,2``."""

    items: List[SessionComparisonItem] = []


class SessionResponse(BaseModel):
    """Détail d'une session : questions ordonnées et réponses enregistrées."""

    id: int
    context_id: int
    user_id: int
    status: SessionStatus
    started_at: datetime
    ended_at: Optional[datetime] = None
    total_questions: int = 0
    questions: List[QuestionResponse] = []
    responses: List[ResponseResponse] = []
    analysis: Optional[AnalysisResponse] = None

    model_config = ConfigDict(from_attributes=True)
