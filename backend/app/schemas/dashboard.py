"""Schémas Pydantic du tableau de bord agrégé.

Le endpoint ``GET /api/v1/dashboard`` renvoie en une seule réponse tout ce dont
le frontend a besoin pour afficher la vue d'ensemble. Aucune nouvelle table
n'est nécessaire : tout est calculé à partir des documents, préparations,
questions, sessions et réponses existants.
"""
from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel

from app.schemas.session import SessionSummary


class DashboardCounts(BaseModel):
    """Compteurs globaux de l'utilisateur connecté."""

    cv_documents: int = 0
    job_offer_documents: int = 0
    preparations: int = 0
    sessions_total: int = 0
    sessions_completed: int = 0
    sessions_in_progress: int = 0
    sessions_analyzed: int = 0


class DashboardPreparation(BaseModel):
    """Résumé d'une préparation (CV + offre) avec ses agrégats."""

    id: int
    title: str
    cv_filename: Optional[str] = None
    job_filename: Optional[str] = None
    questions_count: int = 0
    sessions_count: int = 0
    last_score: Optional[float] = None
    last_session_at: Optional[datetime] = None


class WeakestCriterion(BaseModel):
    """Critère dont la moyenne est la plus basse sur les sessions analysées."""

    criterion: str
    average_score: float


class DashboardResponse(BaseModel):
    counts: DashboardCounts
    average_score: Optional[float] = None
    recent_sessions: List[SessionSummary] = []
    preparations: List[DashboardPreparation] = []
    in_progress_sessions: List[SessionSummary] = []
    weakest_criteria: List[WeakestCriterion] = []
