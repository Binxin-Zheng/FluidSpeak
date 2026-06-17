# Session State Machine

## States

```text
INIT
  → AI_PREPARING
  → AI_SPEAKING
  → WAIT_USER
  → USER_RECORDING
  → PROCESSING_USER_AUDIO
  → AI_PREPARING
  → AI_SPEAKING
  → ...
  → SESSION_END
```

## State meanings

| State | Owner | Meaning |
|---|---|---|
| INIT | backend | Session object created but not started. |
| AI_PREPARING | backend | Backend is preparing text/audio for the AI examiner. |
| AI_SPEAKING | frontend/backend | AI question or ending is being played. Mic disabled. |
| WAIT_USER | frontend/backend | User may start or continue recording. |
| USER_RECORDING | frontend | User microphone is active. |
| PROCESSING_USER_AUDIO | backend | Backend is transcribing/analyzing the submitted answer. |
| SESSION_END | backend | No more interaction. Show summary. |

## Transition rules

- `START_SESSION` can only move INIT → AI_PREPARING.
- While in AI_SPEAKING, backend must ignore user audio chunks.
- Frontend should display “Listening disabled while examiner is speaking.” during AI_SPEAKING.
- User answer processing begins only after `USER_SPEECH_END`.
- If `now - started_at >= 300 seconds`, backend sets `end_requested = true`.
- If end is requested, backend sends fixed ending after the current answer is processed.
- If all questions are completed, backend sends fixed ending.

## Fixed ending

“Thank you. That is the end of this speaking practice. You did well completing the Part 1 questions. You can review your transcript and feedback now.”
