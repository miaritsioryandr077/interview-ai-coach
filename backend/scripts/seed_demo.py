#!/usr/bin/env python
"""Jeu de données de démonstration pour InterviewAI Coach.

Ce script est **optionnel** et strictement additif :

* il crée un utilisateur de démo (``demo@example.com`` par défaut) ;
* il crée 3 préparations (documents CV + offre, questions) ;
* il crée 25 sessions terminées avec de fausses analyses valides.

Garanties :

* exécution refusée sans le drapeau explicite ``--allow`` ;
* le mot de passe est lu dans la variable d'environnement ``DEMO_PASSWORD``
  et n'est jamais affiché ni journalisé ;
* aucune donnée existante n'est modifiée ou supprimée. Si le compte de démo
  existe déjà sans marqueur de seed, le script s'arrête ;
* le script est idempotent : un second lancement ne duplique rien.

Usage ::

    DEMO_PASSWORD='mot-de-passe-local' \\
        ./venv/bin/python scripts/seed_demo.py --allow

Variables d'environnement :

* ``DATABASE_URL`` : base cible (lue par la configuration de l'application) ;
* ``DEMO_PASSWORD`` : mot de passe du compte de démonstration (obligatoire).
"""

from __future__ import annotations

import argparse
import os
import random
import sys
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Dict, List, Sequence

# Permet d'exécuter le script depuis ``backend/`` ou depuis la racine du dépôt.
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.database import SessionLocal  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.models import (  # noqa: E402
    Context,
    Document,
    Question,
    Response,
    Session as InterviewSession,
    SessionStatus,
    User,
)
from app.models.document import DocumentType  # noqa: E402

DEMO_EMAIL = "demo@example.com"
SEED_MARKER = "[seed-demo-v1]"
TOTAL_SESSIONS = 25
SESSIONS_PER_PREPARATION = (9, 8, 8)

CRITERIA = ("pertinence", "structure", "clarte", "vocabulaire")

PREPARATIONS: Sequence[Dict[str, object]] = (
    {
        "key": "data-analyst",
        "cv_filename": "CV_Data_Analyst.pdf",
        "job_filename": "Offre_Data_Analyst_Finance.pdf",
        "cv_text": "CV de démonstration : Data Analyst, 4 ans d'expérience, SQL, Python, Power BI.",
        "job_text": "Offre de démonstration : Data Analyst en finance, reporting et modélisation.",
        "questions": (
            ("Présentez-vous en quelques phrases et expliquez votre intérêt pour ce poste.", "motivation", "easy"),
            ("Décrivez une analyse de données qui a eu un impact concret sur une décision.", "competences", "medium"),
            ("Comment traiteriez-vous un jeu de données contenant beaucoup de valeurs manquantes ?", "technique", "medium"),
            ("Racontez une situation où vous avez dû convaincre un interlocuteur métier avec vos chiffres.", "situation", "hard"),
        ),
    },
    {
        "key": "product-manager",
        "cv_filename": "CV_Product_Manager.pdf",
        "job_filename": "Offre_Product_Manager_SaaS.pdf",
        "cv_text": "CV de démonstration : Product Manager SaaS, discovery, roadmap et analytics.",
        "job_text": "Offre de démonstration : Product Manager pour une plateforme SaaS B2B.",
        "questions": (
            ("Pourquoi le product management et pourquoi notre produit en particulier ?", "motivation", "easy"),
            ("Comment priorisez-vous un backlog lorsque tout semble urgent ?", "competences", "medium"),
            ("Quelle métrique suivriez-vous pour mesurer l'adoption d'une nouvelle fonctionnalité ?", "technique", "medium"),
            ("Décrivez un désaccord avec une équipe technique et la manière dont vous l'avez résolu.", "situation", "hard"),
        ),
    },
    {
        "key": "fullstack",
        "cv_filename": "CV_Developpeur_Fullstack.pdf",
        "job_filename": "Offre_Developpeur_Fullstack_Startup.pdf",
        "cv_text": "CV de démonstration : développeur fullstack, React, FastAPI, PostgreSQL.",
        "job_text": "Offre de démonstration : développeur fullstack dans une startup en croissance.",
        "questions": (
            ("Qu'est-ce qui vous attire dans une startup à ce stade de votre carrière ?", "motivation", "easy"),
            ("Expliquez comment vous concevez une API REST maintenable.", "competences", "medium"),
            ("Comment diagnostiqueriez-vous une requête lente en production ?", "technique", "hard"),
            ("Racontez un incident technique que vous avez géré de bout en bout.", "situation", "hard"),
        ),
    },
)

