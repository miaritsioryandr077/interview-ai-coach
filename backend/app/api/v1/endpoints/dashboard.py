from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db
from app.models.user import User
from app.schemas.dashboard import DashboardResponse
from app.services.dashboard_service import dashboard_service

router = APIRouter()


@router.get("", response_model=DashboardResponse)
def get_dashboard(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Vue d'ensemble agrégée : compteurs, scores, sessions et préparations.

    Une seule réponse remplace les appels séquentiels documents + contextes +
    sessions + questions + progression du dashboard historique.
    """
    return dashboard_service.get_dashboard(db, current_user)
