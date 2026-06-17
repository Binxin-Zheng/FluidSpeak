import os

from pydantic import BaseModel


class TTSResult(BaseModel):
    audio_url: str | None = None
    audio_base64: str | None = None
    audio_mime_type: str | None = None
    duration_ms_estimate: int = 1800


class BaseTTSProvider:
    async def synthesize(self, text: str) -> TTSResult:
        raise NotImplementedError


class MockTTSProvider(BaseTTSProvider):
    async def synthesize(self, text: str) -> TTSResult:
        # Estimate duration for frontend speaking animation. No audio in mock mode.
        words = max(1, len(text.split()))
        duration_ms = max(1200, int(words / 2.4 * 1000))
        return TTSResult(audio_url=None, duration_ms_estimate=duration_ms)


class QwenTTSProvider(BaseTTSProvider):
    async def synthesize(self, text: str) -> TTSResult:
        raise NotImplementedError("Qwen3-Omni TTS adapter is not implemented yet. Use TTS_PROVIDER=mock.")


def create_tts_provider() -> BaseTTSProvider:
    provider = os.getenv("TTS_PROVIDER", "mock").lower()
    if provider in {"qwen", "qwen3", "qwen3-omni", "qwen_or_other"}:
        return QwenTTSProvider()
    return MockTTSProvider()
