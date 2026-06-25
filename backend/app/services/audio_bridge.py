"""Publishes Qwen PCM16 audio chunks into a LiveKit room as a LocalAudioTrack.

Qwen TTS output format: PCM16, 24 kHz, mono, base64-encoded strings.
LiveKit AudioSource accepts raw PCM bytes; the SDK encodes to Opus for WebRTC transport.
No resampling or codec conversion is required.
"""

import asyncio
import base64
import logging
import os
import time
from collections.abc import Callable, Awaitable

logger = logging.getLogger(__name__)


async def stream_pcm_to_livekit(
    livekit_url: str,
    room_name: str,
    session_id: str,
    on_first_chunk: Callable[[], Awaitable[None]] | None = None,
    debug_wav_path: str | None = None,
) -> None:
    """Connect to a LiveKit room as an audio publisher and await PCM chunks via a queue.

    Designed to be used with push_chunk() to feed audio from a callback-based source.
    The generator pattern is avoided because speak_text() uses a callback, not an async
    iterator — using a queue bridges the two models cleanly.

    Args:
        livekit_url: wss://... URL of the LiveKit room.
        room_name: Name of the room (for self-signing the publisher access token).
        session_id: Used for structured log fields.
        on_first_chunk: Awaitable called once when the first PCM frame is captured.
        debug_wav_path: If set, also writes received audio to a WAV file for debugging.
    """
    try:
        from livekit import rtc
        from livekit.api import AccessToken, VideoGrants
    except ImportError as exc:
        raise RuntimeError(
            "livekit and livekit-api packages are required. "
            "Run: uv add livekit livekit-api"
        ) from exc

    lk_api_key = os.getenv("LIVEKIT_API_KEY", "")
    lk_api_secret = os.getenv("LIVEKIT_API_SECRET", "")
    if not lk_api_key or not lk_api_secret:
        raise ValueError("LIVEKIT_API_KEY and LIVEKIT_API_SECRET must be set.")

    token = (
        AccessToken(lk_api_key, lk_api_secret)
        .with_grants(VideoGrants(room_join=True, room=room_name))
        .with_identity("qwen-tts-publisher")
        .to_jwt()
    )

    room = rtc.Room()
    await room.connect(livekit_url, token)
    logger.info(
        "liveavatar.connection_ready session_id=%s room=%s timestamp_ms=%d",
        session_id,
        room_name,
        int(time.time() * 1000),
    )

    source = rtc.AudioSource(sample_rate=24000, num_channels=1)
    track = rtc.LocalAudioTrack.create_audio_track("qwen-tts", source)
    await room.local_participant.publish_track(track)

    wav_file = None
    if debug_wav_path:
        import wave
        wav_file = wave.open(debug_wav_path, "wb")
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(24000)

    chunk_count = 0
    total_bytes = 0
    first_done = False
    start_ms = int(time.time() * 1000)

    # The queue is filled by push_chunk() called from the Qwen callback.
    # None sentinel signals end of stream.
    _queue: asyncio.Queue[str | None] = asyncio.Queue(maxsize=512)
    _bridge_state[session_id] = _queue

    try:
        while True:
            chunk_b64 = await _queue.get()
            if chunk_b64 is None:
                break

            pcm_bytes = base64.b64decode(chunk_b64)
            chunk_count += 1
            total_bytes += len(pcm_bytes)

            if not first_done:
                first_done = True
                if on_first_chunk is not None:
                    await on_first_chunk()

            frame = rtc.AudioFrame(
                data=pcm_bytes,
                sample_rate=24000,
                num_channels=1,
                samples_per_channel=len(pcm_bytes) // 2,
            )
            await source.capture_frame(frame)

            if wav_file is not None:
                wav_file.writeframes(pcm_bytes)

    finally:
        _bridge_state.pop(session_id, None)
        if wav_file is not None:
            wav_file.close()
        await room.disconnect()
        duration_ms = int(time.time() * 1000) - start_ms
        logger.info(
            "liveavatar.audio_forward_completed session_id=%s chunk_count=%d total_bytes=%d duration_ms=%d",
            session_id,
            chunk_count,
            total_bytes,
            duration_ms,
        )


# Maps session_id → asyncio.Queue for pushing chunks from the TTS callback
_bridge_state: dict[str, "asyncio.Queue[str | None]"] = {}


async def push_chunk(session_id: str, chunk_b64: str) -> None:
    """Called from the Qwen on_audio_chunk callback to feed PCM into the bridge."""
    queue = _bridge_state.get(session_id)
    if queue is None:
        return
    try:
        queue.put_nowait(chunk_b64)
    except asyncio.QueueFull:
        logger.warning(
            "liveavatar.audio_bridge_queue_full session_id=%s chunk_dropped=1", session_id
        )


async def signal_stream_done(session_id: str) -> None:
    """Signal that no more chunks will arrive (puts None sentinel into the queue)."""
    queue = _bridge_state.get(session_id)
    if queue is not None:
        await queue.put(None)
