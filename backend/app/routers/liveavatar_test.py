import logging
import os
import time

from fastapi import APIRouter, HTTPException

from app.schemas.liveavatar import AvatarConnectedRequest, MetricsResponse, SessionResponse, SpeakRequest, SpeakResponse
from app.services import liveavatar_service, qwen_tts_test_service

logger = logging.getLogger(__name__)
router = APIRouter()


@router.post("/session", response_model=SessionResponse)
async def create_session() -> SessionResponse:
    avatar_id = os.getenv("HEYGEN_LIVEAVATAR_AVATAR_ID", "")
    if not avatar_id:
        raise HTTPException(status_code=500, detail="HEYGEN_LIVEAVATAR_AVATAR_ID is not configured.")
    try:
        return await liveavatar_service.create_session(avatar_id)
    except ValueError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("liveavatar.session_creation_failed error=%s", type(exc).__name__)
        raise HTTPException(status_code=502, detail=f"LiveAvatar session creation failed: {type(exc).__name__}") from exc


@router.post("/speak", response_model=SpeakResponse)
async def speak(body: SpeakRequest) -> SpeakResponse:
    """Generate Qwen TTS and return the complete PCM16 audio for the frontend to forward
    to HeyGen via session.repeatAudio(atob(audio_b64)).

    Audio goes through the browser SDK's WebSocket to HeyGen, NOT via LiveKit.
    LiveKit is only used by the frontend to receive the avatar video.
    """
    import base64

    session = liveavatar_service.get_session(body.session_id)
    if session is None:
        raise HTTPException(status_code=404, detail="Session not found.")

    started_at_ms = int(time.time() * 1000)
    liveavatar_service.update_metrics(body.session_id, qwen_tts_requested_at_ms=started_at_ms)
    logger.info("qwen.tts_requested session_id=%s timestamp_ms=%d", body.session_id, started_at_ms)

    try:
        pcm_bytes, first_chunk_at_ms = await qwen_tts_test_service.generate_tts_audio_bytes()
    except Exception:
        logger.exception("liveavatar.qwen_error session_id=%s", body.session_id)
        raise HTTPException(status_code=502, detail="Qwen TTS failed")

    liveavatar_service.update_metrics(
        body.session_id,
        first_qwen_audio_at_ms=first_chunk_at_ms,
        first_audio_sent_to_avatar_at_ms=int(time.time() * 1000),
        pipeline_completed=True,
    )
    logger.info(
        "liveavatar.audio_ready session_id=%s bytes=%d", body.session_id, len(pcm_bytes)
    )

    return SpeakResponse(
        accepted=True,
        started_at_ms=started_at_ms,
        audio_b64=base64.b64encode(pcm_bytes).decode(),
    )


@router.get("/metrics/{session_id}", response_model=MetricsResponse)
async def get_metrics(session_id: str) -> MetricsResponse:
    return liveavatar_service.get_metrics(session_id)


@router.post("/metrics/{session_id}/avatar-connected", status_code=204)
async def report_avatar_connected(session_id: str, body: AvatarConnectedRequest) -> None:
    liveavatar_service.update_metrics(
        session_id, avatar_stream_connected_at_ms=body.avatar_stream_connected_at_ms
    )
    logger.info(
        "liveavatar.avatar_stream_connected session_id=%s timestamp_ms=%d",
        session_id, body.avatar_stream_connected_at_ms,
    )


@router.get("/session/{session_id}/debug")
async def debug_session(session_id: str) -> dict:
    session = liveavatar_service.get_session(session_id)
    if session is None:
        raise HTTPException(status_code=404, detail="Session not found.")
    return {
        "session_id": session.session_id,
        "livekit_url": session.livekit_url,
        "room_name": session.room_name,
        "pipeline_completed": session.pipeline_completed,
        "heygen_raw": session.extra,
    }


@router.delete("/session/{session_id}", status_code=204)
async def delete_session(session_id: str) -> None:
    await liveavatar_service.close_session(session_id)
    logger.info("liveavatar.session_closed session_id=%s", session_id)
