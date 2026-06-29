import { useEffect, useMemo, useRef, useState } from "react";
import AvatarPanel from "../components/AvatarPanel";
import TranscriptPanel, { TranscriptItem } from "../components/TranscriptPanel";
import MetricsPanel from "../components/MetricsPanel";
import MicRecorder from "../components/MicRecorder";
import SessionTimer from "../components/SessionTimer";
import UserVideoPreview from "../components/UserVideoPreview";
import { PcmAudioPlayer } from "../audio/PcmAudioPlayer";
import { useSessionSocket } from "../state/useSessionSocket";
import { ClientEvent, ServerEvent } from "../types/ws";
import { DEFAULT_TOPIC_ID, SESSION_TIME_LIMIT_SEC } from "../../../shared/constants";
import { useAvatarState } from "../features/avatar/useAvatarState";

type Props = {
  onExit: () => void;
};

export default function PracticePage({ onExit }: Props) {
  const sessionId = useMemo(() => crypto.randomUUID(), []);
  const sendRef = useRef<(event: ClientEvent) => boolean>(() => false);
  const startedRef = useRef(false);
  const playbackRef = useRef<PcmAudioPlayer | null>(null);
  const currentUtteranceIdRef = useRef<string | null>(null);
  const [sessionState, setSessionState] = useState("INIT");
  const [statusMessage, setStatusMessage] = useState("Connecting to the examiner.");
  const [micEnabled, setMicEnabled] = useState(false);
  const [currentQuestion, setCurrentQuestion] = useState("");
  const [transcript, setTranscript] = useState<TranscriptItem[]>([]);
  const [metrics, setMetrics] = useState<Record<string, unknown> | null>(null);
  const [summary, setSummary] = useState<Record<string, unknown> | null>(null);
  const [startedAtMs, setStartedAtMs] = useState<number | null>(null);
  const [remainingSec, setRemainingSec] = useState(SESSION_TIME_LIMIT_SEC);
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [analyserNode, setAnalyserNode] = useState<AnalyserNode | null>(null);

  const { connect, disconnect, send, connected, getBufferedAmount } = useSessionSocket(sessionId, handleServerEvent);

  sendRef.current = send;

  function getPlayback() {
    if (!playbackRef.current) {
      playbackRef.current = new PcmAudioPlayer();
      playbackRef.current.setContextReadyCallback(setAnalyserNode);
    }
    return playbackRef.current;
  }

  function stopPlayback() {
    playbackRef.current?.stop();
    currentUtteranceIdRef.current = null;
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
        currentUtteranceIdRef.current = event.utteranceId;
        getPlayback().reset();
        break;
      case "AI_AUDIO_CHUNK":
        if (event.utteranceId !== currentUtteranceIdRef.current) return;
        getPlayback().enqueue(event.audioBase64, event.sampleRate);
        break;
      case "AI_UTTERANCE_DONE":
        if (event.utteranceId !== currentUtteranceIdRef.current) return;
        getPlayback().markStreamDone(() => {
          sendRef.current({ type: "CLIENT_AUDIO_PLAYBACK_ENDED", utteranceId: event.utteranceId });
        });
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
        setRemainingSec(getRemainingSecondsFromSummary(event.summary));
        setSessionState("SESSION_END");
        setStatusMessage(getSessionEndMessage(event.summary));
        break;
      case "ERROR":
        setStatusMessage(event.message);
        console.warn(event.message);
        break;
    }
  }

  function getRemainingSecondsFromSummary(summary: Record<string, unknown>) {
    const durationSec = summary.durationSec;
    if (typeof durationSec !== "number") return remainingSec;
    return Math.max(0, SESSION_TIME_LIMIT_SEC - durationSec);
  }

  function getSessionEndMessage(summary: Record<string, unknown>) {
    const reason = typeof summary.reason === "string" ? summary.reason : "";
    if (reason && !["ending_played", "client_requested", "user_clicked_end"].includes(reason)) {
      return `Session ended early: ${reason}.`;
    }
    return "Session complete. Review your transcript and feedback.";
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

  const avatarState = useAvatarState(sessionState, metrics);
  const canUseMic = micEnabled && !summary;

  return (
    <main className="practice">
      <header className="practice-header">
        <div className="brand-lockup practice-brand-lockup">
          <div className="logo-mark" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
          </div>
          <div className="brand">AI For Say Something 「智」為學說</div>
        </div>
        <div className="practice-divider" aria-hidden="true" />
        <h1>IELTS Part 1</h1>
        <SessionTimer active={Boolean(startedAtMs && !summary)} remainingSec={remainingSec} />
      </header>

      <section className={`practice-shell ${transcriptOpen ? "" : "transcript-hidden"}`}>
        <section className="practice-top-grid">
          <AvatarPanel avatarState={avatarState} analyserNode={analyserNode}>
            {cameraEnabled && (
              <UserVideoPreview onCameraUnavailable={() => setCameraEnabled(false)} />
            )}
            <MicRecorder
              disabled={!canUseMic}
              cameraEnabled={cameraEnabled}
              getSocketBufferedAmount={getBufferedAmount}
              onExit={handleExit}
              onRecordingStarted={() => send({ type: "USER_RECORDING_STARTED" })}
              onChunk={(chunk) => send(chunk)}
              onSubmit={() => send({ type: "USER_SPEECH_END" })}
              onToggleCamera={() => setCameraEnabled((value) => !value)}
              onToggleTranscript={() => setTranscriptOpen((value) => !value)}
              transcriptOpen={transcriptOpen}
            />
          </AvatarPanel>

          <aside className="evaluation-column">
            <MetricsPanel metrics={metrics} summary={summary} />
            <p className="practice-status">{statusMessage}</p>
          </aside>
        </section>

        {transcriptOpen && <TranscriptPanel items={transcript} />}
      </section>
    </main>
  );
}
