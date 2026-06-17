# System Architecture

## High-level architecture

```text
┌─────────────────────────────────────────────────────────┐
│ Frontend: React + TypeScript                            │
│                                                         │
│ LandingPage                                             │
│ PracticePage                                            │
│ ├─ AvatarPanel: idle/speaking visual state              │
│ ├─ ExaminerPromptPanel                                  │
│ ├─ TranscriptPanel                                      │
│ ├─ MicRecorder                                          │
│ ├─ Timer                                                │
│ └─ MetricsPanel                                         │
└──────────────────────────┬──────────────────────────────┘
                           │ WebSocket JSON + optional audio frames
                           ▼
┌─────────────────────────────────────────────────────────┐
│ Backend: FastAPI                                        │
│                                                         │
│ WebSocket Endpoint                                      │
│ SessionManager                                          │
│ StateMachine                                            │
│ DialogueAgent                                           │
│ Provider Adapters                                       │
│ ├─ STTProvider: mock first, optional Qwen/Whisper later │
│ ├─ LLMProvider: mock first, optional Qwen3-Omni later   │
│ └─ TTSProvider: mock first, optional Qwen/other later   │
│ MetricsService                                          │
└─────────────────────────────────────────────────────────┘
```

## Core principle

The session state machine owns the conversation flow. The model is only used for language generation or transcription, not for deciding whether the app should be recording, asking, ending, or waiting.

## Main data flow

```text
START_SESSION
  ↓
Backend sends AI question text and optional audio
  ↓
Frontend sets avatar=speaking, mic disabled
  ↓
AI audio finished
  ↓
Frontend sends CLIENT_AUDIO_PLAYBACK_ENDED
  ↓
Backend sends WAIT_USER state
  ↓
Frontend enables recording
  ↓
User records answer and clicks Submit
  ↓
Backend runs STT/metrics, appends transcript
  ↓
Backend picks next question or ending
```

## Why this is simpler than OAC

OAC is designed for a complete avatar/audio/video pipeline with many handlers. This MVP does not need that complexity. The only real-time channel is a WebSocket for session events and audio upload. Avatar rendering is a front-end state effect, not part of the backend media pipeline.

## Future extension points

- Replace mock STT with Qwen3-Omni or Whisper.
- Replace mock TTS with streaming speech output.
- Replace CSS avatar placeholder with Three.js/VRM model.
- Add report generation after session end.
- Add login and database persistence.
- Add topic configuration management.
