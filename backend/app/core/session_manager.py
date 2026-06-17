import json
import os
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from fastapi import WebSocket

from app.agents.dialogue_agent import DialogueAgent
from app.core.state_machine import InvalidTransition
from app.core.state_machine import StateMachine
from app.models.session import SessionContext, SessionState, TopicConfig, TranscriptItem
from app.services.metrics_service import MetricsService
from app.services.stt_service import create_stt_provider
from app.services.tts_service import create_tts_provider
from app.utils.audio_utils import decode_base64_audio


TOPICS_DIR = Path(__file__).resolve().parents[1] / "topics"


class SessionManager:
    def __init__(self, session_id: str, websocket: WebSocket):
        self.ws = websocket
        self.ctx = SessionContext(session_id=session_id)
        self.sm = StateMachine(SessionState.INIT)
        self.topic: TopicConfig | None = None
        self.dialogue: DialogueAgent | None = None
        self.audio_chunks: list[bytes] = []
        self.audio_mime_type: str | None = None
        self.recording_started_at: datetime | None = None
        self.current_utterance_id: str | None = None
        self.stt = create_stt_provider()
        self.tts = create_tts_provider()
        self.metrics = MetricsService()

    async def run(self) -> None:
        await self.send_state("Connected. Click Start Practice.")
        while self.ctx.state != SessionState.SESSION_END:
            msg = await self.ws.receive_json()
            await self.handle_client_event(msg)

    async def close(self, reason: str) -> None:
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

        self.topic = self.load_topic(topic_id)
        self.dialogue = DialogueAgent(self.topic)
        self.ctx.topic_id = topic_id
        self.ctx.started_at = datetime.now(timezone.utc)
        await self.ask_next_or_end()

    def load_topic(self, topic_id: str) -> TopicConfig:
        path = TOPICS_DIR / f"{topic_id}.json"
        with path.open("r", encoding="utf-8") as f:
            topic = TopicConfig.model_validate(json.load(f))

        env_limit = os.getenv("SESSION_TIME_LIMIT_SEC")
        if env_limit and env_limit.isdigit():
            topic.timeLimitSec = int(env_limit)
        return topic

    async def ask_next_or_end(self) -> None:
        assert self.topic and self.dialogue
        if self.should_end_now():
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
        tts_result = await self.tts.synthesize(text)
        item = TranscriptItem(id=f"turn-{uuid4().hex[:8]}", role="assistant", text=text)
        self.ctx.transcript.append(item)
        await self.ws.send_json({
            "type": "TRANSCRIPT_UPDATE",
            "item": item.model_dump(mode="json"),
        })
        await self.set_state(SessionState.AI_SPEAKING, "Examiner is speaking. Microphone is disabled.")
        utterance_id = f"ai-{uuid4().hex[:8]}"
        self.current_utterance_id = utterance_id
        await self.ws.send_json({
            "type": "AI_UTTERANCE",
            "utteranceId": utterance_id,
            "text": text,
            "audioUrl": tts_result.audio_url,
            "audioBase64": tts_result.audio_base64,
            "audioMimeType": tts_result.audio_mime_type,
            "durationMsEstimate": tts_result.duration_ms_estimate,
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
        self.audio_chunks.clear()
        self.audio_mime_type = None
        self.recording_started_at = datetime.now(timezone.utc)
        await self.set_state(SessionState.USER_RECORDING, "Recording your answer.")

    async def on_user_audio_chunk(self, msg: dict) -> None:
        if self.ctx.state != SessionState.USER_RECORDING:
            # Ignore chunks while AI is speaking or processing.
            return
        self.audio_mime_type = msg.get("mimeType") or self.audio_mime_type
        data = msg.get("dataBase64")
        if data:
            self.audio_chunks.append(decode_base64_audio(data))

    async def on_user_speech_end(self) -> None:
        if self.ctx.state not in {SessionState.WAIT_USER, SessionState.USER_RECORDING}:
            await self.send_error("Cannot submit speech in current state.")
            return

        await self.set_state(SessionState.PROCESSING_USER_AUDIO, "Processing your answer.")
        audio_bytes = b"".join(self.audio_chunks)
        stt_result = await self.stt.transcribe(audio_bytes, self.audio_mime_type)
        item = TranscriptItem(id=f"turn-{uuid4().hex[:8]}", role="user", text=stt_result.text)
        self.ctx.transcript.append(item)
        await self.ws.send_json({
            "type": "TRANSCRIPT_UPDATE",
            "item": item.model_dump(mode="json"),
        })
        duration_sec = stt_result.duration_sec
        if duration_sec is None and self.recording_started_at:
            duration_sec = (datetime.now(timezone.utc) - self.recording_started_at).total_seconds()
        metrics = self.metrics.analyze_answer(stt_result.text, duration_sec)
        self.ctx.metrics = metrics
        await self.ws.send_json({"type": "METRICS_UPDATE", "payload": metrics})
        self.audio_chunks.clear()
        self.audio_mime_type = None
        self.recording_started_at = None
        await self.ask_next_or_end()

    def should_end_now(self) -> bool:
        if not self.topic or not self.ctx.started_at:
            return False
        elapsed = (datetime.now(timezone.utc) - self.ctx.started_at).total_seconds()
        return elapsed >= self.topic.timeLimitSec

    async def send_ending_and_end(self) -> None:
        assert self.dialogue
        self.ctx.end_requested = True
        if self.ctx.state != SessionState.AI_PREPARING:
            await self.set_state(SessionState.AI_PREPARING, "Preparing closing message.")
        await self.send_ai_utterance(self.dialogue.get_ending_text())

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
