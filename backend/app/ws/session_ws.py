from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.core.session_manager import SessionManager

router = APIRouter()


@router.websocket("/ws/session/{session_id}")
async def session_ws(websocket: WebSocket, session_id: str):
    await websocket.accept()
    qwen_client_factory = getattr(websocket.scope["app"].state, "qwen_client_factory", None)
    manager = SessionManager(
        session_id=session_id,
        websocket=websocket,
        qwen_client_factory=qwen_client_factory,
    )
    try:
        await manager.run()
    except WebSocketDisconnect:
        await manager.close(reason="client_disconnected")
