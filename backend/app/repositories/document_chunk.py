from typing import List

from sqlalchemy.orm import Session

from app.models.document_chunk import DocumentChunk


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


document_chunk_repository = DocumentChunkRepository()
