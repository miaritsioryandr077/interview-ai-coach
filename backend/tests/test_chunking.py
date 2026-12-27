import pytest

from app.services.chunking import (
    DEFAULT_CHUNK_OVERLAP_TOKENS,
    DEFAULT_CHUNK_SIZE_TOKENS,
    CHARS_PER_TOKEN,
    chunk_text,
    estimate_tokens,
)


def test_chunk_empty_text_returns_empty_list():
    assert chunk_text("") == []
    assert chunk_text("   \n\n \t ") == []


def test_chunk_short_text_is_unchanged():
    text = "Compétence clé : Python et SQL.\n\nExpérience chez Acme."
    chunks = chunk_text(text)
    assert chunks == [text]
    assert estimate_tokens(text) <= DEFAULT_CHUNK_SIZE_TOKENS


def test_chunk_long_text_is_split_without_truncation():
    paragraph = (
        "Je développe des API robustes avec Python et FastAPI depuis cinq ans. "
        "J'aime concevoir des architectures claires et tester mon code."
    )
    text = "\n\n".join([paragraph] * 40)
    max_chars = DEFAULT_CHUNK_SIZE_TOKENS * CHARS_PER_TOKEN

    chunks = chunk_text(text)
    assert len(chunks) > 1
    assert all(chunk.strip() for chunk in chunks)
    assert all(len(chunk) <= max_chars for chunk in chunks)
    # La fin du document n'a pas été tronquée.
    assert chunks[-1].rstrip().endswith("tester mon code.")
    # La première phrase et la dernière sont bien présentes.
    assert chunks[0].startswith("Je développe")
    # Couverture complète : tous les paragraphes sont représentés.
    assert sum(chunk.count("Je développe des API robustes") for chunk in chunks) >= 40


def test_chunk_overlap_between_consecutive_chunks():
    overlap_chars = DEFAULT_CHUNK_OVERLAP_TOKENS * CHARS_PER_TOKEN
    text = " ".join(f"mot{i:04d}" for i in range(1200))
    assert 50 <= DEFAULT_CHUNK_OVERLAP_TOKENS <= 80

    chunks = chunk_text(text)
    assert len(chunks) >= 2
    for previous, current in zip(chunks, chunks[1:]):
        # Le début du chunk suivant reprend la fin du précédent (aux espaces près).
        tail = previous[-overlap_chars:].strip()
        head = current[: overlap_chars + 20]
        assert tail[: min(80, len(tail))] in previous
        # Un segment significatif du chevauchement se retrouve dans le chunk suivant.
        probe = tail[-60:].strip()
        assert probe and probe in head


def test_chunk_prefers_paragraph_boundaries():
    first = ("Paragraphe un. " + "Donnée de test. " * 45).strip()
    second = ("Paragraphe deux. " + "Autre information. " * 45).strip()
    text = first + "\n\n" + second

    chunks = chunk_text(text, chunk_size_tokens=300, overlap_tokens=60)
    assert len(chunks) >= 2
    # Au moins un chunk se termine à la frontière du paragraphe, sans couper
    # le mot "deux" au milieu.
    assert any(chunk.endswith("Donnée de test.") for chunk in chunks)
    assert all("Paragraphe deux." in chunk for chunk in chunks if "Paragraphe deux" in chunk)


def test_chunk_validation():
    with pytest.raises(ValueError):
        chunk_text("texte", chunk_size_tokens=0)
    with pytest.raises(ValueError):
        chunk_text("texte", chunk_size_tokens=100, overlap_tokens=100)
