import os


class BaseLLMProvider:
    async def chat(self, messages: list[dict]) -> str:
        raise NotImplementedError


class MockLLMProvider(BaseLLMProvider):
    async def chat(self, messages: list[dict]) -> str:
        # Keep state transitions outside of LLM. This can be used for brief acknowledgements later.
        return "Thank you. Let's continue."


class QwenLLMProvider(BaseLLMProvider):
    async def chat(self, messages: list[dict]) -> str:
        # TODO: Add real Qwen3-Omni / DashScope integration here.
        # Keep provider-specific request/response parsing isolated in this class.
        raise NotImplementedError("Qwen3-Omni LLM adapter is not implemented yet. Use AI_PROVIDER=mock.")


def create_llm_provider() -> BaseLLMProvider:
    provider = os.getenv("AI_PROVIDER", "mock").lower()
    if provider in {"qwen", "qwen3", "qwen3-omni"}:
        return QwenLLMProvider()
    return MockLLMProvider()
