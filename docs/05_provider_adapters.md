# Provider Adapter Design

Use provider interfaces so the app works with mocks first and can later switch to real services.

## STT Provider

Input: audio bytes / chunks.  
Output: transcript text and optional timing metadata.

```python
class BaseSTTProvider:
    async def transcribe(self, audio_bytes: bytes, mime_type: str) -> STTResult:
        raise NotImplementedError
```

## LLM Provider

For the MVP, the LLM can be used only for natural examiner acknowledgements. The fixed question order should not depend on the LLM.

```python
class BaseLLMProvider:
    async def chat(self, messages: list[dict]) -> str:
        raise NotImplementedError
```

## TTS Provider

Input: text.  
Output: either audio URL, audio bytes, or null in mock mode.

```python
class BaseTTSProvider:
    async def synthesize(self, text: str) -> TTSResult:
        raise NotImplementedError
```

## Recommended MVP mode

- `MockSTTProvider`: returns a placeholder transcript or accepts a text override for testing.
- `MockLLMProvider`: returns simple acknowledgements.
- `MockTTSProvider`: returns no audio and duration estimate; frontend simulates playback with timeout.

## Real provider mode

Use environment variables:

```text
AI_PROVIDER=qwen
DASHSCOPE_API_KEY=...
STT_PROVIDER=qwen_or_whisper
TTS_PROVIDER=qwen_or_other
```

Implementation note: keep provider-specific code isolated in `backend/app/services/`. If the provider SDK/API changes, only adapters should need edits.