STRENGTHS = (
    "Réponses structurées et faciles à suivre",
    "Bon usage d'exemples concrets",
    "Vocabulaire professionnel adapté",
    "Écoute active de la question posée",
)
WEAKNESSES = (
    "Manque parfois de chiffres pour appuyer le propos",
    "Conclusion parfois trop brève",
    "Quelques hésitations dans la formulation",
    "Exemples à recentrer davantage sur le poste",
)
ADVICE = (
    "Préparez deux ou trois exemples chiffrés à réutiliser.",
    "Terminez chaque réponse par une phrase de synthèse.",
    "Entraînez-vous à parler 90 secondes sans interruption.",
    "Reliez systématiquement votre expérience aux besoins de l'offre.",
)

RESPONSE_TEXTS = (
    "J'ai commencé par clarifier le besoin avec l'équipe métier, puis j'ai construit "
    "une première version de l'analyse et présenté les résultats clés.",
    "Dans mon expérience précédente, j'ai priorisé les actions selon l'impact attendu "
    "et l'effort estimé, en partageant la décision avec les parties prenantes.",
    "Je vérifie d'abord la qualité des données, j'identifie les cas limites, puis je "
    "mets en place des tests et un suivi des indicateurs.",
    "J'ai organisé un point régulier avec les équipes pour aligner les attentes et "
    "lever les blocages avant qu'ils n'impactent le planning.",
)


