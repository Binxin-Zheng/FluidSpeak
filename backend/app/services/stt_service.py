import os

from pydantic import BaseModel


class STTResult(BaseModel):
    text: str
    duration_sec: float | None = None


class BaseSTTProvider:
    async def transcribe(self, audio_bytes: bytes, mime_type: str | None = None) -> STTResult:
        raise NotImplementedError


class MockSTTProvider(BaseSTTProvider):
    async def transcribe(self, audio_bytes: bytes, mime_type: str | None = None) -> STTResult:
        # Replace with real STT provider. Keep this mock so UI and state machine can be tested without keys.
        size_kb = max(1, len(audio_bytes) // 1024)
        return STTResult(
            text=f"Mock user answer received. Audio size was about {size_kb} KB.",
            duration_sec=None,
        )


class QwenSTTProvider(BaseSTTProvider):
    async def transcribe(self, audio_bytes: bytes, mime_type: str | None = None) -> STTResult:
        raise NotImplementedError("Qwen3-Omni STT adapter is not implemented yet. Use STT_PROVIDER=mock.")


def create_stt_provider() -> BaseSTTProvider:
    provider = os.getenv("STT_PROVIDER", "mock").lower()
    if provider in {"qwen", "qwen3", "qwen3-omni", "qwen_or_whisper"}:
        return QwenSTTProvider()
    return MockSTTProvider()
