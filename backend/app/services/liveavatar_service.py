import base64
import json
import logging
import os
import time
from dataclasses import dataclass, field

import httpx

from app.schemas.liveavatar import AvatarConnection, MetricsResponse, SessionResponse

logger = logging.getLogger(__name__)

HEYGEN_SESSION_URL = "https://api.liveavatar.com/v1/sessions/token"


def _room_name_from_jwt(token: str) -> str | None:
    """Extract LiveKit room name from the video.room claim in a JWT payload."""
    try:
        parts = token.split(".")
        if len(parts) != 3:
            return None
        padding = 4 - len(parts[1]) % 4
        payload = json.loads(base64.b64decode(parts[1] + "=" * padding))
        return payload.get("video", {}).get("room")
    except Exception:
        return None


@dataclass
class SessionMetrics:
    session_id: str
    heygen_session_id: str
    session_token: str
    livekit_url: str | None
    room_name: str | None
    created_at_ms: int
    qwen_tts_requested_at_ms: int | None = None
    first_qwen_audio_at_ms: int | None = None
    first_audio_sent_to_avatar_at_ms: int | None = None
    avatar_stream_connected_at_ms: int | None = None
    pipeline_completed: bool = False
    extra: dict = field(default_factory=dict)


_sessions: dict[str, SessionMetrics] = {}


async def create_session(avatar_id: str) -> SessionResponse:
    api_key = os.getenv("HEYGEN_LIVEAVATAR_API_KEY", "")
    if not api_key:
        raise ValueError("HEYGEN_LIVEAVATAR_API_KEY is not configured.")

    payload = {
        "avatar_id": avatar_id,
        "mode": "LITE",
        "avatar_persona": {"language": "en"},
    }

    logger.info("liveavatar.session_create_start avatar_id=%s", avatar_id)
    async with httpx.AsyncClient(timeout=20) as client:
        resp = await client.post(
            HEYGEN_SESSION_URL,
            json=payload,
            headers={"X-API-KEY": api_key, "Content-Type": "application/json"},
        )
        resp.raise_for_status()
        data = resp.json()

    # HeyGen may nest the payload under a "data" key
    payload_data = data.get("data", data)

    logger.info("liveavatar.session_raw_response fields=%s", list(payload_data.keys()))
    logger.debug("liveavatar.session_raw_response data=%s", payload_data)

    session_token = payload_data.get("session_token") or payload_data.get("token", "")
    heygen_session_id = payload_data.get("session_id", "")
    livekit_url = payload_data.get("livekit_url") or payload_data.get("realtime_endpoint")
    room_name = (
        payload_data.get("room_name")
        or payload_data.get("room")
        or _room_name_from_jwt(session_token)  # LiveKit JWT encodes room in video.room claim
    )
    logger.info(
        "liveavatar.session_parsed session_id=%s livekit_url=%s room_name=%s",
        heygen_session_id, livekit_url, room_name,
    )

    created_at_ms = int(time.time() * 1000)
    metrics = SessionMetrics(
        session_id=heygen_session_id,
        heygen_session_id=heygen_session_id,
        session_token=session_token,
        livekit_url=livekit_url,
        room_name=room_name,
        created_at_ms=created_at_ms,
        extra=payload_data,
    )
    _sessions[heygen_session_id] = metrics

    logger.info(
        "liveavatar.session_created session_id=%s timestamp_ms=%d",
        heygen_session_id,
        created_at_ms,
    )

    return SessionResponse(
        session_id=heygen_session_id,
        avatar_connection=AvatarConnection(
            session_token=session_token,
            livekit_url=livekit_url,
        ),
        created_at_ms=created_at_ms,
    )


def update_metrics(session_id: str, **kwargs) -> None:
    metrics = _sessions.get(session_id)
    if metrics is None:
        return
    for key, value in kwargs.items():
        if hasattr(metrics, key):
            setattr(metrics, key, value)


def get_metrics(session_id: str) -> MetricsResponse:
    metrics = _sessions.get(session_id)
    if metrics is None:
        return MetricsResponse()

    delay: int | None = None
    if (
        metrics.first_audio_sent_to_avatar_at_ms is not None
        and metrics.avatar_stream_connected_at_ms is not None
    ):
        delay = metrics.avatar_stream_connected_at_ms - metrics.first_audio_sent_to_avatar_at_ms

    return MetricsResponse(
        qwen_tts_requested_at_ms=metrics.qwen_tts_requested_at_ms,
        first_qwen_audio_at_ms=metrics.first_qwen_audio_at_ms,
        first_audio_sent_to_avatar_at_ms=metrics.first_audio_sent_to_avatar_at_ms,
        avatar_stream_connected_at_ms=metrics.avatar_stream_connected_at_ms,
        estimated_audio_to_video_delay_ms=delay,
        pipeline_completed=metrics.pipeline_completed,
    )


def get_session(session_id: str) -> SessionMetrics | None:
    return _sessions.get(session_id)


async def close_session(session_id: str) -> None:
    metrics = _sessions.pop(session_id, None)
    if metrics is None:
        return
    api_key = os.getenv("HEYGEN_LIVEAVATAR_API_KEY", "")
    if not api_key:
        return
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            await client.delete(
                f"https://api.liveavatar.com/v1/sessions/{session_id}",
                headers={"X-API-KEY": api_key},
            )
        logger.info("liveavatar.session_closed session_id=%s", session_id)
    except Exception:
        logger.warning("liveavatar.session_cleanup_failed session_id=%s", session_id, exc_info=True)
