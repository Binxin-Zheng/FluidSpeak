from pydantic import BaseModel


class AvatarConnection(BaseModel):
    provider: str = "liveavatar"
    session_token: str
    livekit_url: str | None = None


class SessionResponse(BaseModel):
    session_id: str
    avatar_connection: AvatarConnection
    created_at_ms: int


class SpeakRequest(BaseModel):
    session_id: str


class SpeakResponse(BaseModel):
    accepted: bool
    started_at_ms: int


class MetricsResponse(BaseModel):
    qwen_tts_requested_at_ms: int | None = None
    first_qwen_audio_at_ms: int | None = None
    first_audio_sent_to_avatar_at_ms: int | None = None
    avatar_stream_connected_at_ms: int | None = None
    estimated_audio_to_video_delay_ms: int | None = None
