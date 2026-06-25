# HeyGen LiveAvatar Lite — Verified API Notes

Sources verified: 2026-06-25

- https://docs.liveavatar.com/docs/getting-started
- https://docs.liveavatar.com/reference/create_session_token_v1_sessions_token_post
- https://docs.liveavatar.com/docs/configuring-custom-mode
- https://docs.liveavatar.com/docs/custom-mode-life-cycle
- https://github.com/heygen-com/liveavatar-starter-livekit-agent-python
- https://www.npmjs.com/package/@heygen/liveavatar-web-sdk

---

## Session Creation

**Endpoint:** `POST https://api.liveavatar.com/v1/sessions/token`

**Authentication:** `X-API-KEY: <HEYGEN_LIVEAVATAR_API_KEY>` header — never expose to frontend.

**Request body (Lite mode):**
```json
{
  "avatar_id": "<HEYGEN_LIVEAVATAR_AVATAR_ID>",
  "mode": "LITE",
  "avatar_persona": {
    "voice_id": null,
    "language": "en"
  }
}
```

**Response:**
```json
{
  "session_id": "...",
  "session_token": "...",
  "realtime_endpoint": "wss://...",
  "livekit_url": "wss://..."
}
```

> The exact field names in the response must be verified against the live API. The `session_token` is the browser-safe token for `@heygen/liveavatar-web-sdk`. The `livekit_url` (if returned) is the LiveKit room URL the backend publisher should connect to.

---

## Token Flow

There are two participants in the LiveKit room:

| Role | Who | Token source |
|---|---|---|
| Avatar viewer (frontend) | Browser | `session_token` from HeyGen session creation response |
| Audio publisher (backend) | FastAPI background task | Self-signed with `LIVEKIT_API_KEY` + `LIVEKIT_API_SECRET` for the room name from the session creation response |

The backend does **not** receive a pre-made publisher token from HeyGen. It signs its own using the livekit-api Python SDK:
```python
from livekit.api import AccessToken, VideoGrants
token = (
    AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET)
    .with_grants(VideoGrants(room_join=True, room=room_name))
    .with_identity("qwen-tts-publisher")
    .to_jwt()
)
```

---

## Audio Mechanism (Lite Mode)

- LiveAvatar Lite uses **LiveKit WebRTC** as its transport — there is no HTTP or WebSocket audio upload endpoint.
- The backend publishes audio as a `LocalAudioTrack` using the `livekit` Python SDK.
- HeyGen's avatar service subscribes to this track inside the LiveKit room and renders lip sync from it.
- The `@heygen/liveavatar-web-sdk` frontend SDK subscribes to the avatar's video+audio output track from the same room.

---

## Audio Format (Qwen → LiveKit)

| Property | Qwen output | LiveKit AudioSource | Action needed |
|---|---|---|---|
| Codec | PCM16 (raw) | PCM16 via `AudioFrame` | None — direct forward |
| Sample rate | 24 000 Hz | Configurable | None — match exactly |
| Channels | Mono (1) | Configurable | None — match exactly |
| Container | base64-encoded bytes | `bytes` via `AudioFrame.data` | `base64.b64decode()` only |
| LiveKit → network | — | Opus (encoded internally) | Handled by SDK |

**No resampling or codec conversion is required.** The livekit Python SDK accepts raw PCM16 frames and internally encodes to Opus for WebRTC transport.

`AudioFrame` construction:
```python
frame = rtc.AudioFrame(
    data=pcm_bytes,           # raw bytes, not base64
    sample_rate=24000,
    num_channels=1,
    samples_per_channel=len(pcm_bytes) // 2,  # 2 bytes per sample (int16)
)
```

---

## Frontend SDK

**Package:** `@heygen/liveavatar-web-sdk` v0.0.18 (recommended, actively maintained)  
**Deprecated:** `@heygen/streaming-avatar` (WebSocket-based, PCM16 only, not Lite mode)

**Verified from installed SDK TypeScript declarations:**

```ts
import { LiveAvatarSession, SessionEvent, AgentEventsEnum } from "@heygen/liveavatar-web-sdk";

// Constructor takes token string directly (NOT an object)
const session = new LiveAvatarSession(sessionToken);
await session.start();

// Stream ready — fires with NO argument; use session.attach() to wire the track
session.on(SessionEvent.SESSION_STREAM_READY, () => {
  session.attach(videoElement);   // wires remote WebRTC track to <video>
});

session.on(AgentEventsEnum.AVATAR_SPEAK_STARTED, () => { /* avatar speaking */ });
session.on(AgentEventsEnum.AVATAR_SPEAK_ENDED,   () => { /* avatar stopped */ });
session.on(SessionEvent.SESSION_DISCONNECTED, (reason) => { /* handle */ });

await session.stop();
```

**Resolved enum values:**
| Enum | Value (string) |
|---|---|
| `SessionEvent.SESSION_STREAM_READY` | `"session.stream_ready"` |
| `SessionEvent.SESSION_DISCONNECTED` | `"session.disconnected"` |
| `AgentEventsEnum.AVATAR_SPEAK_STARTED` | `"avatar.speak_started"` |
| `AgentEventsEnum.AVATAR_SPEAK_ENDED` | `"avatar.speak_ended"` |

---

## Backend Python SDKs

```
livekit          — rtc.Room, rtc.LocalAudioTrack, rtc.AudioSource, rtc.AudioFrame
livekit-api      — AccessToken, VideoGrants (for self-signing publisher tokens)
```

Official Python starter: https://github.com/heygen-com/liveavatar-starter-livekit-agent-python

---

## Pricing

1 credit = 1 minute of avatar streaming (≈ $0.10/min at standard rates).  
Test runs should be kept short (< 30 s each) to minimise cost during prototyping.

---

## Known Unknowns (verify during implementation)

1. Exact JSON field names in the session creation response (especially `livekit_url` and `room_name`).
2. Exact event names emitted by `@heygen/liveavatar-web-sdk` (check TypeScript types after install).
3. Whether the session creation response includes a `room_name` string or only a full `livekit_url` (needed for the backend to self-sign its publisher token).
4. Whether `avatar_persona.voice_id: null` is the correct way to suppress HeyGen's own TTS in Lite mode, or if another field controls this.
