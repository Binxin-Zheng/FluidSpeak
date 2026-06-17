# Implementation Notes for Codex

## Keep it simple

Use mocks until the flow is stable. The highest-risk parts are usually audio browser permissions and provider API formats, not the state machine.

## Avoid coupling

- Frontend should not decide which question comes next.
- Backend should not care how the avatar is rendered.
- LLM should not decide session state.
- Provider adapters should not leak provider-specific response shapes into SessionManager.

## Audio strategy

Start with `MediaRecorder` and `audio/webm;codecs=opus` where supported. Store chunks as base64 JSON for MVP simplicity. Move to binary frames later if needed.

## Avatar strategy

MVP AvatarPanel can be implemented as:

- CSS/Canvas placeholder first.
- Later Three.js model loading.
- Required prop: `state: "idle" | "speaking"`.

Do not block the app on finding a production 3D asset.

## Timer logic

Backend should be source of truth for session time. Frontend can show a local timer for display but backend decides when to end.

## Ending logic

When time limit is reached:

- If AI is speaking, finish AI speech and allow current user answer only if already waiting/recording.
- If waiting for user, user can submit current answer.
- After processing current answer, send fixed ending and `SESSION_END`.
