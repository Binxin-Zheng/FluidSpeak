import logging
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from dotenv import load_dotenv

logging.basicConfig(
    level=logging.INFO,
    format="%(levelname)s %(name)s: %(message)s",
)

from app.ws.session_ws import router as ws_router
from app.routers.liveavatar_test import router as liveavatar_router

load_dotenv(Path(__file__).resolve().parents[2] / ".env")

ASSETS_DIR = Path(__file__).resolve().parents[1] / "assets"

app = FastAPI(title="AI Speaking Practice MVP")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/assets", StaticFiles(directory=ASSETS_DIR), name="assets")
app.include_router(ws_router)
app.include_router(liveavatar_router, prefix="/api/liveavatar-test", tags=["liveavatar-test"])


@app.get("/health")
async def health():
    return {"status": "ok"}
