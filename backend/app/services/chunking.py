"""Découpage des textes de documents en chunks pour le RAG.

Approximation : 1 token ≈ 4 caractères. La taille par défaut est de 500 tokens
(~2000 caractères) avec un chevauchement de 75 tokens (~300 caractères), dans
la plage demandée de 50 à 80 tokens. Les frontières de paragraphes et de
phrases sont privilégiées pour ne pas couper les idées.
"""

import math
import re

CHARS_PER_TOKEN = 4
DEFAULT_CHUNK_SIZE_TOKENS = 500
DEFAULT_CHUNK_OVERLAP_TOKENS = 75


def estimate_tokens(text: str) -> int:
    """Estimation simple et déterministe du nombre de tokens."""
    if not text:
        return 0
    return max(1, math.ceil(len(text) / CHARS_PER_TOKEN))


def _normalize_text(text: str) -> str:
    normalized = text.replace("\r\n", "\n").replace("\r", "\n")
    # Supprime les espaces en fin de ligne et limite les sauts de ligne multiples.
    normalized = "\n".join(line.rstrip() for line in normalized.split("\n"))
    normalized = re.sub(r"\n{3,}", "\n\n", normalized)
    return normalized.strip()


def _find_chunk_end(text: str, start: int, max_end: int) -> int:
    """Choisit une fin de chunk en respectant paragraphes puis phrases."""
    if max_end >= len(text):
        return len(text)

    # On ne coupe pas trop tôt : on cherche une frontière dans le dernier 40 %.
    search_floor = start + max(1, int((max_end - start) * 0.6))
    if search_floor >= max_end:
        search_floor = start + 1

    # 1. Frontière de paragraphe.
    paragraph_break = text.rfind("\n\n", search_floor, max_end)
    if paragraph_break != -1 and paragraph_break > start:
        return paragraph_break

    # 2. Fin de phrase ponctuée suivie d'un espace.
    for index in range(max_end - 1, search_floor - 1, -1):
        if text[index] in ".!?;" and (
            index + 1 >= len(text) or text[index + 1].isspace()
        ):
            return index + 1

    # 3. Dernier espace ou saut de ligne.
    whitespace = max(text.rfind(" ", search_floor, max_end), text.rfind("\n", search_floor, max_end))
    if whitespace > start:
        return whitespace

    # 4. Découpe stricte (texte sans espace).
    return max_end


def chunk_text(
    text: str,
    *,
    chunk_size_tokens: int = DEFAULT_CHUNK_SIZE_TOKENS,
    overlap_tokens: int = DEFAULT_CHUNK_OVERLAP_TOKENS,
) -> list[str]:
    """Découpe ``text`` en chunks ordonnés et chevauchants.

    - texte vide/blanc -> liste vide ;
    - texte court -> un seul chunk intact ;
    - les paragraphes et phrases sont respectés autant que possible ;
    - aucun caractère n'est tronqué : chaque partie du texte est couverte.
    """
    if chunk_size_tokens <= 0:
        raise ValueError("chunk_size_tokens doit être strictement positif.")
    if overlap_tokens < 0 or overlap_tokens >= chunk_size_tokens:
        raise ValueError(
            "overlap_tokens doit être compris entre 0 et chunk_size_tokens - 1."
        )

    normalized = _normalize_text(text or "")
    if not normalized:
        return []

    max_chars = chunk_size_tokens * CHARS_PER_TOKEN
    overlap_chars = overlap_tokens * CHARS_PER_TOKEN

    if len(normalized) <= max_chars:
        return [normalized]

    chunks: list[str] = []
    start = 0
    length = len(normalized)

    while start < length:
        max_end = min(start + max_chars, length)
        end = _find_chunk_end(normalized, start, max_end)
        if end <= start:
            end = max_end

        piece = normalized[start:end].strip()
        if piece:
            chunks.append(piece)

        if end >= length:
            break

        next_start = end - overlap_chars
        if next_start <= start:
            next_start = end
        start = next_start

    return chunks
