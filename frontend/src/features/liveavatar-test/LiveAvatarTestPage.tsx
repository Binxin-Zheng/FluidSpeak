import { useEffect, useRef, useState } from "react";
import AvatarVideo from "./AvatarVideo";
import LatencyPanel from "./LatencyPanel";
import { initSession, sendAudioToAvatar, stopSession } from "./liveavatarClient";
import type { MetricsData, SessionData, UIState } from "./types";

const API = import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";

export default function LiveAvatarTestPage({ onExit }: { onExit: () => void }) {
  const [uiState, setUiState] = useState<UIState>("idle");
  const [session, setSession] = useState<SessionData | null>(null);
  const [streamReady, setStreamReady] = useState(false);
  const [metrics, setMetrics] = useState<MetricsData | null>(null);
  const [avatarConnectedAt, setAvatarConnectedAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  function stopPolling() {
    if (pollRef.current != null) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }

  function startPolling(sessionId: string) {
    stopPolling();
    pollRef.current = setInterval(async () => {
      try {
        const res = await fetch(`${API}/api/liveavatar-test/metrics/${sessionId}`);
        if (!res.ok) return;
        const data: MetricsData = await res.json();
        setMetrics(data);
        if (data.pipeline_completed) {
          stopPolling();
          setUiState("completed");
        }
      } catch {
        // silent — polling best-effort
      }
    }, 500);
  }

  useEffect(() => () => stopPolling(), []);

  async function handleCreateSession() {
    setUiState("creating_session");
    setError(null);
    try {
      const res = await fetch(`${API}/api/liveavatar-test/session`, { method: "POST" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail ?? `HTTP ${res.status}`);
      }
      const data = await res.json();
      setSession({
        session_id: data.session_id,
        session_token: data.avatar_connection.session_token,
        livekit_url: data.avatar_connection.livekit_url ?? null,
        created_at_ms: data.created_at_ms,
      });
      // Stay in idle-ish state so user clicks Connect next
      setUiState("idle");
    } catch (err) {
      setError(String(err));
      setUiState("error");
    }
  }

  async function handleConnectAvatar() {
    if (!session) return;
    setError(null);
    try {
      await initSession(session.session_token, {
        onStreamReady: () => {
          const connectedAt = Date.now();
          setStreamReady(true);
          setAvatarConnectedAt(connectedAt);
          setUiState("avatar_connected");
          // Report to backend so latency calculation works
          fetch(`${API}/api/liveavatar-test/metrics/${session.session_id}/avatar-connected`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ avatar_stream_connected_at_ms: connectedAt }),
          }).catch(() => {});
        },
        onAvatarStartTalking: () => setUiState("avatar_speaking"),
        onAvatarStopTalking: () => setUiState("completed"),
        onDisconnected: (reason) => {
          setError(`Avatar disconnected: ${reason}`);
          setUiState("error");
        },
        onError: (err) => {
          setError(err.message);
          setUiState("error");
        },
      });
    } catch (err) {
      setError(String(err));
      setUiState("error");
    }
  }

  async function handleSpeak() {
    if (!session) return;
    setUiState("requesting_qwen_tts");
    setError(null);
    try {
      // Qwen TTS runs synchronously on the backend (~10s). Fetch with no timeout.
      const res = await fetch(`${API}/api/liveavatar-test/speak`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: session.session_id }),
        signal: AbortSignal.timeout(60_000),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail ?? `HTTP ${res.status}`);
      }
      const data = await res.json();
      setUiState("streaming_audio_to_avatar");

      // Poll for latency metrics update (backend already set pipeline_completed=true)
      startPolling(session.session_id);

      // Convert base64 PCM16 → binary string → send to HeyGen via SDK WebSocket
      const binaryStr = atob(data.audio_b64);
      sendAudioToAvatar(binaryStr);
    } catch (err) {
      setError(String(err));
      setUiState("error");
    }
  }

  async function handleClose() {
    stopPolling();
    if (session) {
      await fetch(`${API}/api/liveavatar-test/session/${session.session_id}`, {
        method: "DELETE",
      }).catch(() => {});
    }
    await stopSession();
    setSession(null);
    setStreamReady(false);
    setMetrics(null);
    setAvatarConnectedAt(null);
    setError(null);
    setUiState("idle");
  }

  const hasSession = session != null;
  const canCreateSession = !hasSession || uiState === "error";
  const canConnect = hasSession && uiState === "idle";
  const canSpeak = uiState === "avatar_connected";

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#050505",
        color: "#fff",
        fontFamily: "sans-serif",
        padding: 32,
        display: "flex",
        flexDirection: "column",
        gap: 24,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
        <button onClick={onExit} style={btnStyle("#333")}>
          ← Back
        </button>
        <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>
          LiveAvatar Lite — Pipeline Test
        </h1>
        <span
          style={{
            marginLeft: "auto",
            fontSize: 12,
            padding: "4px 10px",
            borderRadius: 20,
            background: stateColor(uiState),
            color: "#000",
            fontWeight: 600,
          }}
        >
          {uiState.replace(/_/g, " ")}
        </span>
      </div>

      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        <button onClick={handleCreateSession} disabled={!canCreateSession} style={btnStyle("#1a6aff", !canCreateSession)}>
          1. Create Session
        </button>
        <button onClick={handleConnectAvatar} disabled={!canConnect} style={btnStyle("#1a8a3f", !canConnect)}>
          2. Connect Avatar
        </button>
        <button onClick={handleSpeak} disabled={!canSpeak} style={btnStyle("#c47a00", !canSpeak)}>
          3. Speak Test Sentence
        </button>
        {hasSession && (
          <button onClick={handleClose} style={btnStyle("#6b1a1a")}>
            Close Session
          </button>
        )}
      </div>

      {session && (
        <div style={{ fontSize: 12, color: "#666" }}>
          Session ID: <code style={{ color: "#aaa" }}>{session.session_id}</code>
        </div>
      )}

      <div style={{ display: "flex", gap: 24, flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 400px" }}>
          <AvatarVideo streamReady={streamReady} />
        </div>
        <div style={{ flex: "0 0 auto" }}>
          <LatencyPanel metrics={metrics} avatarConnectedAt={avatarConnectedAt} />
        </div>
      </div>

      {error && (
        <div
          style={{
            background: "#1a0505",
            border: "1px solid #6b1a1a",
            borderRadius: 8,
            padding: 16,
            color: "#ff7f7f",
            fontSize: 13,
            fontFamily: "monospace",
          }}
        >
          <strong>Error:</strong> {error}
        </div>
      )}
    </div>
  );
}

function btnStyle(bg: string, disabled?: boolean): React.CSSProperties {
  return {
    padding: "10px 20px",
    background: bg,
    color: "#fff",
    border: "none",
    borderRadius: 8,
    cursor: disabled ? "not-allowed" : "pointer",
    fontWeight: 600,
    fontSize: 14,
    opacity: disabled ? 0.4 : 1,
  };
}

function stateColor(state: UIState): string {
  if (state === "error") return "#ff4444";
  if (state === "completed") return "#44ff88";
  if (state === "avatar_speaking") return "#ffdd44";
  if (state === "idle") return "#555";
  return "#44aaff";
}
