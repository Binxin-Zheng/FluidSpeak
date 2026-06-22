import asyncio
import json
import logging
import os
import time
from collections.abc import Awaitable, Callable
from uuid import uuid4

import websockets
from websockets.exceptions import ConnectionClosed


QWEN_REALTIME_URL = "wss://dashscope.aliyuncs.com/api-ws/v1/realtime"
DEFAULT_MODEL = "qwen3.5-omni-flash-realtime"
DEFAULT_VOICE = "Tina"
INPUT_TRANSCRIPTION_MODEL = "qwen3-asr-flash-realtime"
DEFAULT_SESSION_INSTRUCTIONS = (
    "You are an IELTS Speaking Part 1 examiner. "
    "Use the configured audio input transcription when user audio is committed."
)
logger = logging.getLogger(__name__)


class QwenRealtimeError(Exception):
    pass


class QwenRealtimeConfigError(QwenRealtimeError):
    pass


class QwenRealtimeClient:
    def __init__(
        self,
        api_key: str,
        model: str = DEFAULT_MODEL,
        url: str = QWEN_REALTIME_URL,
        voice: str = DEFAULT_VOICE,
    ):
        if not api_key:
            raise QwenRealtimeConfigError("DASHSCOPE_API_KEY is not configured.")
        self.api_key = api_key
        self.model = model
        self.url = url
        self.voice = voice
        self.ws = None
        self.client_id = uuid4().hex[:8]
        self.sent_event_count = 0
        self.received_event_count = 0
        self.last_sent_type: str | None = None
        self.last_received_type: str | None = None

    async def connect(self) -> None:
        endpoint = f"{self.url}?model={self.model}"
        logger.info(
            "qwen_ws_connect_start client_id=%s model=%s url=%s",
            self.client_id,
            self.model,
            self.url,
        )
        try:
            self.ws = await websockets.connect(
                endpoint,
                additional_headers={"Authorization": f"Bearer {self.api_key}"},
                max_size=None,
                open_timeout=15,
            )
        except Exception as exc:
            logger.exception(
                "qwen_ws_connect_failed client_id=%s model=%s error_type=%s",
                self.client_id,
                self.model,
                type(exc).__name__,
            )
            raise QwenRealtimeError(f"Could not connect to DashScope realtime API: {type(exc).__name__}") from exc
        event = await self._recv_until({"session.created"}, timeout_sec=15)
        if event.get("type") != "session.created":
            raise QwenRealtimeError("Realtime session was not created.")
        logger.info("qwen_ws_connected client_id=%s model=%s", self.client_id, self.model)

    async def close(self) -> None:
        if self.ws is None:
            return
        try:
            await self.ws.close()
            logger.info(
                "qwen_ws_closed client_id=%s sent_events=%s received_events=%s last_sent_type=%s last_received_type=%s",
                self.client_id,
                self.sent_event_count,
                self.received_event_count,
                self.last_sent_type,
                self.last_received_type,
            )
        except ConnectionClosed as exc:
            logger.warning(
                "qwen_ws_close_already_closed client_id=%s code=%s reason=%s last_sent_type=%s last_received_type=%s",
                self.client_id,
                exc.code,
                exc.reason,
                self.last_sent_type,
                self.last_received_type,
            )
            raise
        self.ws = None

    async def start_user_audio(self) -> None:
        return None

    async def prepare_user_audio(self) -> None:
        await self._update_session(DEFAULT_SESSION_INSTRUCTIONS)

    async def append_audio_chunk(self, audio_base64: str) -> None:
        await self._send({
            "event_id": self._event_id(),
            "type": "input_audio_buffer.append",
            "audio": audio_base64,
        })

    async def clear_user_audio(self) -> None:
        await self._send({
            "event_id": self._event_id(),
            "type": "input_audio_buffer.clear",
        })

    async def commit_user_audio_and_get_transcript(self, timeout_sec: float = 30) -> str:
        await self._send({
            "event_id": self._event_id(),
            "type": "input_audio_buffer.commit",
        })

        async def wait_for_transcript() -> str:
            while True:
                event = await self._recv()
                event_type = event.get("type")
                if event_type == "conversation.item.input_audio_transcription.completed":
                    transcript = event.get("transcript")
                    if isinstance(transcript, str) and transcript.strip():
                        return transcript.strip()
                    raise QwenRealtimeError("DashScope returned an empty transcription.")
                if event_type == "conversation.item.input_audio_transcription.failed":
                    raise QwenRealtimeError(self._format_event_error(event))
                if event_type == "error":
                    raise QwenRealtimeError(self._format_event_error(event))

        try:
            return await asyncio.wait_for(wait_for_transcript(), timeout=timeout_sec)
        except TimeoutError as exc:
            raise QwenRealtimeError("Timed out waiting for input transcription.") from exc

    async def speak_text(
        self,
        text: str,
        on_audio_chunk: Callable[[str], Awaitable[None]],
        timeout_sec: float = 45,
    ) -> str:
        await self._update_session(self._exact_speech_instructions(text))
        await self._create_user_text_item("Read the exact examiner prompt now.")
        await self._send({
            "event_id": self._event_id(),
            "type": "response.create",
        })

        transcript = ""

        async def wait_for_response() -> str:
            nonlocal transcript
            while True:
                event = await self._recv()
                event_type = event.get("type")
                if event_type == "response.audio.delta":
                    delta = event.get("delta")
                    if isinstance(delta, str) and delta:
                        await on_audio_chunk(delta)
                elif event_type == "response.audio_transcript.done":
                    done_transcript = event.get("transcript")
                    if isinstance(done_transcript, str):
                        transcript = done_transcript
                elif event_type == "response.done":
                    return transcript.strip() or text
                elif event_type == "error":
                    raise QwenRealtimeError(self._format_event_error(event))

        try:
            return await asyncio.wait_for(wait_for_response(), timeout=timeout_sec)
        except TimeoutError as exc:
            raise QwenRealtimeError("Timed out waiting for model audio response.") from exc

    async def _update_session(self, instructions: str) -> None:
        await self._send({
            "event_id": self._event_id(),
            "type": "session.update",
            "session": {
                "modalities": ["text", "audio"],
                "voice": self.voice,
                "input_audio_format": "pcm",
                "output_audio_format": "pcm",
                "input_audio_transcription": {"model": INPUT_TRANSCRIPTION_MODEL},
                "turn_detection": None,
                "instructions": instructions,
                "temperature": 0.1,
                "top_p": 0.8,
                "max_tokens": 256,
            },
        })
        await self._recv_until({"session.updated"}, timeout_sec=15)

    async def _create_user_text_item(self, text: str) -> None:
        await self._send({
            "event_id": self._event_id(),
            "type": "conversation.item.create",
            "item": {
                "type": "message",
                "role": "user",
                "content": [{"type": "input_text", "text": text}],
            },
        })
        await self._recv_until({"conversation.item.created"}, timeout_sec=15)

    async def _send(self, event: dict) -> None:
        if self.ws is None:
            raise QwenRealtimeError("Realtime session is not connected.")
        event_type = str(event.get("type"))
        raw = json.dumps(event)
        payload_bytes = len(raw.encode("utf-8"))
        started = time.perf_counter()
        try:
            await self.ws.send(raw)
            elapsed_ms = (time.perf_counter() - started) * 1000
            self.sent_event_count += 1
            self.last_sent_type = event_type
            logger.debug(
                "qwen_ws_send_ok client_id=%s event_type=%s payload_bytes=%s elapsed_ms=%.1f sent_events=%s",
                self.client_id,
                event_type,
                payload_bytes,
                elapsed_ms,
                self.sent_event_count,
            )
        except ConnectionClosed as exc:
            elapsed_ms = (time.perf_counter() - started) * 1000
            logger.warning(
                "qwen_ws_send_closed client_id=%s event_type=%s payload_bytes=%s elapsed_ms=%.1f code=%s reason=%s sent_events=%s received_events=%s last_received_type=%s",
                self.client_id,
                event_type,
                payload_bytes,
                elapsed_ms,
                exc.code,
                exc.reason,
                self.sent_event_count,
                self.received_event_count,
                self.last_received_type,
            )
            raise QwenRealtimeError(f"Realtime connection closed: {exc.code} {exc.reason}".strip()) from exc
        except Exception as exc:
            elapsed_ms = (time.perf_counter() - started) * 1000
            logger.exception(
                "qwen_ws_send_failed client_id=%s event_type=%s payload_bytes=%s elapsed_ms=%.1f error_type=%s sent_events=%s received_events=%s last_received_type=%s",
                self.client_id,
                event_type,
                payload_bytes,
                elapsed_ms,
                type(exc).__name__,
                self.sent_event_count,
                self.received_event_count,
                self.last_received_type,
            )
            raise QwenRealtimeError(f"Realtime send failed: {type(exc).__name__}") from exc

    async def _recv(self) -> dict:
        if self.ws is None:
            raise QwenRealtimeError("Realtime session is not connected.")
        try:
            raw = await self.ws.recv()
        except ConnectionClosed as exc:
            logger.warning(
                "qwen_ws_recv_closed client_id=%s code=%s reason=%s sent_events=%s received_events=%s last_sent_type=%s last_received_type=%s",
                self.client_id,
                exc.code,
                exc.reason,
                self.sent_event_count,
                self.received_event_count,
                self.last_sent_type,
                self.last_received_type,
            )
            raise QwenRealtimeError(f"Realtime connection closed: {exc.code} {exc.reason}".strip()) from exc
        except Exception as exc:
            logger.exception(
                "qwen_ws_recv_failed client_id=%s error_type=%s sent_events=%s received_events=%s last_sent_type=%s last_received_type=%s",
                self.client_id,
                type(exc).__name__,
                self.sent_event_count,
                self.received_event_count,
                self.last_sent_type,
                self.last_received_type,
            )
            raise QwenRealtimeError(f"Realtime receive failed: {type(exc).__name__}") from exc
        try:
            event = json.loads(raw)
        except json.JSONDecodeError as exc:
            raise QwenRealtimeError("DashScope realtime API returned invalid JSON.") from exc
        self.received_event_count += 1
        self.last_received_type = str(event.get("type"))
        logger.debug(
            "qwen_ws_recv_ok client_id=%s event_type=%s payload_bytes=%s received_events=%s",
            self.client_id,
            self.last_received_type,
            len(raw.encode("utf-8")),
            self.received_event_count,
        )
        if event.get("type") == "error":
            logger.warning(
                "qwen_ws_error_event client_id=%s error=%s sent_events=%s received_events=%s last_sent_type=%s",
                self.client_id,
                self._format_event_error(event),
                self.sent_event_count,
                self.received_event_count,
                self.last_sent_type,
            )
            raise QwenRealtimeError(self._format_event_error(event))
        return event

    async def _recv_until(self, event_types: set[str], timeout_sec: float) -> dict:
        async def wait_for_event() -> dict:
            while True:
                event = await self._recv()
                if event.get("type") in event_types:
                    return event

        try:
            return await asyncio.wait_for(wait_for_event(), timeout=timeout_sec)
        except TimeoutError as exc:
            expected = ", ".join(sorted(event_types))
            raise QwenRealtimeError(f"Timed out waiting for {expected}.") from exc

    def _event_id(self) -> str:
        return f"event_{uuid4().hex}"

    def _exact_speech_instructions(self, text: str) -> str:
        return (
            "You are a speech renderer for an IELTS Speaking Part 1 examiner. "
            "For the next response, speak only the exact text inside <prompt>. "
            "Do not answer the question, ask a new question, paraphrase it, add a greeting, add numbering, "
            "or add any extra words. "
            "If the prompt is a closing statement, read it as a closing statement and do not continue the interview. "
            f"<prompt>{text}</prompt>"
        )

    def _format_event_error(self, event: dict) -> str:
        error = event.get("error")
        if isinstance(error, dict):
            message = error.get("message") or error.get("code") or "DashScope realtime error."
            param = error.get("param")
            if param:
                return f"{message} ({param})"
            return str(message)
        return "DashScope realtime error."


def create_qwen_realtime_client() -> QwenRealtimeClient:
    return QwenRealtimeClient(
        api_key=os.getenv("DASHSCOPE_API_KEY", ""),
        model=os.getenv("QWEN_OMNI_MODEL", DEFAULT_MODEL),
        url=os.getenv("QWEN_OMNI_URL", QWEN_REALTIME_URL),
        voice=os.getenv("QWEN_OMNI_VOICE", DEFAULT_VOICE),
    )
