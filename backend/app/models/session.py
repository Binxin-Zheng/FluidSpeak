from enum import Enum
from typing import Any, Optional
from pydantic import BaseModel, Field
from datetime import datetime, timezone


class SessionState(str, Enum):
    INIT = "INIT"
    AI_PREPARING = "AI_PREPARING"
    AI_SPEAKING = "AI_SPEAKING"
    WAIT_USER = "WAIT_USER"
    USER_RECORDING = "USER_RECORDING"
    PROCESSING_USER_AUDIO = "PROCESSING_USER_AUDIO"
    SESSION_END = "SESSION_END"


class TranscriptItem(BaseModel):
    id: str
    role: str
    text: str
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class TopicQuestion(BaseModel):
    id: str
    text: str


class TopicConfig(BaseModel):
    id: str
    assessment: str
    part: str
    topic: str
    timeLimitSec: int = 300
    questions: list[TopicQuestion]
    endingText: str
    scoringFocus: list[str] = Field(default_factory=list)


class SessionContext(BaseModel):
    session_id: str
    topic_id: Optional[str] = None
    state: SessionState = SessionState.INIT
    started_at: Optional[datetime] = None
    question_index: int = 0
    answer_count: int = 0
    transcript: list[TranscriptItem] = Field(default_factory=list)
    metrics: dict[str, Any] = Field(default_factory=dict)
    end_requested: bool = False
