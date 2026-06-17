# AI Speaking Practice MVP — Codex Handoff Pack

This handoff pack describes and scaffolds a minimal IELTS Part 1 AI speaking practice demo.

The goal is **not** to use OAC. Build a simpler MVP from scratch:

- Landing page for selecting the fixed IELTS Part 1 practice.
- Practice page similar to the provided UI references.
- AI examiner asks one question at a time.
- User answers by recording audio and clicking Submit.
- AI does not listen while it is speaking.
- User webcam video is displayed locally only and is not sent to the LLM.
- Avatar video generation is skipped. Use a 3D avatar with idle/speaking animation states only.
- End after 5 minutes; after the user finishes the current answer, send a fixed ending.

## Recommended implementation approach

1. Build UI with mocked backend events.
2. Build FastAPI WebSocket session manager and fixed IELTS question flow.
3. Add browser audio recording and audio submit.
4. Add model adapters behind interfaces. Start with mocks, then add Qwen3-Omni / STT / TTS integration.
5. Add transcript, timers, and basic fluency metrics.

## Included directories

- `docs/` — architecture and engineering plan.
- `backend/` — FastAPI skeleton.
- `frontend/` — React/Vite skeleton.
- `shared/` — shared TypeScript event contracts.
- `reference/` — UI images and previous architecture document, if available.

## Quick local startup target

Backend:

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Frontend:

```bash
cd frontend
npm install
npm run dev
```

The first working milestone can use mock AI and mock TTS. Do not block UI/state-machine implementation on provider integration.
