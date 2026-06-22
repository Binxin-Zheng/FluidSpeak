import { useCallback, useEffect, useRef, useState } from "react";
import { ClientEvent, ServerEvent } from "../types/ws";

const WS_BASE_URL = import.meta.env.VITE_WS_BASE_URL ?? "ws://127.0.0.1:8000";

export function useSessionSocket(sessionId: string, onEvent: (event: ServerEvent) => void) {
  const wsRef = useRef<WebSocket | null>(null);
  const onEventRef = useRef(onEvent);
  const [connected, setConnected] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<"idle" | "connecting" | "connected" | "closed" | "error">("idle");

  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  const connect = useCallback(() => {
    if (wsRef.current) return;
    setConnectionStatus("connecting");
    const ws = new WebSocket(`${WS_BASE_URL}/ws/session/${sessionId}`);
    ws.onopen = () => {
      if (wsRef.current !== ws) return;
      setConnected(true);
      setConnectionStatus("connected");
    };
    ws.onclose = () => {
      if (wsRef.current !== ws) return;
      setConnected(false);
      setConnectionStatus("closed");
      wsRef.current = null;
    };
    ws.onerror = (err) => {
      if (wsRef.current !== ws) return;
      setConnectionStatus("error");
      console.error("WebSocket error", err);
    };
    ws.onmessage = (message) => {
      if (wsRef.current !== ws) return;
      try {
        onEventRef.current(JSON.parse(message.data) as ServerEvent);
      } catch (err) {
        console.error("Invalid WS message", err, message.data);
      }
    };
    wsRef.current = ws;
  }, [sessionId]);

  const disconnect = useCallback(() => {
    const ws = wsRef.current;
    if (!ws) return;
    wsRef.current = null;
    ws.close();
    setConnected(false);
    setConnectionStatus("closed");
  }, []);

  const send = useCallback((event: ClientEvent) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify(event));
    return true;
  }, []);

  const getBufferedAmount = useCallback(() => wsRef.current?.bufferedAmount ?? 0, []);

  return { connect, disconnect, send, connected, connectionStatus, getBufferedAmount };
}
