import logging
import os
import time
from collections.abc import Callable, Awaitable

from app.services.qwen_realtime_client import create_qwen_realtime_client

logger = logging.getLogger(__name__)

DEFAULT_TEST_SENTENCE = (
    "Hello. I am your IELTS speaking examiner. "
    "Let's begin with a simple question: what do you usually do at weekends?"
)


async def generate_tts_chunks(
    on_chunk: Callable[[str], Awaitable[None]],
) -> str:
    """Connect to Qwen, speak the fixed test sentence, stream PCM16 chunks via callback.

    Chunks are base64-encoded PCM16 24 kHz mono strings, delivered in order.
    Returns the transcript when complete.
    """
    sentence = os.getenv("LIVEAVATAR_TEST_SENTENCE", DEFAULT_TEST_SENTENCE)
    client = create_qwen_realtime_client()

    logger.info("qwen.tts_requested sentence_len=%d", len(sentence))
    await client.connect()
    try:
        transcript = await client.speak_text(sentence, on_audio_chunk=on_chunk)
        logger.info("qwen.tts_completed transcript_len=%d", len(transcript))
        return transcript
    finally:
        try:
            await client.close()
        except Exception:
            logger.warning("qwen.tts_close_failed", exc_info=True)


async def generate_tts_audio_bytes() -> tuple[bytes, int]:
    """Run Qwen TTS and return (raw_pcm_bytes, first_chunk_at_ms).

    Collects all base64 chunks, decodes, and concatenates into a single PCM16 buffer.
    Returns the PCM bytes and the timestamp of the first chunk for latency tracking.
    """
    import base64
    chunks: list[bytes] = []
    first_chunk_at_ms: int = 0

    async def on_chunk(b64: str) -> None:
        nonlocal first_chunk_at_ms
        if not first_chunk_at_ms:
            first_chunk_at_ms = int(time.time() * 1000)
        chunks.append(base64.b64decode(b64))

    await generate_tts_chunks(on_chunk=on_chunk)
    return b"".join(chunks), first_chunk_at_ms
