"""Service de recherche RAG : embedding de la requête + top chunks cosinus."""

from typing import List, Optional

from sqlalchemy.orm import Session

from app.core.config import settings
from app.repositories.document_chunk import document_chunk_repository
from app.services.embedding_service import embedding_service


class RAGService:
    async def retrieve_chunks(
        self,
        db: Session,
        *,
        user_id: int,
        query: str,
        limit: int = 5,
        threshold: Optional[float] = None,
    ) -> List[dict]:
        """Retourne jusqu'à ``limit`` chunks pertinents de l'utilisateur."""
        query_embedding = await embedding_service.embed_query(query)
        effective_threshold = (
            settings.RAG_SIMILARITY_THRESHOLD if threshold is None else threshold
        )
        return document_chunk_repository.search_similar_chunks(
            db,
            user_id=user_id,
            query_embedding=query_embedding,
            threshold=effective_threshold,
            limit=limit,
        )

    @staticmethod
    def build_sources(chunks: List[dict], excerpt_length: int = 240) -> List[dict]:
        """Construit la liste dédupliquée des documents réellement fournis."""
        sources: List[dict] = []
        seen_document_ids: set[int] = set()
        for chunk in chunks:
            document_id = int(chunk["document_id"])
            if document_id in seen_document_ids:
                continue
            seen_document_ids.add(document_id)
            content = " ".join((chunk.get("content") or "").split())
            excerpt = content[:excerpt_length].strip()
            if len(content) > excerpt_length:
                excerpt = excerpt.rstrip() + "…"
            doc_type = chunk.get("document_type")
            doc_type = getattr(doc_type, "value", doc_type)
            sources.append(
                {
                    "document_id": document_id,
                    "filename": chunk.get("original_filename") or "Document",
                    "document_type": str(doc_type),
                    "excerpt": excerpt,
                }
            )
        return sources


rag_service = RAGService()
