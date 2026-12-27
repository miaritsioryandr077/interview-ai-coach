import logging
import re
from pypdf import PdfReader

logger = logging.getLogger(__name__)


def _clean_extracted_text(raw_text: str) -> str:
    """Nettoie sans tronquer et conserve les séparations de paragraphes."""
    text = raw_text.replace("\r\n", "\n").replace("\r", "\n")
    paragraphs = []
    for block in re.split(r"\n\s*\n+", text):
        lines = [re.sub(r"[ \t]+", " ", line).strip() for line in block.split("\n")]
        paragraph = " ".join(line for line in lines if line)
        if paragraph:
            paragraphs.append(paragraph)
    return "\n\n".join(paragraphs)


def extract_text_from_pdf(file_path: str) -> str | None:
    """
    Ouvre un fichier PDF, extrait tout le texte de toutes les pages,
    le nettoie légèrement sans le tronquer et le retourne.
    Retourne None si l'extraction échoue ou si le fichier est illisible.
    """
    try:
        reader = PdfReader(file_path)
        extracted_pages = []

        for page in reader.pages:
            text = page.extract_text()
            if text and text.strip():
                extracted_pages.append(text.strip())

        if not extracted_pages:
            return ""  # PDF lu mais aucune page ne contient du texte

        # Double saut de ligne entre pages pour préserver les paragraphes.
        return _clean_extracted_text("\n\n".join(extracted_pages))

    except Exception as e:
        logger.error(f"Failed to extract text from {file_path}: {str(e)}")
        return None
