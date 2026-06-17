from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.core.session_manager import SessionManager

router = APIRouter()


@router.websocket("/ws/session/{session_id}")
async def session_ws(websocket: WebSocket, session_id: str):
    await websocket.accept()
    manager = SessionManager(session_id=session_id, websocket=websocket)
    try:
        await manager.run()
    except WebSocketDisconnect:
        await manager.close(reason="client_disconnected")
