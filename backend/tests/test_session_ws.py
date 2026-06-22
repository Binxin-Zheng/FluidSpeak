import os
import unittest

from fastapi.testclient import TestClient

from app.core.session_manager import INPUT_AUDIO_BYTES_PER_SAMPLE
from app.core.session_manager import INPUT_AUDIO_SAMPLE_RATE
from app.core.session_manager import MAX_TRANSCRIPTION_TIMEOUT_SEC
from app.core.session_manager import MIN_TRANSCRIPTION_TIMEOUT_SEC
from app.core.session_manager import SessionManager
from app.main import app
from app.services.qwen_realtime_client import QwenRealtimeError


class FakeQwenClient:
    def __init__(
        self,
        transcripts: list[str],
        spoken_transcripts: list[str] | None = None,
        fail_append: bool = False,
        fail_transcription: bool = False,
    ):
        self.transcripts = transcripts
        self.spoken_transcripts = spoken_transcripts or []
        self.fail_append = fail_append
        self.fail_transcription = fail_transcription
        self.connected = False
        self.closed = False
        self.spoken_texts: list[str] = []
        self.audio_chunks: list[str] = []
        self.commit_count = 0
        self.commit_timeout_sec: float | None = None
        self.clear_count = 0
        self.prepare_count = 0

    async def connect(self):
        self.connected = True

    async def close(self):
        self.closed = True

    async def start_user_audio(self):
        return None

    async def prepare_user_audio(self):
        self.prepare_count += 1

    async def append_audio_chunk(self, audio_base64: str):
        if self.fail_append:
            raise QwenRealtimeError("simulated append failure")
        self.audio_chunks.append(audio_base64)

    async def clear_user_audio(self):
        self.clear_count += 1

    async def commit_user_audio_and_get_transcript(self, timeout_sec: float = 30):
        if self.fail_transcription:
            raise QwenRealtimeError("simulated transcription failure")
        self.commit_count += 1
        self.commit_timeout_sec = timeout_sec
        return self.transcripts.pop(0)

    async def speak_text(self, text: str, on_audio_chunk):
        self.spoken_texts.append(text)
        await on_audio_chunk("AAAA")
        if self.spoken_transcripts:
            return self.spoken_transcripts.pop(0)
        return text