def _parse_args(argv: Sequence[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Crée un jeu de données de démonstration (additif et idempotent).",
    )
    parser.add_argument(
        "--allow",
        action="store_true",
        help="Confirme explicitement l'écriture en base (obligatoire).",
    )
    parser.add_argument(
        "--email",
        default=DEMO_EMAIL,
        help=f"Adresse du compte de démo (défaut : {DEMO_EMAIL}).",
    )
    return parser.parse_args(argv)


def _password_from_env() -> str:
    password = os.environ.get("DEMO_PASSWORD", "")
    if not password.strip():
        raise SystemExit(
            "ERREUR : la variable d'environnement DEMO_PASSWORD est requise "
            "(le mot de passe ne sera jamais affiché)."
        )
    return password


def _clamp(value: float) -> float:
    return round(max(0.0, min(10.0, value)), 2)


def _build_analysis(
    *,
    score: float,
    question_ids: Sequence[int],
    question_texts: Sequence[str],
    generated_at: datetime,
    rng: random.Random,
) -> dict:
    """Construit une analyse JSON conforme au format attendu par l'application."""
    criteria = {
        criterion: _clamp(score + rng.uniform(-1.2, 1.2)) for criterion in CRITERIA
    }
    analysis_responses = []
    for index, (question_id, question_text) in enumerate(
        zip(question_ids, question_texts)
    ):
        answered = index < 3  # la 4e question reste non répondue de temps en temps
        response_score = _clamp(score + rng.uniform(-1.5, 1.0)) if answered else None
        analysis_responses.append(
            {
                "question_id": question_id,
                "question": question_text,
                "answered": answered,
                "score": response_score,
                "feedback": (
                    "Réponse claire et reliée à la question."
                    if answered
                    else None
                ),
                "improved_answer": (
                    "J'aurais pu ouvrir par le contexte, puis donner un résultat chiffré."
                    if answered
                    else None
                ),
            }
        )

    # Le score global est cohérent avec les critères calculés.
    overall_score = _clamp(sum(criteria.values()) / len(criteria))
    return {
        "version": 1,
        "overall_score": overall_score,
        "criteria": criteria,
        "strengths": list(STRENGTHS[: 2 + rng.randint(0, 2)]),
        "weaknesses": list(WEAKNESSES[: 2 + rng.randint(0, 2)]),
        "advice": list(ADVICE[: 2 + rng.randint(0, 1)]),
        "responses": analysis_responses,
        "model": "seed-demo",
        "generated_at": generated_at.isoformat(),
    }


def _stored_filename(email: str, role: str) -> str:
    """Nom de fichier déterministe et unique (aucun fichier n'est écrit)."""
    token = uuid.uuid5(uuid.NAMESPACE_URL, f"seed-demo:{email}:{role}").hex[:12]
    return f"seed_demo_{role}_{token}.pdf"


def _find_existing_seed(db, user_id: int) -> List[Context]:
    return (
        db.query(Context)
        .filter(Context.user_id == user_id, Context.notes.like(f"{SEED_MARKER}%"))
        .all()
    )


def _seed(db, email: str, password: str) -> None:
    user = db.query(User).filter(User.email == email).one_or_none()

    if user is not None:
        existing_contexts = _find_existing_seed(db, user.id)
        if existing_contexts:
            context_ids = [context.id for context in existing_contexts]
            session_count = (
                db.query(InterviewSession)
                .filter(
                    InterviewSession.user_id == user.id,
                    InterviewSession.context_id.in_(context_ids),
                )
                .count()
            )
            if session_count == TOTAL_SESSIONS:
                print(
                    f"Déjà initialisé : {len(existing_contexts)} préparations et "
                    f"{session_count} sessions de démo existent pour {email}."
                )
                return
            raise SystemExit(
                "ERREUR : des données de démo partielles ont été détectées "
                f"({len(existing_contexts)} préparations, {session_count} sessions). "
                "Aucune donnée n'a été modifiée. Inspectez la base manuellement."
            )

        raise SystemExit(
            f"ERREUR : le compte {email} existe déjà et ne provient pas de ce script. "
            "Aucune donnée n'a été modifiée. Utilisez une autre adresse avec "
            "l'option --email."
        )

    # À partir d'ici, seules des insertions sont effectuées.
    user = User(
        email=email,
        hashed_password=hash_password(password),
        full_name="Compte de démonstration",
        first_name="Démo",
        last_name="InterviewAI",
        is_active=True,
        is_superuser=False,
    )
    db.add(user)
    db.flush()

    rng = random.Random(20260101)
    now = datetime.now(timezone.utc)
    contexts: List[Context] = []
    questions_by_context: Dict[int, List[Question]] = {}

    for prep_index, prep in enumerate(PREPARATIONS):
        cv = Document(
            user_id=user.id,
            document_type=DocumentType.CV,
            original_filename=str(prep["cv_filename"]),
            stored_filename=_stored_filename(email, f"cv_{prep['key']}"),
            file_path=f"uploads/seed_demo/{prep['cv_filename']}",
            file_size=2048 + prep_index * 128,
            mime_type="application/pdf",
            extracted_text=str(prep["cv_text"]),
        )
        job = Document(
            user_id=user.id,
            document_type=DocumentType.JOB_OFFER,
            original_filename=str(prep["job_filename"]),
            stored_filename=_stored_filename(email, f"job_{prep['key']}"),
            file_path=f"uploads/seed_demo/{prep['job_filename']}",
            file_size=3072 + prep_index * 128,
            mime_type="application/pdf",
            extracted_text=str(prep["job_text"]),
        )
        db.add_all([cv, job])
        db.flush()

        context = Context(
            user_id=user.id,
            cv_id=cv.id,
            job_id=job.id,
            notes=f"{SEED_MARKER} preparation={prep['key']}",
        )
        db.add(context)
        db.flush()
        contexts.append(context)

        questions: List[Question] = []
        for order_index, (text, category, difficulty) in enumerate(prep["questions"]):
            question = Question(
                context_id=context.id,
                text=text,
                category=category,
                difficulty=difficulty,
                order_index=order_index,
                expected_duration_seconds=120,
            )
            db.add(question)
            questions.append(question)
        db.flush()
        questions_by_context[context.id] = questions

    session_index = 0
    for prep_index, context in enumerate(contexts):
        questions = questions_by_context[context.id]
        session_total = SESSIONS_PER_PREPARATION[prep_index]
        for rank in range(session_total):
            # Répartition sur les 90 derniers jours, du plus ancien au plus récent.
            age_days = 90 - int(90 * session_index / TOTAL_SESSIONS)
            started_at = now - timedelta(
                days=age_days,
                hours=rng.randint(0, 8),
                minutes=rng.randint(0, 59),
            )
            ended_at = started_at + timedelta(minutes=rng.randint(18, 42))

            # Progression douce : les sessions récentes obtiennent de meilleurs scores.
            progress = session_index / max(1, TOTAL_SESSIONS - 1)
            score = _clamp(4.8 + 3.8 * progress + rng.uniform(-0.8, 0.8))

            interview_session = InterviewSession(
                context_id=context.id,
                user_id=user.id,
                status=SessionStatus.COMPLETED,
                started_at=started_at,
                ended_at=ended_at,
            )
            db.add(interview_session)
            db.flush()

            question_ids = [question.id for question in questions]
            question_texts = [question.text for question in questions]
            interview_session.analysis = _build_analysis(
                score=score,
                question_ids=question_ids,
                question_texts=question_texts,
                generated_at=ended_at,
                rng=rng,
            )

            # Quelques réponses textuelles pour alimenter les compteurs.
            answered = rng.randint(2, len(questions))
            for question, text in zip(questions[:answered], RESPONSE_TEXTS):
                db.add(
                    Response(
                        session_id=interview_session.id,
                        question_id=question.id,
                        text=text,
                        created_at=started_at
                        + timedelta(minutes=5 * question.order_index + 2),
                    )
                )

            session_index += 1

    db.commit()

    print(
        f"Jeu de démonstration créé pour {email} : "
        f"{len(contexts)} préparations, "
        f"{sum(len(questions) for questions in questions_by_context.values())} questions, "
        f"{TOTAL_SESSIONS} sessions analysées."
    )


def main(argv: Sequence[str] | None = None) -> int:
    args = _parse_args(argv)
    if not args.allow:
        print(
            "Refus : ajoutez --allow pour confirmer l'écriture du jeu de données "
            "de démonstration.",
            file=sys.stderr,
        )
        return 2

    password = _password_from_env()
    db = SessionLocal()
    try:
        _seed(db, args.email, password)
    except SystemExit:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
