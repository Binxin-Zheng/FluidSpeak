import json
import logging
import os
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from fastapi import WebSocket
from pydantic import ValidationError

from app.agents.dialogue_agent import DialogueAgent
from app.core.state_machine import InvalidTransition
from app.core.state_machine import StateMachine
from app.models.session import SessionContext, SessionState, TopicConfig, TranscriptItem
from app.services.metrics_service import MetricsService
from app.services.qwen_realtime_client import QwenRealtimeError
from app.services.qwen_realtime_client import create_qwen_realtime_client


TOPICS_DIR = Path(__file__).resolve().parents[1] / "topics"
INPUT_AUDIO_SAMPLE_RATE = 16000
INPUT_AUDIO_BYTES_PER_SAMPLE = 2
MIN_TRANSCRIPTION_TIMEOUT_SEC = 45
MAX_TRANSCRIPTION_TIMEOUT_SEC = 180
TRANSCRIPTION_TIMEOUT_GRACE_SEC = 30
DEFAULT_AUDIO_FLOW_LOG_EVERY_N = 10
logger = logging.getLogger(__name__)


class TopicLoadError(Exception):
    pass


class SessionManager:
    def __init__(self, session_id: str, websocket: WebSocket, qwen_client_factory=None):
        self.ws = websocket
        self.ctx = SessionContext(session_id=session_id)
        self.sm = StateMachine(SessionState.INIT)
        self.topic: TopicConfig | None = None
        self.dialogue: DialogueAgent | None = None
        self.audio_mime_type: str | None = None
        self.audio_chunk_count = 0
        self.audio_byte_count = 0
        self.audio_upload_failed = False
        self.recording_started_at: datetime | None = None
        self.current_utterance_id: str | None = None
        self.qwen_client_factory = qwen_client_factory or create_qwen_realtime_client
        self.qwen = None
        self.metrics = MetricsService()

    async def run(self) -> None:
        try:
            await self.send_state("Connected. Click Start Practice.")
            while self.ctx.state != SessionState.SESSION_END:
                msg = await self.ws.receive_json()
                await self.handle_client_event(msg)
        finally:
            await self.close(reason="session_finished")

    async def close(self, reason: str) -> None:
        if self.qwen is not None:
            try:
                await self.qwen.close()
            except Exception:
                pass
            self.qwen = None
        self.ctx.state = SessionState.SESSION_END

    async def handle_client_event(self, msg: dict) -> None:
        event_type = msg.get("type")
        if event_type == "START_SESSION":
            await self.start_session(topic_id=msg.get("topicId", "ielts_part1_travel"))
        elif event_type == "CLIENT_AUDIO_PLAYBACK_ENDED":
            await self.on_ai_playback_ended(utterance_id=msg.get("utteranceId"))
        elif event_type == "USER_RECORDING_STARTED":
            await self.on_user_recording_started()
        elif event_type == "USER_AUDIO_CHUNK":
            await self.on_user_audio_chunk(msg)
        elif event_type == "USER_SPEECH_END":
            await self.on_user_speech_end()
        elif event_type == "END_SESSION":
            await self.end_session(reason=msg.get("reason", "client_requested"))
        else:
            await self.send_error(f"Unknown event type: {event_type}")

    async def start_session(self, topic_id: str) -> None:
        if self.ctx.state != SessionState.INIT:
            await self.send_error("Session has already started.")
            return

        try:
            self.topic = self.load_topic(topic_id)
        except TopicLoadError as exc:
            await self.send_error(str(exc))
            await self.send_state("Practice topic could not be loaded.")
            return
        self.dialogue = DialogueAgent(self.topic)
        self.ctx.topic_id = topic_id
        self.ctx.started_at = datetime.now(timezone.utc)
        try:
            self.qwen = self.qwen_client_factory()
            await self.qwen.connect()
        except QwenRealtimeError as exc:
            self.qwen = None
            await self.send_error(f"DashScope realtime setup failed: {exc}")
            await self.send_state("DashScope realtime setup failed. Check backend/.env and model access.")
            return
        await self.ask_next_or_end()

    def load_topic(self, topic_id: str) -> TopicConfig:
        path = TOPICS_DIR / f"{topic_id}.json"
        if not path.exists():
            raise TopicLoadError(f"Practice topic '{topic_id}' was not found.")

        try:
            with path.open("r", encoding="utf-8") as f:
                topic = TopicConfig.model_validate(json.load(f))
        except (OSError, json.JSONDecodeError, ValidationError) as exc:
            raise TopicLoadError(f"Practice topic '{topic_id}' could not be loaded.") from exc

        env_limit = os.getenv("SESSION_TIME_LIMIT_SEC")
        if env_limit and env_limit.isdigit():
            topic.timeLimitSec = int(env_limit)
        return topic

    async def ask_next_or_end(self) -> None:
        assert self.topic and self.dialogue
        if self.should_end_now() or self.has_answered_all_questions():
            await self.send_ending_and_end()
            return

        question_text = self.dialogue.get_next_question_text(self.ctx.question_index)
        if question_text is None:
            await self.send_ending_and_end()
            return

        self.ctx.question_index += 1
        await self.set_state(SessionState.AI_PREPARING, "Preparing examiner question.")
        await self.send_ai_utterance(question_text)

    async def send_ai_utterance(self, text: str) -> None:
        if self.qwen is None:
            await self.send_error("DashScope realtime session is not connected.")
            await self.end_session(reason="qwen_not_connected")
            return

        await self.set_state(SessionState.AI_SPEAKING, "Examiner is speaking. Microphone is disabled.")
        utterance_id = f"ai-{uuid4().hex[:8]}"
        self.current_utterance_id = utterance_id
        await self.ws.send_json({
            "type": "AI_UTTERANCE",
            "utteranceId": utterance_id,
            "text": text,
            "audioMimeType": "audio/pcm;rate=24000;channels=1;encoding=signed-integer;bits=16",
            "durationMsEstimate": max(1200, int(max(1, len(text.split())) / 2.4 * 1000)),
        })

        async def forward_audio_chunk(audio_base64: str) -> None:
            await self.ws.send_json({
                "type": "AI_AUDIO_CHUNK",
                "utteranceId": utterance_id,
                "audioBase64": audio_base64,
                "audioMimeType": "audio/pcm;rate=24000;channels=1;encoding=signed-integer;bits=16",
                "sampleRate": 24000,
            })

        try:
            spoken_text = await self.qwen.speak_text(text, forward_audio_chunk)
        except QwenRealtimeError as exc:
            await self.send_error(f"DashScope realtime response failed: {exc}")
            await self.end_session(reason="qwen_response_failed")
            return

        item = TranscriptItem(id=f"turn-{uuid4().hex[:8]}", role="assistant", text=spoken_text)
        self.ctx.transcript.append(item)
        await self.ws.send_json({
            "type": "TRANSCRIPT_UPDATE",
            "item": item.model_dump(mode="json"),
        })
        await self.ws.send_json({
            "type": "AI_UTTERANCE_DONE",
            "utteranceId": utterance_id,
        })

    async def on_ai_playback_ended(self, utterance_id: str | None = None) -> None:
        if self.ctx.state != SessionState.AI_SPEAKING:
            return
        if utterance_id and self.current_utterance_id and utterance_id != self.current_utterance_id:
            return
        self.current_utterance_id = None
        if self.ctx.end_requested:
            await self.end_session(reason="ending_played")
            return
        await self.set_state(SessionState.WAIT_USER, "You can answer now.")

    async def on_user_recording_started(self) -> None:
        if self.ctx.state != SessionState.WAIT_USER:
            await self.send_error("Recording is not allowed in current state.")
            return
        self.reset_user_audio_capture()
        self.recording_started_at = datetime.now(timezone.utc)
        if self.qwen is not None:
            await self.qwen.start_user_audio()
        logger.info(
            "audio_recording_started session_id=%s question_index=%s answer_count=%s qwen_client_id=%s",
            self.ctx.session_id,
            self.ctx.question_index,
            self.ctx.answer_count,
            self.qwen_client_id(),
        )
        await self.set_state(SessionState.USER_RECORDING, "Recording your answer.")

    async def on_user_audio_chunk(self, msg: dict) -> None:
        if self.ctx.state != SessionState.USER_RECORDING:
            # Ignore chunks while AI is speaking or processing.
            return
        if self.audio_upload_failed:
            return
        self.audio_mime_type = msg.get("mimeType") or self.audio_mime_type
        data = msg.get("dataBase64")
        if not data:
            return
        chunk_id = msg.get("chunkId")
        chunk_bytes = self.estimate_base64_decoded_bytes(data)
        if self.qwen is None:
            self.audio_upload_failed = True
            logger.warning(
                "audio_upload_failed_no_qwen session_id=%s chunk_id=%s chunk_bytes=%s %s",
                self.ctx.session_id,
                chunk_id,
                chunk_bytes,
                self.audio_debug_summary(),
            )
            await self.send_error("DashScope realtime session is not connected. Submit to retry this answer.")
            return
        try:
            await self.qwen.append_audio_chunk(data)
            self.audio_chunk_count += 1
            self.audio_byte_count += chunk_bytes
            if self.should_log_audio_progress():
                logger.info(
                    "audio_chunk_uploaded session_id=%s chunk_id=%s chunk_bytes=%s %s",
                    self.ctx.session_id,
                    chunk_id,
                    chunk_bytes,
                    self.audio_debug_summary(),
                )
        except QwenRealtimeError as exc:
            self.audio_upload_failed = True
            logger.warning(
                "audio_upload_failed session_id=%s chunk_id=%s failed_chunk_bytes=%s error=%s %s",
                self.ctx.session_id,
                chunk_id,
                chunk_bytes,
                exc,
                self.audio_debug_summary(),
            )
            await self.send_error(
                "Audio upload failed while recording. Submit to retry this answer. "
                f"{exc}. {self.audio_debug_summary()}"
            )

    async def on_user_speech_end(self) -> None:
        if self.ctx.state not in {SessionState.WAIT_USER, SessionState.USER_RECORDING}:
            await self.send_error("Cannot submit speech in current state.")
            return

        await self.set_state(SessionState.PROCESSING_USER_AUDIO, "Processing your answer.")
        logger.info("audio_submit_received session_id=%s %s", self.ctx.session_id, self.audio_debug_summary())

        if self.audio_upload_failed:
            if await self.reconnect_qwen_for_retry():
                self.reset_user_audio_capture()
                await self.set_state(SessionState.WAIT_USER, "Audio upload failed. Please answer that question again.")
            return

        if self.audio_chunk_count == 0:
            await self.send_error("No audio was recorded. Please try again.")
            self.reset_user_audio_capture()
            await self.set_state(SessionState.WAIT_USER, "No audio was recorded. You can try again.")
            return

        try:
            if self.qwen is None:
                raise QwenRealtimeError("DashScope realtime session is not connected.")
            timeout_sec = self.transcription_timeout_sec()
            logger.info(
                "audio_commit_start session_id=%s timeout_sec=%s %s",
                self.ctx.session_id,
                timeout_sec,
                self.audio_debug_summary(),
            )
            transcript_text = await self.qwen.commit_user_audio_and_get_transcript(
                timeout_sec=timeout_sec,
            )
        except QwenRealtimeError as exc:
            logger.warning(
                "audio_transcription_failed session_id=%s error=%s %s",
                self.ctx.session_id,
                exc,
                self.audio_debug_summary(),
            )
            await self.send_error(f"DashScope input transcription failed: {exc}")
            if await self.reconnect_qwen_for_retry():
                self.reset_user_audio_capture()
                await self.set_state(SessionState.WAIT_USER, "Transcription failed. Please answer that question again.")
            return

        item = TranscriptItem(id=f"turn-{uuid4().hex[:8]}", role="user", text=transcript_text)
        self.ctx.transcript.append(item)
        self.ctx.answer_count += 1
        await self.ws.send_json({
            "type": "TRANSCRIPT_UPDATE",
            "item": item.model_dump(mode="json"),
        })
        duration_sec = None
        if self.recording_started_at:
            duration_sec = (datetime.now(timezone.utc) - self.recording_started_at).total_seconds()
        metrics = self.metrics.analyze_answer(transcript_text, duration_sec)
        self.ctx.metrics = metrics
        await self.ws.send_json({"type": "METRICS_UPDATE", "payload": metrics})
        logger.info(
            "audio_transcription_completed session_id=%s transcript_chars=%s %s",
            self.ctx.session_id,
            len(transcript_text),
            self.audio_debug_summary(),
        )
        self.reset_user_audio_capture()
        await self.ask_next_or_end()

    def reset_user_audio_capture(self) -> None:
        self.audio_mime_type = None
        self.audio_chunk_count = 0
        self.audio_byte_count = 0
        self.audio_upload_failed = False
        self.recording_started_at = None

    def transcription_timeout_sec(self) -> int:
        estimated_audio_sec = self.audio_byte_count / (INPUT_AUDIO_SAMPLE_RATE * INPUT_AUDIO_BYTES_PER_SAMPLE)
        timeout_sec = int(estimated_audio_sec + TRANSCRIPTION_TIMEOUT_GRACE_SEC)
        return min(MAX_TRANSCRIPTION_TIMEOUT_SEC, max(MIN_TRANSCRIPTION_TIMEOUT_SEC, timeout_sec))

    def uploaded_audio_sec(self) -> float:
        return self.audio_byte_count / (INPUT_AUDIO_SAMPLE_RATE * INPUT_AUDIO_BYTES_PER_SAMPLE)

    def recording_elapsed_sec(self) -> float | None:
        if not self.recording_started_at:
            return None
        return (datetime.now(timezone.utc) - self.recording_started_at).total_seconds()

    def qwen_client_id(self) -> str:
        return str(getattr(self.qwen, "client_id", "none"))

    def audio_debug_summary(self) -> str:
        elapsed_sec = self.recording_elapsed_sec()
        elapsed_value = "none" if elapsed_sec is None else f"{elapsed_sec:.1f}"
        return (
            f"chunks={self.audio_chunk_count} raw_bytes={self.audio_byte_count} "
            f"uploaded_audio_sec={self.uploaded_audio_sec():.1f} recording_elapsed_sec={elapsed_value} "
            f"qwen_client_id={self.qwen_client_id()}"
        )

    def should_log_audio_progress(self) -> bool:
        every_n = self.audio_flow_log_every_n()
        return every_n <= 1 or self.audio_chunk_count % every_n == 0

    def audio_flow_log_every_n(self) -> int:
        value = os.getenv("AUDIO_FLOW_LOG_EVERY_N", str(DEFAULT_AUDIO_FLOW_LOG_EVERY_N))
        try:
            return max(1, int(value))
        except ValueError:
            return DEFAULT_AUDIO_FLOW_LOG_EVERY_N

    def estimate_base64_decoded_bytes(self, data_base64: str) -> int:
        padding = len(data_base64) - len(data_base64.rstrip("="))
        return max(0, (len(data_base64) * 3 // 4) - padding)

    async def reconnect_qwen_for_retry(self) -> bool:
        if self.qwen is not None:
            try:
                clear_user_audio = getattr(self.qwen, "clear_user_audio", None)
                if clear_user_audio is not None:
                    await clear_user_audio()
            except QwenRealtimeError:
                pass
            try:
                await self.qwen.close()
            except Exception:
                pass
            self.qwen = None

        try:
            self.qwen = self.qwen_client_factory()
            await self.qwen.connect()
            prepare_user_audio = getattr(self.qwen, "prepare_user_audio", None)
            if prepare_user_audio is not None:
                await prepare_user_audio()
            logger.info(
                "qwen_reconnect_for_retry_succeeded session_id=%s qwen_client_id=%s",
                self.ctx.session_id,
                self.qwen_client_id(),
            )
            return True
        except QwenRealtimeError as exc:
            self.qwen = None
            logger.warning("qwen_reconnect_for_retry_failed session_id=%s error=%s", self.ctx.session_id, exc)
            await self.send_error(f"DashScope realtime recovery failed: {exc}")
            await self.end_session(reason="qwen_reconnect_failed")
            return False

    def should_end_now(self) -> bool:
        if not self.topic or not self.ctx.started_at:
            return False
        elapsed = (datetime.now(timezone.utc) - self.ctx.started_at).total_seconds()
        return elapsed >= self.topic.timeLimitSec

    def has_answered_all_questions(self) -> bool:
        if not self.topic or not self.topic.questions:
            return False
        return self.ctx.answer_count >= len(self.topic.questions)

    async def send_ending_and_end(self) -> None:
        assert self.dialogue
        self.ctx.end_requested = True
        if self.ctx.state != SessionState.AI_PREPARING:
            await self.set_state(SessionState.AI_PREPARING, "Preparing closing message.")
        await self.reset_qwen_for_closing_speech()
        await self.send_ai_utterance(self.dialogue.get_ending_text())

    async def reset_qwen_for_closing_speech(self) -> None:
        if self.qwen is None:
            return

        try:
            fresh_qwen = self.qwen_client_factory()
            await fresh_qwen.connect()
        except QwenRealtimeError as exc:
            await self.send_error(f"Could not reset DashScope session for closing message: {exc}")
            return

        previous_qwen = self.qwen
        self.qwen = fresh_qwen
        try:
            await previous_qwen.close()
        except Exception:
            pass

    async def end_session(self, reason: str) -> None:
        await self.set_state(SessionState.SESSION_END, "Session ended.")
        duration = None
        if self.ctx.started_at:
            duration = int((datetime.now(timezone.utc) - self.ctx.started_at).total_seconds())
        await self.ws.send_json({
            "type": "SESSION_END",
            "summary": {
                "reason": reason,
                "durationSec": duration,
                "questionsAsked": self.ctx.question_index,
                "answersSubmitted": self.ctx.answer_count,
                "overallFeedback": "Good practice. Review your transcript and metrics.",
            }
        })

    async def set_state(self, state: SessionState, message: str) -> None:
        if self.ctx.state != state:
            try:
                self.sm.transition(state)
            except InvalidTransition as exc:
                await self.send_error(str(exc))
                raise
        self.ctx.state = state
        await self.send_state(message)

    async def send_state(self, message: str) -> None:
        await self.ws.send_json({
            "type": "SESSION_STATE",
            "state": self.ctx.state.value,
            "micEnabled": self.ctx.state in {SessionState.WAIT_USER, SessionState.USER_RECORDING},
            "message": message,
        })

    async def send_error(self, message: str) -> None:
        await self.ws.send_json({"type": "ERROR", "message": message})
