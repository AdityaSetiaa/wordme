from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

SourceId = Literal["wordnet", "datamuse", "dictionary", "wiktionary", "kaikki", "tatoeba"]
Category = Literal["positive", "sad", "confident", "intimate", "sexual", "vulgar", "cuss", "insult", "sarcasm", "general"]
Difficulty = Literal["easy", "medium", "hard", "advanced", "c2_plus", "rare", "very_rare"]
Style = Literal["everyday", "formal", "literary", "poetic", "archaic", "technical"]
WordId = Annotated[str, StringConstraints(pattern=r"^[a-z]+(?:-[a-z]+)*$", max_length=100)]


class ResearchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    runId: UUID
    prompt: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=1000)]
    sourceIds: list[SourceId] = Field(min_length=1, max_length=6)
    count: int = Field(strict=True, ge=1, le=15)
    difficulties: list[Difficulty] = Field(max_length=7)
    styles: list[Style] = Field(max_length=6)
    enabledCategories: list[Category] = Field(max_length=10)
    excludedWordIds: list[WordId] = Field(max_length=53_000)

    @field_validator("sourceIds")
    @classmethod
    def unique_sources(cls, value):
        if len(set(value)) != len(value):
            raise ValueError("Repeated source")
        return value


class SourceRef(BaseModel):
    provider: SourceId
    url: str
    retrievedAt: int
    license: str | None = None
    attribution: str | None = None


class Example(BaseModel):
    text: str
    source: SourceRef


class Enrichment(BaseModel):
    model: str
    promptVersion: str
    retrievedAt: int
    explanation: str | None = None
    usage: str | None = None
    connotation: str | None = None
    example: str | None = None
    nuances: dict[str, str] = Field(default_factory=dict)


class Word(BaseModel):
    id: WordId
    word: WordId
    senseId: str
    partOfSpeech: str
    definition: str
    example: str | None = None
    examples: list[Example] = Field(default_factory=list, max_length=3)
    etymology: str | None = None
    etymologySource: SourceRef | None = None
    pronunciation: str | None = None
    pronunciationSource: SourceRef | None = None
    source: SourceRef
    synonyms: list[str]
    antonyms: list[str]
    relatedWords: list[str] | None = None
    discoveryCategories: list[Category]
    enrichment: Enrichment | None = None


class Skipped(BaseModel):
    reason: str
    count: int


class Failure(BaseModel):
    sourceId: SourceId
    code: str
    retryable: bool


class ResearchResponse(BaseModel):
    runId: UUID
    status: Literal["completed", "partial", "failed"]
    words: list[Word]
    requestedCount: int
    skipped: list[Skipped]
    sourceErrors: list[Failure]
    aiStatus: str
    aiCalls: int


class EnrichRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    word: Word
    refresh: bool = False


class EnrichResponse(BaseModel):
    enrichment: Enrichment | None = None
    aiStatus: str
    aiCalls: int
