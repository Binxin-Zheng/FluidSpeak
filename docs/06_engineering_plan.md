# Engineering Plan

## Phase 1 — Static UI and mock flow

Goal: one person can click through the entire practice without backend model services.

Tasks:

- Implement LandingPage.
- Implement PracticePage layout based on reference images.
- Implement AvatarPanel with idle/speaking visual states.
- Implement TranscriptPanel.
- Implement Timer.
- Implement mock frontend flow for four questions.

Acceptance:

- App starts locally.
- Start Practice opens practice page.
- AI question appears and simulated speaking state toggles.
- User can record mock answer or type mock transcript.
- Session ends after four questions.

## Phase 2 — Backend WebSocket and deterministic session

Tasks:

- Implement FastAPI app.
- Implement `/ws/session/{session_id}`.
- Implement SessionManager.
- Implement StateMachine.
- Load topic config from JSON.
- Frontend connects to backend WebSocket.

Acceptance:

- Backend controls question flow.
- Frontend receives `AI_UTTERANCE`, `SESSION_STATE`, `TRANSCRIPT_UPDATE`, `SESSION_END`.
- Mic is disabled during AI_SPEAKING.

## Phase 3 — Audio recording and upload

Tasks:

- Implement MediaRecorder hook.
- Send base64 audio chunks to backend.
- Buffer chunks in SessionManager.
- On `USER_SPEECH_END`, pass bytes to STT provider.

Acceptance:

- User can record audio and submit.
- Backend receives non-empty audio bytes.
- Mock STT creates user transcript.

## Phase 4 — Provider integration

Tasks:

- Add real STT adapter.
- Add real TTS adapter.
- Add optional LLM adapter.
- Keep all providers swappable through env variables.

Acceptance:

- App still works in mock mode with no API keys.
- Real mode can be enabled from `.env`.

## Phase 5 — Metrics and report

Tasks:

- Compute rough WPM using transcript word count and recording duration.
- Estimate answer length quality.
- Display live/session metrics.
- Show final summary.

Acceptance:

- `METRICS_UPDATE` appears after each user answer.
- `SESSION_END` includes summary.
