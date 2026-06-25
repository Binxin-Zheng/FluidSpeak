import logging
import os
from collections.abc import AsyncIterator, Callable, Awaitable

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
