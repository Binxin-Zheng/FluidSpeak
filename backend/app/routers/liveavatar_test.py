import asyncio
import logging
import os
import time

from fastapi import APIRouter, BackgroundTasks, HTTPException

from app.schemas.liveavatar import MetricsResponse, SessionResponse, SpeakRequest, SpeakResponse
from app.services import audio_bridge, liveavatar_service, qwen_tts_test_service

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
async def speak(body: SpeakRequest, background_tasks: BackgroundTasks) -> SpeakResponse:
    session = liveavatar_service.get_session(body.session_id)
    if session is None:
        raise HTTPException(status_code=404, detail="Session not found.")

    livekit_url = session.livekit_url
    room_name = session.room_name
    if not livekit_url:
        livekit_url = os.getenv("LIVEKIT_URL", "")
    if not room_name:
        # Fall back: use session_id as room name (verify against live API)
        room_name = session.session_id

    if not livekit_url:
        raise HTTPException(
            status_code=500,
            detail="LiveKit URL not available. Check session response or LIVEKIT_URL env var.",
        )

    started_at_ms = int(time.time() * 1000)
    liveavatar_service.update_metrics(
        body.session_id, qwen_tts_requested_at_ms=started_at_ms
    )
    logger.info(
        "qwen.tts_requested session_id=%s timestamp_ms=%d", body.session_id, started_at_ms
    )

    # Kick off the bridge in the background first so the queue exists before
    # Qwen starts calling push_chunk.
    async def run_pipeline() -> None:
        sid = body.session_id

        first_chunk_event = asyncio.Event()

        async def on_first_chunk() -> None:
            now_ms = int(time.time() * 1000)
            liveavatar_service.update_metrics(
                sid,
                first_audio_sent_to_avatar_at_ms=now_ms,
            )
            first_chunk_event.set()
            logger.info(
                "liveavatar.audio_forward_started session_id=%s timestamp_ms=%d", sid, now_ms
            )

        # Launch the bridge (connects to LiveKit, waits for queue chunks)
        bridge_task = asyncio.create_task(
            audio_bridge.stream_pcm_to_livekit(
                livekit_url=livekit_url,
                room_name=room_name,
                session_id=sid,
                on_first_chunk=on_first_chunk,
            )
        )

        # Give the bridge a moment to connect before we start pushing chunks
        await asyncio.sleep(0.1)

        async def on_qwen_chunk(chunk_b64: str) -> None:
            now_ms = int(time.time() * 1000)
            if liveavatar_service.get_metrics(sid).first_qwen_audio_at_ms is None:
                liveavatar_service.update_metrics(sid, first_qwen_audio_at_ms=now_ms)
                logger.info("qwen.first_audio_chunk session_id=%s timestamp_ms=%d", sid, now_ms)
            await audio_bridge.push_chunk(sid, chunk_b64)

        try:
            await qwen_tts_test_service.generate_tts_chunks(on_chunk=on_qwen_chunk)
        except Exception:
            logger.exception("liveavatar.provider_error session_id=%s", sid)
        finally:
            await audio_bridge.signal_stream_done(sid)

        await bridge_task

    background_tasks.add_task(run_pipeline)

    logger.info(
        "liveavatar.audio_forward_accepted session_id=%s timestamp_ms=%d",
        body.session_id,
        started_at_ms,
    )
    return SpeakResponse(accepted=True, started_at_ms=started_at_ms)


@router.get("/metrics/{session_id}", response_model=MetricsResponse)
async def get_metrics(session_id: str) -> MetricsResponse:
    return liveavatar_service.get_metrics(session_id)


@router.delete("/session/{session_id}", status_code=204)
async def delete_session(session_id: str) -> None:
    await liveavatar_service.close_session(session_id)
    logger.info("liveavatar.session_closed session_id=%s", session_id)
