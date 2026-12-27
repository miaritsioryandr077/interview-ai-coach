from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator


class ConversationCreate(BaseModel):
    title: Optional[str] = Field(default=None, max_length=255)

    @field_validator("title")
    @classmethod
    def clean_title(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class ConversationResponse(BaseModel):
    id: int
    title: str
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ChatMessageCreate(BaseModel):
    content: str = Field(min_length=1, max_length=2000)

    @field_validator("content")
    @classmethod
    def content_not_blank(cls, value: str) -> str:
        if not value or not value.strip():
            raise ValueError("Le message ne peut pas être vide.")
        if len(value) > 2000:
            raise ValueError("Le message ne peut pas dépasser 2000 caractères.")
        return value.strip()


class SourceReference(BaseModel):
    document_id: int
    filename: str
    document_type: str
    excerpt: str


class MessageResponse(BaseModel):
    id: int
    role: str
    content: str
    sources: List[SourceReference] = Field(default_factory=list)
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

    @field_validator("sources", mode="before")
    @classmethod
    def default_sources(cls, value):
        return value or []
