"""Génération d'embeddings via l'API Gemini (clé Gemini explicite).

Le modèle et la dimension sont configurables via ``EMBEDDING_MODEL`` et
``EMBEDDING_DIM``. La documentation officielle Gemini (décembre 2026) indique
notamment ``gemini-embedding-001`` (texte, dimension flexible 128 à 3072,
recommandée 768/1536/3072, limite d'entrée 2048 tokens) et
``gemini-embedding-2`` (multimodal, dimension flexible 128 à 3072). Nous
utilisons par défaut ``gemini-embedding-001`` en 1536 dimensions, avec
normalisation L2 systématique des vecteurs pour la similarité cosinus.
"""

import asyncio
import logging
import math
from typing import Optional

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)


class EmbeddingError(RuntimeError):
    """Erreur de génération d'embedding (clé absente, réseau, réponse invalide)."""


class EmbeddingService:
    def __init__(self, client_factory=None) -> None:
        self._client_factory = client_factory or (
            lambda: httpx.AsyncClient(timeout=60.0)
        )

    @property
    def model(self) -> str:
        return settings.EMBEDDING_MODEL.removeprefix("models/")

    @property
    def dimension(self) -> int:
        return settings.EMBEDDING_DIM

    def _api_key(self) -> str:
        # Exigence explicite : toujours utiliser la clé Gemini dédiée, même si
        # GROQ_API_KEY ou OPENAI_API_KEY sont aussi configurées.
        api_key = (settings.GEMINI_API_KEY or "").strip()
        if not api_key:
            raise EmbeddingError("Clé API Gemini non configurée pour les embeddings.")
        return api_key

    def _format_text(self, text: str, task_type: str) -> str:
        # gemini-embedding-2 n'accepte pas task_type : il faut un préfixe.
        if self.model.startswith("gemini-embedding-2"):
            if task_type == "RETRIEVAL_QUERY":
                return f"task: search result | query: {text}"
            return f"title: none | text: {text}"
        return text

    def _build_payload(self, text: str, task_type: str) -> dict:
        payload: dict = {
            "model": f"models/{self.model}",
            "content": {"parts": [{"text": self._format_text(text, task_type)}]},
            "outputDimensionality": self.dimension,
        }
        if not self.model.startswith("gemini-embedding-2"):
            payload["taskType"] = task_type
        return payload

    @staticmethod
    def _normalize(values: list[float]) -> list[float]:
        norm = math.sqrt(sum(float(value) ** 2 for value in values))
        if norm == 0:
            raise EmbeddingError("Embedding nul renvoyé par le fournisseur.")
        return [float(value) / norm for value in values]

    async def _embed_one(self, text: str, task_type: str) -> list[float]:
        api_key = self._api_key()
        model = self.model
        expected_dim = self.dimension
        url = (
            "https://generativelanguage.googleapis.com/v1beta/models/"
            f"{model}:embedContent"
        )
        payload = self._build_payload(text, task_type)

        last_error: Optional[Exception] = None
        for attempt in range(2):
            try:
                async with self._client_factory() as client:
                    response = await client.post(
                        url,
                        headers={
                            "Content-Type": "application/json",
                            "x-goog-api-key": api_key,
                        },
                        json=payload,
                        timeout=60.0,
                    )
                    response.raise_for_status()
                    data = response.json()
                embedding = data.get("embedding") or {}
                values = embedding.get("values")
                if not isinstance(values, list) or len(values) != expected_dim:
                    received = len(values) if isinstance(values, list) else "absent"
                    raise EmbeddingError(
                        f"Dimension d'embedding invalide : {received} au lieu de {expected_dim}."
                    )
                return self._normalize(values)
            except EmbeddingError:
                raise
            except httpx.HTTPStatusError as exc:
                status_code = exc.response.status_code
                last_error = exc
                logger.warning(
                    "Embedding Gemini %s échoué (HTTP %s).",
                    model,
                    status_code,
                )
                if attempt == 0 and status_code in (429, 500, 502, 503, 504):
                    await asyncio.sleep(1.0)
                    continue
                raise EmbeddingError(
                    f"Le fournisseur d'embeddings a répondu avec le statut {status_code}."
                ) from exc
            except Exception as exc:  # noqa: BLE001 - normalisé en EmbeddingError
                last_error = exc
                logger.warning("Embedding Gemini indisponible : %r", exc)
                if attempt == 0 and isinstance(
                    exc, (httpx.TimeoutException, httpx.TransportError)
                ):
                    await asyncio.sleep(1.0)
                    continue
                raise EmbeddingError("Service d'embeddings momentanément indisponible.") from exc

        raise EmbeddingError("Service d'embeddings momentanément indisponible.") from last_error

    async def embed_documents(self, texts: list[str]) -> list[list[float]]:
        """Embeddings pour des chunks de documents (tâche RETRIEVAL_DOCUMENT)."""
        if not texts:
            return []
        self._api_key()
        vectors: list[list[float]] = []
        for text in texts:
            vectors.append(await self._embed_one(text, "RETRIEVAL_DOCUMENT"))
        return vectors

    async def embed_query(self, text: str) -> list[float]:
        """Embedding d'une requête utilisateur (tâche RETRIEVAL_QUERY)."""
        self._api_key()
        return await self._embed_one(text, "RETRIEVAL_QUERY")


embedding_service = EmbeddingService()
