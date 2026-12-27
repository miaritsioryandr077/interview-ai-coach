from typing import List

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.models.document_chunk import DocumentChunk


def _vector_literal(values: List[float]) -> str:
    return "[" + ",".join(f"{float(value):.9g}" for value in values) + "]"


class DocumentChunkRepository:
    def replace_for_document(
        self,
        db: Session,
        *,
        document_id: int,
        user_id: int,
        chunks: List[tuple[str, int, List[float]]],
    ) -> List[DocumentChunk]:
        """Remplace atomiquement tous les chunks d'un document.

        ``chunks`` contient des tuples ``(contenu, nombre_tokens, embedding)``.
        """
        try:
            db.query(DocumentChunk).filter(
                DocumentChunk.document_id == document_id
            ).delete(synchronize_session=False)

            objects = [
                DocumentChunk(
                    document_id=document_id,
                    user_id=user_id,
                    chunk_index=index,
                    content=content,
                    token_count=token_count,
                    embedding=embedding,
                )
                for index, (content, token_count, embedding) in enumerate(chunks)
            ]
            db.add_all(objects)
            db.commit()
            for obj in objects:
                db.refresh(obj)
            return objects
        except Exception:
            db.rollback()
            raise

    def delete_for_document(self, db: Session, document_id: int) -> None:
        db.query(DocumentChunk).filter(
            DocumentChunk.document_id == document_id
        ).delete(synchronize_session=False)
        db.commit()

    def search_similar_chunks(
        self,
        db: Session,
        *,
        user_id: int,
        query_embedding: List[float],
        threshold: float,
        limit: int = 5,
    ) -> List[dict]:
        """Recherche cosinus top ``limit`` dans les chunks d'un utilisateur.

        L'isolation par utilisateur est appliquée directement dans la requête
        SQL (``dc.user_id = :user_id`` et ``d.user_id = :user_id``).
        """
        if not query_embedding:
            return []
        query = text(
            """
            SELECT
                dc.id,
                dc.document_id,
                dc.chunk_index,
                dc.content,
                d.original_filename,
                CAST(d.document_type AS TEXT) AS document_type,
                1 - (dc.embedding <=> CAST(:query_embedding AS vector)) AS similarity
            FROM document_chunks dc
            JOIN documents d ON d.id = dc.document_id
            WHERE dc.user_id = :user_id
              AND d.user_id = :user_id
              AND dc.embedding IS NOT NULL
              AND (1 - (dc.embedding <=> CAST(:query_embedding AS vector))) >= :threshold
            ORDER BY dc.embedding <=> CAST(:query_embedding AS vector) ASC, dc.id ASC
            LIMIT :limit
            """
        )
        rows = db.execute(
            query,
            {
                "user_id": user_id,
                "query_embedding": _vector_literal(query_embedding),
                "threshold": float(threshold),
                "limit": int(limit),
            },
        ).mappings().all()
        return [dict(row) for row in rows]


document_chunk_repository = DocumentChunkRepository()
