#!/usr/bin/env python
"""Réindexe les documents existants (chunks + embeddings) de façon idempotente.

Usage (depuis le conteneur backend ou avec la venv et DATABASE_URL configuré) :

    python scripts/reindex_documents.py
    python scripts/reindex_documents.py --user-id 1
    python scripts/reindex_documents.py --document-id 42

Chaque exécution remplace les chunks du document sans créer de doublons.
En cas d'échec d'embedding, les anciens chunks du document restent intacts.
"""

import argparse
import asyncio
import logging
import sys
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from sqlalchemy.orm import Session  # noqa: E402

from app.core.database import SessionLocal  # noqa: E402
from app.models.document import Document  # noqa: E402
from app.services.document_indexing import document_indexing_service  # noqa: E402

logger = logging.getLogger("reindex_documents")


async def reindex_documents(
    db: Session,
    *,
    user_id: int | None = None,
    document_id: int | None = None,
) -> dict:
    """Réindexe les documents sélectionnés et renvoie un résumé."""
    query = db.query(Document)
    if user_id is not None:
        query = query.filter(Document.user_id == user_id)
    if document_id is not None:
        query = query.filter(Document.id == document_id)

    documents = query.order_by(Document.id).all()
    summary = {
        "documents": len(documents),
        "documents_indexed": 0,
        "documents_failed": 0,
        "chunks_indexed": 0,
    }

    for document in documents:
        try:
            count = await document_indexing_service.index_document(db, document)
            summary["documents_indexed"] += 1
            summary["chunks_indexed"] += count
            logger.info(
                "Document %s réindexé (%s chunk(s)).", document.id, count
            )
        except Exception:  # noqa: BLE001 - on continue pour les autres documents
            db.rollback()
            summary["documents_failed"] += 1
            logger.exception("Échec de réindexation du document %s.", document.id)

    return summary


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Réindexe les chunks et embeddings des documents."
    )
    parser.add_argument("--user-id", type=int, default=None, help="Filtrer par utilisateur")
    parser.add_argument(
        "--document-id", type=int, default=None, help="Réindexer un seul document"
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )
    args = build_parser().parse_args(argv)
    db = SessionLocal()
    try:
        summary = asyncio.run(
            reindex_documents(
                db, user_id=args.user_id, document_id=args.document_id
            )
        )
    finally:
        db.close()

    print(
        "Réindexation terminée : "
        f"{summary['documents_indexed']}/{summary['documents']} document(s), "
        f"{summary['chunks_indexed']} chunk(s), "
        f"{summary['documents_failed']} échec(s)."
    )
    return 1 if summary["documents_failed"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
