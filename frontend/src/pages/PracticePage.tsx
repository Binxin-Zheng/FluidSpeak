import { useEffect, useMemo, useRef, useState } from "react";
import AvatarPanel from "../components/AvatarPanel";
import QuestionPanel from "../components/QuestionPanel";
import TranscriptPanel, { TranscriptItem } from "../components/TranscriptPanel";
import MetricsPanel from "../components/MetricsPanel";
import MicRecorder from "../components/MicRecorder";
import SessionTimer from "../components/SessionTimer";
import { useSessionSocket } from "../state/useSessionSocket";
import { ClientEvent, ServerEvent } from "../types/ws";
import { DEFAULT_TOPIC_ID, SESSION_TIME_LIMIT_SEC } from "../../../shared/constants";

type Props = {
  onExit: () => void;
};

type PlaybackSession = {
  audio: HTMLAudioElement | null;
  done: boolean;
  timerId: number | null;
  utterance: SpeechSynthesisUtterance | null;
};

function getAudioSource(event: Extract<ServerEvent, { type: "AI_UTTERANCE" }>) {
  if (event.audioUrl) return event.audioUrl;
  if (!event.audioBase64) return null;
  const mimeType = event.audioMimeType ?? "audio/mpeg";
  return `data:${mimeType};base64,${event.audioBase64}`;
}

function formatConnectionLabel(status: string) {
  if (status === "connected") return "Network stable";
  if (status === "connecting") return "Connecting";
  if (status === "error") return "Connection issue";
  return "Offline";
}

