# OneSpeak AI Speaking Practice MVP

OneSpeak is a minimal IELTS Part 1 speaking practice demo with a backend-owned DashScope Realtime integration.

The MVP flow is intentionally deterministic:

- Landing page for selecting the fixed IELTS Part 1 practice.
- AI examiner asks one question at a time.
- User answers by recording audio and clicking Submit.
- AI does not listen while it is speaking.
- Backend chooses the fixed IELTS questions and controls turn boundaries.
- End after four questions or the 5-minute session limit, then play the fixed ending.

## Realtime model path

- Backend connects to `qwen3.5-omni-flash-realtime` at DashScope Realtime WebSocket.
- Browser microphone audio is captured as 16 kHz mono signed 16-bit PCM and proxied through the app WebSocket.
- Qwen audio output is streamed back as 24 kHz mono signed 16-bit PCM chunks.
- Qwen built-in input transcription uses `qwen3-asr-flash-realtime`; there is no separate STT/TTS provider in the active path.
- Missing or invalid `DASHSCOPE_API_KEY` is surfaced to the frontend as an `ERROR` event.

## Included directories

- `docs/` — architecture and engineering plan.
- `backend/` — FastAPI WebSocket proxy and Qwen realtime session manager.
- `frontend/` — React/Vite app, PCM recorder, and PCM playback queue.
- `shared/` — shared TypeScript event contracts.
- `reference/` — UI images and previous architecture document, if available.

## Local startup

Create `backend/.env` with:

```bash
DASHSCOPE_API_KEY=your_dashscope_key
QWEN_OMNI_MODEL=qwen3.5-omni-flash-realtime
QWEN_OMNI_VOICE=Tina
AUDIO_FLOW_LOG_EVERY_N=10
```

Single-port public startup:

```bash
cd frontend
corepack enable
pnpm install
pnpm build

cd ../backend
uv sync
uv run python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Expose the single local port with Cloudflare Tunnel:

```bash
cloudflared tunnel --url http://localhost:8000
```

FastAPI serves the Vite build from `frontend/dist`, keeps the app WebSocket at
`/ws/session/{session_id}`, and keeps avatar videos at `/assets/idle.mp4` and
`/assets/speaking.mp4`.

Split-port development is still supported:

```bash
cd backend
uv sync
uv run python -m uvicorn app.main:app --port 8000
```

```bash
cd frontend
corepack enable
pnpm install
pnpm dev
```

For split-port development only, set `VITE_WS_BASE_URL` and
`VITE_ASSET_BASE_URL` if the frontend cannot infer the backend URL. The
single-port build defaults to the current page origin and does not need those
variables.

## Verification

Backend:

```bash
cd backend
uv run python -m unittest discover -s tests
uv run python -m compileall app
```

Frontend:

```bash
cd frontend
pnpm test:audio
pnpm build
```

## Audio flow debugging

When diagnosing long-answer failures, watch the backend console while reproducing the issue. The backend logs audio counters without recording or printing audio payloads:

- `audio_recording_started`
- `audio_chunk_uploaded`
- `audio_upload_failed`
- `audio_submit_received`
- `audio_commit_start`
- `audio_transcription_completed`
- `audio_transcription_failed`
- `qwen_ws_send_closed`
- `qwen_ws_recv_closed`

`AUDIO_FLOW_LOG_EVERY_N` controls how often successful audio chunks are logged. Set it to `1` for every chunk while debugging.
