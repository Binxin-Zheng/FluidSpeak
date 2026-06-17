# WebSocket Protocol

Endpoint:

```text
/ws/session/{session_id}
```

All control events are JSON.

## Client → Server events

### START_SESSION

```json
{
  "type": "START_SESSION",
  "topicId": "ielts_part1_travel"
}
```

### USER_RECORDING_STARTED

```json
{
  "type": "USER_RECORDING_STARTED"
}
```

### USER_AUDIO_CHUNK

MVP option A: base64 in JSON.

```json
{
  "type": "USER_AUDIO_CHUNK",
  "chunkId": 1,
  "mimeType": "audio/webm;codecs=opus",
  "dataBase64": "..."
}
```

MVP option B: binary WebSocket frames after a JSON metadata frame. Use option A first for simplicity.

### USER_SPEECH_END

```json
{
  "type": "USER_SPEECH_END"
}
```

### CLIENT_AUDIO_PLAYBACK_ENDED

Frontend sends this after AI audio playback has ended. If mock TTS is used, send this after a short timeout.

```json
{
  "type": "CLIENT_AUDIO_PLAYBACK_ENDED",
  "utteranceId": "ai-0001"
}
```

### END_SESSION

```json
{
  "type": "END_SESSION",
  "reason": "user_clicked_end"
}
```

## Server → Client events

### SESSION_STATE

```json
{
  "type": "SESSION_STATE",
  "state": "AI_SPEAKING",
  "micEnabled": false,
  "message": "Examiner is speaking. Microphone is disabled."
}
```

### AI_UTTERANCE

```json
{
  "type": "AI_UTTERANCE",
  "utteranceId": "ai-0001",
  "text": "Do you like travelling?",
  "audioUrl": null,
  "durationMsEstimate": 1800
}
```

If TTS returns a URL or base64 payload, include it here. For MVP mock mode, use `audioUrl: null` and let frontend use browser speech synthesis or just text + timeout.

### TRANSCRIPT_UPDATE

```json
{
  "type": "TRANSCRIPT_UPDATE",
  "item": {
    "id": "turn-0002",
    "role": "user",
    "text": "Yes, I really enjoy travelling because...",
    "timestamp": "2026-06-16T14:00:00Z"
  }
}
```

### METRICS_UPDATE

```json
{
  "type": "METRICS_UPDATE",
  "payload": {
    "wordsPerMinute": 108,
    "estimatedPauseCount": 4,
    "fluencyLabel": "Good"
  }
}
```

### SESSION_END

```json
{
  "type": "SESSION_END",
  "summary": {
    "durationSec": 300,
    "questionsAsked": 4,
    "overallFeedback": "Good practice. Review transcript for details."
  }
}
```