class SessionWebSocketTests(unittest.TestCase):
    def setUp(self):
        self.fake_clients: list[FakeQwenClient] = []

        def factory():
            client = FakeQwenClient([
                "Yes, I like travelling because it helps me relax.",
                "I want to visit Japan in the future.",
                "I prefer travelling by train.",
                "I prefer to travel with close friends.",
                "I also enjoy short weekend trips.",
            ])
            self.fake_clients.append(client)
            return client

        app.state.qwen_client_factory = factory
        self.client = TestClient(app)

    def tearDown(self):
        if hasattr(app.state, "qwen_client_factory"):
            delattr(app.state, "qwen_client_factory")

    def receive_until(self, ws, event_type: str, limit: int = 40):
        events = []
        for _ in range(limit):
            event = ws.receive_json()
            events.append(event)
            if event.get("type") == event_type:
                return event, events
        self.fail(f"Did not receive {event_type}. Events: {events}")

    def receive_until_state(self, ws, state: str, limit: int = 40):
        events = []
        for _ in range(limit):
            event = ws.receive_json()
            events.append(event)
            if event.get("type") == "SESSION_STATE" and event.get("state") == state:
                return event, events
        self.fail(f"Did not receive SESSION_STATE {state}. Events: {events}")

    def test_session_starts_with_qwen_audio_and_waits_for_playback_done(self):
        with self.client.websocket_connect("/ws/session/test-start") as ws:
            self.assertEqual(ws.receive_json()["state"], "INIT")
            ws.send_json({"type": "START_SESSION", "topicId": "ielts_part1_travel"})

            _, events = self.receive_until(ws, "AI_UTTERANCE_DONE")
            utterances = [event for event in events if event.get("type") == "AI_UTTERANCE"]
            audio_chunks = [event for event in events if event.get("type") == "AI_AUDIO_CHUNK"]

            self.assertEqual(utterances[0]["text"], "Do you like travelling?")
            self.assertEqual(audio_chunks[0]["sampleRate"], 24000)
            self.assertEqual(self.fake_clients[0].spoken_texts, ["Do you like travelling?"])

            ws.send_json({
                "type": "CLIENT_AUDIO_PLAYBACK_ENDED",
                "utteranceId": utterances[0]["utteranceId"],
            })
            state = ws.receive_json()
            self.assertEqual(state["type"], "SESSION_STATE")
            self.assertEqual(state["state"], "WAIT_USER")
            self.assertTrue(state["micEnabled"])

    def test_unknown_topic_returns_visible_error_without_qwen_connection(self):
        def factory():
            self.fail("Qwen client should not be created when the topic is invalid.")

        app.state.qwen_client_factory = factory

        with self.client.websocket_connect("/ws/session/test-missing-topic") as ws:
            self.assertEqual(ws.receive_json()["state"], "INIT")
            ws.send_json({"type": "START_SESSION", "topicId": "missing_topic"})

            error = ws.receive_json()
            state = ws.receive_json()

            self.assertEqual(error["type"], "ERROR")
            self.assertIn("missing_topic", error["message"])
            self.assertEqual(state["type"], "SESSION_STATE")
            self.assertEqual(state["state"], "INIT")
            self.assertFalse(state["micEnabled"])

    def test_assistant_transcript_uses_qwen_spoken_transcript_not_fixed_prompt(self):
        def factory():
            client = FakeQwenClient(
                ["User answer."],
                spoken_transcripts=["This is what the model actually said."],
            )
            self.fake_clients.append(client)
            return client

        app.state.qwen_client_factory = factory

        with self.client.websocket_connect("/ws/session/test-spoken-transcript") as ws:
            ws.receive_json()
            ws.send_json({"type": "START_SESSION", "topicId": "ielts_part1_travel"})

            _, events = self.receive_until(ws, "AI_UTTERANCE_DONE")
            assistant_transcripts = [
                event["item"]["text"]
                for event in events
                if event.get("type") == "TRANSCRIPT_UPDATE" and event["item"]["role"] == "assistant"
            ]
            intended_prompts = [event["text"] for event in events if event.get("type") == "AI_UTTERANCE"]

            self.assertEqual(intended_prompts, ["Do you like travelling?"])
            self.assertEqual(assistant_transcripts, ["This is what the model actually said."])

    def test_audio_submit_updates_transcript_metrics_and_next_question(self):
        with self.client.websocket_connect("/ws/session/test-submit") as ws:
            ws.receive_json()
            ws.send_json({"type": "START_SESSION", "topicId": "ielts_part1_travel"})
            _, question_events = self.receive_until(ws, "AI_UTTERANCE_DONE")
            utterance = [event for event in question_events if event.get("type") == "AI_UTTERANCE"][0]
            ws.send_json({
                "type": "CLIENT_AUDIO_PLAYBACK_ENDED",
                "utteranceId": utterance["utteranceId"],
            })
            ws.receive_json()

            ws.send_json({"type": "USER_RECORDING_STARTED"})
            self.assertEqual(ws.receive_json()["state"], "USER_RECORDING")
            ws.send_json({
                "type": "USER_AUDIO_CHUNK",
                "chunkId": 1,
                "mimeType": "audio/pcm;rate=16000;channels=1;encoding=signed-integer;bits=16",
                "dataBase64": "AAAA",
            })
            ws.send_json({"type": "USER_SPEECH_END"})

            _, events = self.receive_until(ws, "AI_UTTERANCE_DONE")
            user_transcripts = [
                event["item"]["text"]
                for event in events
                if event.get("type") == "TRANSCRIPT_UPDATE" and event["item"]["role"] == "user"
            ]
            metrics = [event["payload"] for event in events if event.get("type") == "METRICS_UPDATE"]
            next_questions = [event["text"] for event in events if event.get("type") == "AI_UTTERANCE"]

            self.assertEqual(user_transcripts, ["Yes, I like travelling because it helps me relax."])
            self.assertEqual(metrics[0]["wordCount"], 9)
            self.assertEqual(next_questions[-1], "Which city or country do you want to travel to in the future?")
            self.assertEqual(self.fake_clients[0].audio_chunks, ["AAAA"])
            self.assertEqual(self.fake_clients[0].commit_count, 1)

    def test_audio_upload_failure_resets_answer_without_ending_session(self):
        creation_count = 0

        def factory():
            nonlocal creation_count
            creation_count += 1
            client = FakeQwenClient(
                ["Retried answer transcript."],
                fail_append=creation_count == 1,
            )
            self.fake_clients.append(client)
            return client

        app.state.qwen_client_factory = factory

        with self.client.websocket_connect("/ws/session/test-audio-upload-retry") as ws:
            ws.receive_json()
            ws.send_json({"type": "START_SESSION", "topicId": "ielts_part1_travel"})
            _, question_events = self.receive_until(ws, "AI_UTTERANCE_DONE")
            utterance = [event for event in question_events if event.get("type") == "AI_UTTERANCE"][0]
            ws.send_json({
                "type": "CLIENT_AUDIO_PLAYBACK_ENDED",
                "utteranceId": utterance["utteranceId"],
            })
            ws.receive_json()

            ws.send_json({"type": "USER_RECORDING_STARTED"})
            self.assertEqual(ws.receive_json()["state"], "USER_RECORDING")
            ws.send_json({
                "type": "USER_AUDIO_CHUNK",
                "chunkId": 1,
                "mimeType": "audio/pcm;rate=16000;channels=1;encoding=signed-integer;bits=16",
                "dataBase64": "AAAA",
            })
            upload_error = ws.receive_json()
            self.assertEqual(upload_error["type"], "ERROR")
            self.assertIn("Audio upload failed", upload_error["message"])

            ws.send_json({"type": "USER_SPEECH_END"})
            _, retry_events = self.receive_until_state(ws, "WAIT_USER")
            self.assertFalse(any(event.get("type") == "SESSION_END" for event in retry_events))
            self.assertEqual(retry_events[-1]["state"], "WAIT_USER")
            self.assertEqual(self.fake_clients[0].clear_count, 1)
            self.assertEqual(len(self.fake_clients), 2)
            self.assertEqual(self.fake_clients[1].prepare_count, 1)

            ws.send_json({"type": "USER_RECORDING_STARTED"})
            self.assertEqual(ws.receive_json()["state"], "USER_RECORDING")
            ws.send_json({
                "type": "USER_AUDIO_CHUNK",
                "chunkId": 2,
                "mimeType": "audio/pcm;rate=16000;channels=1;encoding=signed-integer;bits=16",
                "dataBase64": "BBBB",
            })
            ws.send_json({"type": "USER_SPEECH_END"})
            _, events = self.receive_until(ws, "AI_UTTERANCE_DONE")
            user_transcripts = [
                event["item"]["text"]
                for event in events
                if event.get("type") == "TRANSCRIPT_UPDATE" and event["item"]["role"] == "user"
            ]
            self.assertEqual(user_transcripts, ["Retried answer transcript."])
            self.assertEqual(self.fake_clients[1].audio_chunks, ["BBBB"])
            self.assertEqual(self.fake_clients[1].commit_count, 1)

    def test_transcription_failure_resets_answer_without_ending_session(self):
        creation_count = 0

        def factory():
            nonlocal creation_count
            creation_count += 1
            client = FakeQwenClient(
                ["Retried after transcription failure."],
                fail_transcription=creation_count == 1,
            )
            self.fake_clients.append(client)
            return client

        app.state.qwen_client_factory = factory

        with self.client.websocket_connect("/ws/session/test-transcription-retry") as ws:
            ws.receive_json()
            ws.send_json({"type": "START_SESSION", "topicId": "ielts_part1_travel"})
            _, question_events = self.receive_until(ws, "AI_UTTERANCE_DONE")
            utterance = [event for event in question_events if event.get("type") == "AI_UTTERANCE"][0]
            ws.send_json({
                "type": "CLIENT_AUDIO_PLAYBACK_ENDED",
                "utteranceId": utterance["utteranceId"],
            })
            ws.receive_json()

            ws.send_json({"type": "USER_RECORDING_STARTED"})
            self.assertEqual(ws.receive_json()["state"], "USER_RECORDING")
            ws.send_json({
                "type": "USER_AUDIO_CHUNK",
                "chunkId": 1,
                "mimeType": "audio/pcm;rate=16000;channels=1;encoding=signed-integer;bits=16",
                "dataBase64": "AAAA",
            })
            ws.send_json({"type": "USER_SPEECH_END"})
            _, retry_events = self.receive_until_state(ws, "WAIT_USER")
            self.assertFalse(any(event.get("type") == "SESSION_END" for event in retry_events))
            self.assertTrue(any(
                event.get("type") == "ERROR" and "transcription failed" in event.get("message", "")
                for event in retry_events
            ))
            self.assertEqual(self.fake_clients[0].clear_count, 1)
            self.assertEqual(len(self.fake_clients), 2)
            self.assertEqual(self.fake_clients[1].prepare_count, 1)

            ws.send_json({"type": "USER_RECORDING_STARTED"})
            self.assertEqual(ws.receive_json()["state"], "USER_RECORDING")
            ws.send_json({
                "type": "USER_AUDIO_CHUNK",
                "chunkId": 2,
                "mimeType": "audio/pcm;rate=16000;channels=1;encoding=signed-integer;bits=16",
                "dataBase64": "BBBB",
            })
            ws.send_json({"type": "USER_SPEECH_END"})
            _, events = self.receive_until(ws, "AI_UTTERANCE_DONE")
            user_transcripts = [
                event["item"]["text"]
                for event in events
                if event.get("type") == "TRANSCRIPT_UPDATE" and event["item"]["role"] == "user"
            ]
            self.assertEqual(user_transcripts, ["Retried after transcription failure."])
            self.assertEqual(self.fake_clients[1].commit_count, 1)

    def test_transcription_timeout_scales_with_recorded_audio_bytes(self):
        manager = SessionManager("timeout-test", websocket=None)

        manager.audio_byte_count = 0
        self.assertEqual(manager.transcription_timeout_sec(), MIN_TRANSCRIPTION_TIMEOUT_SEC)

        manager.audio_byte_count = INPUT_AUDIO_SAMPLE_RATE * INPUT_AUDIO_BYTES_PER_SAMPLE * 75
        self.assertEqual(manager.transcription_timeout_sec(), 105)

        manager.audio_byte_count = INPUT_AUDIO_SAMPLE_RATE * INPUT_AUDIO_BYTES_PER_SAMPLE * 500
        self.assertEqual(manager.transcription_timeout_sec(), MAX_TRANSCRIPTION_TIMEOUT_SEC)

        self.assertEqual(manager.estimate_base64_decoded_bytes("AAAA"), 3)
        self.assertEqual(manager.estimate_base64_decoded_bytes("AA=="), 1)

    def test_fourth_question_accepts_answer_then_formal_ending(self):
        expected_questions = [
            "Do you like travelling?",
            "Which city or country do you want to travel to in the future?",
            "What is your favorite method of travel? Train, plane, or car?",
            "Who do you prefer to travel with?",
        ]

        with self.client.websocket_connect("/ws/session/test-fourth-answer") as ws:
            ws.receive_json()
            ws.send_json({"type": "START_SESSION", "topicId": "ielts_part1_travel"})

            for index, expected_question in enumerate(expected_questions):
                _, events = self.receive_until(ws, "AI_UTTERANCE_DONE")
                utterance = [event for event in events if event.get("type") == "AI_UTTERANCE"][-1]
                self.assertEqual(utterance["text"], expected_question)
                self.assertFalse(any(event.get("type") == "SESSION_END" for event in events))

                ws.send_json({
                    "type": "CLIENT_AUDIO_PLAYBACK_ENDED",
                    "utteranceId": utterance["utteranceId"],
                })
                self.assertEqual(ws.receive_json()["state"], "WAIT_USER")
                ws.send_json({"type": "USER_RECORDING_STARTED"})
                self.assertEqual(ws.receive_json()["state"], "USER_RECORDING")
                ws.send_json({
                    "type": "USER_AUDIO_CHUNK",
                    "chunkId": index,
                    "mimeType": "audio/pcm;rate=16000;channels=1;encoding=signed-integer;bits=16",
                    "dataBase64": "AAAA",
                })
                ws.send_json({"type": "USER_SPEECH_END"})

            _, ending_events = self.receive_until(ws, "AI_UTTERANCE_DONE")
            ending = [event for event in ending_events if event.get("type") == "AI_UTTERANCE"][-1]
            self.assertEqual(ending["text"], "Well done. That's the end of the speaking practice.")
            self.assertFalse(any(event.get("type") == "SESSION_END" for event in ending_events))
            self.assertEqual(len(self.fake_clients), 2)
            self.assertEqual(
                self.fake_clients[1].spoken_texts,
                ["Well done. That's the end of the speaking practice."],
            )

            ws.send_json({
                "type": "CLIENT_AUDIO_PLAYBACK_ENDED",
                "utteranceId": ending["utteranceId"],
            })
            session_end, _ = self.receive_until(ws, "SESSION_END")
            self.assertEqual(session_end["summary"]["questionsAsked"], 4)
            self.assertEqual(session_end["summary"]["answersSubmitted"], 4)
            self.assertEqual(self.fake_clients[0].commit_count, 4)

    def test_time_limit_triggers_fixed_ending(self):
        os.environ["SESSION_TIME_LIMIT_SEC"] = "0"
        try:
            with self.client.websocket_connect("/ws/session/test-time-limit") as ws:
                ws.receive_json()
                ws.send_json({"type": "START_SESSION", "topicId": "ielts_part1_travel"})

                _, ending_events = self.receive_until(ws, "AI_UTTERANCE_DONE")
                ending = [event for event in ending_events if event.get("type") == "AI_UTTERANCE"][-1]
                self.assertEqual(ending["text"], "Well done. That's the end of the speaking practice.")

                ws.send_json({
                    "type": "CLIENT_AUDIO_PLAYBACK_ENDED",
                    "utteranceId": ending["utteranceId"],
                })
                session_end, _ = self.receive_until(ws, "SESSION_END")
                self.assertEqual(session_end["summary"]["questionsAsked"], 0)
                self.assertEqual(session_end["summary"]["answersSubmitted"], 0)
                self.assertEqual(session_end["summary"]["reason"], "ending_played")
        finally:
            os.environ.pop("SESSION_TIME_LIMIT_SEC", None)


if __name__ == "__main__":
    unittest.main()
