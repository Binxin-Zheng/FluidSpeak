import json
import unittest

from app.services import qwen_realtime_client as qwen_module
from app.services.qwen_realtime_client import QwenRealtimeClient


class FakeRealtimeWebSocket:
    def __init__(self):
        self.events = [{"type": "session.created"}]
        self.sent: list[dict] = []
        self.closed = False

    async def send(self, raw: str):
        event = json.loads(raw)
        self.sent.append(event)
        event_type = event.get("type")
        if event_type == "session.update":
            self.events.append({"type": "session.updated"})
        elif event_type == "conversation.item.create":
            self.events.append({"type": "conversation.item.created"})
        elif event_type == "response.create":
            self.events.extend([
                {"type": "response.audio.delta", "delta": "AUDIO_CHUNK"},
                {"type": "response.audio_transcript.done", "transcript": "Do you like travelling?"},
                {"type": "response.done"},
            ])
        elif event_type == "input_audio_buffer.commit":
            self.events.append({
                "type": "conversation.item.input_audio_transcription.completed",
                "transcript": "I like travelling.",
            })

    async def recv(self):
        if not self.events:
            raise AssertionError("No fake realtime events are queued.")
        return json.dumps(self.events.pop(0))

    async def close(self):
        self.closed = True


class QwenRealtimeClientTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.fake_ws = FakeRealtimeWebSocket()
        self.connect_call = None
        self.original_connect = qwen_module.websockets.connect

        async def fake_connect(endpoint, **kwargs):
            self.connect_call = {"endpoint": endpoint, "kwargs": kwargs}
            return self.fake_ws

        qwen_module.websockets.connect = fake_connect

    async def asyncTearDown(self):
        qwen_module.websockets.connect = self.original_connect

    async def test_realtime_client_sends_expected_qwen_events(self):
        client = QwenRealtimeClient(
            api_key="test-key",
            model="qwen3.5-omni-flash-realtime",
            url="wss://example.test/realtime",
            voice="Tina",
        )

        await client.connect()
        chunks: list[str] = []

        async def collect_audio(chunk: str):
            chunks.append(chunk)

        spoken_transcript = await client.speak_text("Do you like travelling?", collect_audio)
        await client.append_audio_chunk("USER_AUDIO")
        user_transcript = await client.commit_user_audio_and_get_transcript()
        await client.close()

        self.assertEqual(
            self.connect_call["endpoint"],
            "wss://example.test/realtime?model=qwen3.5-omni-flash-realtime",
        )
        self.assertEqual(
            self.connect_call["kwargs"]["additional_headers"],
            {"Authorization": "Bearer test-key"},
        )
        session_update = self.fake_ws.sent[0]["session"]
        self.assertEqual(session_update["modalities"], ["text", "audio"])
        self.assertEqual(session_update["voice"], "Tina")
        self.assertEqual(session_update["input_audio_format"], "pcm")
        self.assertEqual(session_update["output_audio_format"], "pcm")
        self.assertEqual(session_update["input_audio_transcription"]["model"], "qwen3-asr-flash-realtime")
        self.assertIsNone(session_update["turn_detection"])
        self.assertIn("speak only the exact text inside <prompt>", session_update["instructions"])
        self.assertIn("<prompt>Do you like travelling?</prompt>", session_update["instructions"])

        user_item = self.fake_ws.sent[1]["item"]
        self.assertEqual(user_item["role"], "user")
        self.assertEqual(user_item["content"][0]["type"], "input_text")
        self.assertEqual(user_item["content"][0]["text"], "Read the exact examiner prompt now.")
        self.assertEqual(self.fake_ws.sent[2]["type"], "response.create")
        self.assertEqual(chunks, ["AUDIO_CHUNK"])
        self.assertEqual(spoken_transcript, "Do you like travelling?")
        self.assertEqual(self.fake_ws.sent[3]["type"], "input_audio_buffer.append")
        self.assertEqual(self.fake_ws.sent[3]["audio"], "USER_AUDIO")
        self.assertEqual(self.fake_ws.sent[4]["type"], "input_audio_buffer.commit")
        self.assertEqual(user_transcript, "I like travelling.")
        self.assertTrue(self.fake_ws.closed)


if __name__ == "__main__":
    unittest.main()