export default function PracticePage({ onExit }: Props) {
  const sessionId = useMemo(() => crypto.randomUUID(), []);
  const sendRef = useRef<(event: ClientEvent) => void>(() => undefined);
  const startedRef = useRef(false);
  const playbackRef = useRef<PlaybackSession | null>(null);
  const [sessionState, setSessionState] = useState("INIT");
  const [statusMessage, setStatusMessage] = useState("Connecting to the examiner.");
  const [micEnabled, setMicEnabled] = useState(false);
  const [currentQuestion, setCurrentQuestion] = useState("");
  const [transcript, setTranscript] = useState<TranscriptItem[]>([]);
  const [metrics, setMetrics] = useState<Record<string, unknown> | null>(null);
  const [summary, setSummary] = useState<Record<string, unknown> | null>(null);
  const [startedAtMs, setStartedAtMs] = useState<number | null>(null);
  const [remainingSec, setRemainingSec] = useState(SESSION_TIME_LIMIT_SEC);

  const { connect, disconnect, send, connected, connectionStatus } = useSessionSocket(sessionId, handleServerEvent);

  sendRef.current = send;

  function stopPlayback() {
    const session = playbackRef.current;
    if (!session) return;
    session.done = true;
    if (session.timerId !== null) {
      window.clearTimeout(session.timerId);
    }
    if (session.audio) {
      session.audio.onended = null;
      session.audio.onerror = null;
      session.audio.pause();
      session.audio.src = "";
    }
    if (session.utterance && "speechSynthesis" in window) {
      session.utterance.onend = null;
      session.utterance.onerror = null;
      window.speechSynthesis.cancel();
    }
    playbackRef.current = null;
  }

  function playAiUtterance(event: Extract<ServerEvent, { type: "AI_UTTERANCE" }>) {
    stopPlayback();

    const durationMs = Math.max(900, event.durationMsEstimate ?? 1800);
    const playback: PlaybackSession = {
      audio: null,
      done: false,
      timerId: null,
      utterance: null,
    };
    playbackRef.current = playback;
    const startedAt = Date.now();

    const completePlayback = () => {
      if (playback.done) return;
      playback.done = true;
      if (playback.timerId !== null) {
        window.clearTimeout(playback.timerId);
      }
      playbackRef.current = null;
      sendRef.current({ type: "CLIENT_AUDIO_PLAYBACK_ENDED", utteranceId: event.utteranceId });
    };

    const finish = () => {
      if (playback.done) return;
      const remainingMs = durationMs - (Date.now() - startedAt);
      if (remainingMs > 0) {
        if (playback.timerId !== null) {
          window.clearTimeout(playback.timerId);
        }
        playback.timerId = window.setTimeout(finish, remainingMs);
        return;
      }
      completePlayback();
    };

    playback.timerId = window.setTimeout(completePlayback, durationMs + 1500);

    const audioSource = getAudioSource(event);
    if (audioSource) {
      const audio = new Audio(audioSource);
      playback.audio = audio;
      audio.onended = finish;
      audio.onerror = finish;
      void audio.play().catch(() => {
        window.setTimeout(finish, durationMs);
      });
      return;
    }

    if ("speechSynthesis" in window && "SpeechSynthesisUtterance" in window) {
      const utterance = new SpeechSynthesisUtterance(event.text);
      utterance.rate = 0.94;
      utterance.pitch = 1;
      utterance.onend = finish;
      utterance.onerror = finish;
      playback.utterance = utterance;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utterance);
      return;
    }

    globalThis.setTimeout(finish, durationMs);
  }

  function handleServerEvent(event: ServerEvent) {
    switch (event.type) {
      case "SESSION_STATE":
        setSessionState(event.state);
        setMicEnabled(event.micEnabled);
        setStatusMessage(event.message);
        break;
      case "AI_UTTERANCE":
        setCurrentQuestion(event.text);
        playAiUtterance(event);
        break;
      case "TRANSCRIPT_UPDATE":
        setTranscript((prev) => [...prev, event.item]);
        break;
      case "METRICS_UPDATE":
        setMetrics(event.payload);
        break;
      case "SESSION_END":
        setSummary(event.summary);
        setMicEnabled(false);
        setSessionState("SESSION_END");
        setStatusMessage("Session complete. Review your transcript and feedback.");
        break;
      case "ERROR":
        setStatusMessage(event.message);
        console.warn(event.message);
        break;
    }
  }

  useEffect(() => {
    connect();
    return () => {
      stopPlayback();
      disconnect();
    };
  }, [connect, disconnect]);

  useEffect(() => {
    if (!connected || startedRef.current) return;
    startedRef.current = true;
    setStartedAtMs(Date.now());
    send({ type: "START_SESSION", topicId: DEFAULT_TOPIC_ID });
  }, [connected, send]);

  useEffect(() => {
    if (!startedAtMs || summary) return;

    const tick = () => {
      const elapsedSec = Math.floor((Date.now() - startedAtMs) / 1000);
      setRemainingSec(Math.max(0, SESSION_TIME_LIMIT_SEC - elapsedSec));
    };

    tick();
    const timerId = window.setInterval(tick, 500);
    return () => window.clearInterval(timerId);
  }, [startedAtMs, summary]);

  function handleExit() {
    if (connected && !summary) {
      send({ type: "END_SESSION", reason: "user_clicked_end" });
    }
    onExit();
  }

  const avatarState = sessionState === "AI_SPEAKING" ? "speaking" : "idle";
  const canUseMic = micEnabled && !summary;
  const answeredCount = transcript.filter((item) => item.role === "user").length;

  return (
    <main className="practice">
      <header className="practice-header">
        <div>
          <div className="brand">IELTS Practice</div>
          <span>Part 1: Travel</span>
        </div>
        <SessionTimer active={Boolean(startedAtMs && !summary)} remainingSec={remainingSec} />
        <div className={`network-status ${connectionStatus}`}>
          <span className="status-dot" />
          {formatConnectionLabel(connectionStatus)}
        </div>
        <button className="ghost-button" onClick={handleExit}>Exit</button>
      </header>

      <section className="practice-grid">
        <div className="main-column">
          <AvatarPanel state={avatarState} />
          <TranscriptPanel items={transcript} />
        </div>

        <aside className="side-column">
          <QuestionPanel
            answeredCount={answeredCount}
            statusMessage={statusMessage}
            text={currentQuestion}
            state={sessionState}
          />
          <MetricsPanel metrics={metrics} summary={summary} />
          <MicRecorder
            disabled={!canUseMic}
            onRecordingStarted={() => send({ type: "USER_RECORDING_STARTED" })}
            onChunk={(chunk) => send(chunk)}
            onSubmit={() => send({ type: "USER_SPEECH_END" })}
          />
        </aside>
      </section>
    </main>
  );
}
