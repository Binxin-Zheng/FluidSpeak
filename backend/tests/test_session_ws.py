import unittest

from fastapi.testclient import TestClient

from app.main import app


class FakeQwenClient:
    def __init__(self, transcripts: list[str], spoken_transcripts: list[str] | None = None):
        self.transcripts = transcripts
        self.spoken_transcripts = spoken_transcripts or []
        self.connected = False
        self.closed = False
        self.spoken_texts: list[str] = []
        self.audio_chunks: list[str] = []
        self.commit_count = 0

    async def connect(self):
        self.connected = True

    async def close(self):
        self.closed = True

    async def start_user_audio(self):
        return None

    async def append_audio_chunk(self, audio_base64: str):
        self.audio_chunks.append(audio_base64)

    async def commit_user_audio_and_get_transcript(self):
        self.commit_count += 1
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

    def test_all_questions_then_fixed_ending(self):
        expected_questions = [
            "Do you like travelling?",
            "Which city or country do you want to travel to in the future?",
            "What is your favorite method of travel? Train, plane, or car?",
            "Who do you prefer to travel with?",
        ]

        with self.client.websocket_connect("/ws/session/test-complete") as ws:
            ws.receive_json()
            ws.send_json({"type": "START_SESSION", "topicId": "ielts_part1_travel"})

            for index, expected_question in enumerate(expected_questions):
                _, events = self.receive_until(ws, "AI_UTTERANCE_DONE")
                utterance = [event for event in events if event.get("type") == "AI_UTTERANCE"][-1]
                self.assertEqual(utterance["text"], expected_question)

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
            self.assertTrue(ending["text"].startswith("Thank you. That is the end"))

            ws.send_json({
                "type": "CLIENT_AUDIO_PLAYBACK_ENDED",
                "utteranceId": ending["utteranceId"],
            })
            session_end, _ = self.receive_until(ws, "SESSION_END")
            self.assertEqual(session_end["summary"]["questionsAsked"], 4)
            self.assertEqual(self.fake_clients[0].commit_count, 4)


if __name__ == "__main__":
    unittest.main()
