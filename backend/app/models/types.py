"""Types SQLAlchemy personnalisés (vecteurs pgvector compatibles SQLite)."""

import json

from sqlalchemy.types import Text, TypeDecorator, UserDefinedType


class _PgVector(UserDefinedType):
    """Type PostgreSQL natif ``vector(dim)`` fourni par l'extension pgvector."""

    cache_ok = True

    def __init__(self, dim: int) -> None:
        self.dim = dim

    def get_col_spec(self, **kw) -> str:  # noqa: ANN003
        return f"vector({self.dim})"


class EmbeddingVector(TypeDecorator):
    """Colonne d'embedding portable.

    Sur PostgreSQL, la colonne est de type ``vector(dim)`` (pgvector). Sur les
    autres dialectes (notamment SQLite pour les tests historiques), elle est
    stockée comme texte JSON. La dimension est contrôlée à l'écriture.
    """

    impl = Text
    cache_ok = True

    def __init__(self, dim: int) -> None:
        super().__init__()
        self.dim = dim

    def load_dialect_impl(self, dialect):
        if dialect.name == "postgresql":
            return dialect.type_descriptor(_PgVector(self.dim))
        return dialect.type_descriptor(Text())

    def process_bind_param(self, value, dialect):
        if value is None:
            return None
        if isinstance(value, str):
            return value
        values = [float(v) for v in value]
        if len(values) != self.dim:
            raise ValueError(
                f"Dimension d'embedding attendue : {self.dim}, reçue : {len(values)}"
            )
        return "[" + ",".join(f"{v:.9g}" for v in values) + "]"

    def process_result_value(self, value, dialect):
        if value is None:
            return None
        if isinstance(value, (list, tuple)):
            return [float(v) for v in value]
        if isinstance(value, str):
            return [float(v) for v in json.loads(value)]
        try:
            return [float(v) for v in value]
        except TypeError:
            return value
