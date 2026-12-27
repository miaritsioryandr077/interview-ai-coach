"""Indexation des documents (chunking + embeddings) et tâche de fond."""

import logging

from sqlalchemy.orm import Session

from app.models.document import Document
from app.repositories.document_chunk import document_chunk_repository
from app.services.chunking import chunk_text, estimate_tokens
from app.services.embedding_service import EmbeddingError, embedding_service

logger = logging.getLogger(__name__)


class DocumentIndexingService:
    async def index_document(self, db: Session, document: Document) -> int:
        """Chunk et indexe un document (remplace les chunks existants).

        Les embeddings sont calculés AVANT de supprimer les anciens chunks :
        en cas d'échec, les chunks précédents restent intacts.
        """
        chunks = chunk_text(document.extracted_text or "")
        if not chunks:
            document_chunk_repository.replace_for_document(
                db,
                document_id=document.id,
                user_id=document.user_id,
                chunks=[],
            )
            return 0

        embeddings = await embedding_service.embed_documents(chunks)
        if len(embeddings) != len(chunks):
            raise EmbeddingError(
                "Nombre d'embeddings incohérent avec le nombre de chunks."
            )

        expected_dim = embedding_service.dimension
        for vector in embeddings:
            if len(vector) != expected_dim:
                raise EmbeddingError(
                    f"Dimension d'embedding invalide : {len(vector)} au lieu de {expected_dim}."
                )

        payload = [
            (chunk, estimate_tokens(chunk), vector)
            for chunk, vector in zip(chunks, embeddings)
        ]
        stored = document_chunk_repository.replace_for_document(
            db,
            document_id=document.id,
            user_id=document.user_id,
            chunks=payload,
        )
        return len(stored)

    async def index_document_in_background(self, document_id: int) -> None:
        """Indexe un document dans une session dédiée, sans jamais propager.

        Appelée après la réponse d'upload (FastAPI BackgroundTasks) : les
        erreurs (embedding, réseau, clé absente...) sont journalisées mais ne
        font jamais échouer l'upload.
        """
        # Import tardif pour faciliter les tests et éviter les cycles.
        from app.core import database

        db = database.SessionLocal()
        try:
            document = db.query(Document).filter(Document.id == document_id).first()
            if document is None:
                logger.info("Indexation ignorée : document %s introuvable.", document_id)
                return
            count = await self.index_document(db, document)
            logger.info(
                "Document %s indexé : %s chunk(s).", document_id, count
            )
        except Exception:  # noqa: BLE001 - l'échec ne doit jamais bloquer l'upload
            db.rollback()
            logger.exception("Échec de l'indexation du document %s.", document_id)
        finally:
            db.close()


document_indexing_service = DocumentIndexingService()


async def index_document_background(document_id: int) -> None:
    await document_indexing_service.index_document_in_background(document_id)
