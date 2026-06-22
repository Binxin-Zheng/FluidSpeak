import { Check, LogOut, MessageSquareText, Mic, MicOff, Video, VideoOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  concatFloat32Arrays,
  downsampleTo16Khz,
  floatToPcm16Base64,
  INPUT_SAMPLE_RATE,
  PCM_MIME_TYPE,
} from "../audio/pcm";
import { ClientEvent } from "../types/ws";

const TARGET_AUDIO_CHUNK_MS = 250;
const TARGET_AUDIO_CHUNK_SAMPLES = Math.floor((INPUT_SAMPLE_RATE * TARGET_AUDIO_CHUNK_MS) / 1000);
const MAX_SOCKET_BUFFERED_BYTES = 1_000_000;

type Props = {
  disabled: boolean;
  onRecordingStarted: () => void;
  onChunk: (event: Extract<ClientEvent, { type: "USER_AUDIO_CHUNK" }>) => boolean;
  onSubmit: () => boolean;
  onExit: () => void;
  onToggleCamera: () => void;
  onToggleTranscript: () => void;
  getSocketBufferedAmount: () => number;
  cameraEnabled: boolean;
  transcriptOpen: boolean;
};

type RecorderGraph = {
  context: AudioContext;
  source: MediaStreamAudioSourceNode;
  processor: ScriptProcessorNode;
  silence: GainNode;
};

export default function MicRecorder({
  disabled,
  onRecordingStarted,
  onChunk,
  onSubmit,
  onExit,
  onToggleCamera,
  onToggleTranscript,
  getSocketBufferedAmount,
  cameraEnabled,
  transcriptOpen,
}: Props) {
  const streamRef = useRef<MediaStream | null>(null);
  const graphRef = useRef<RecorderGraph | null>(null);
  const recordingRef = useRef(false);
  const pausedRef = useRef(false);
  const autoStartAttemptedRef = useRef(false);
  const chunkIdRef = useRef(0);
  const pendingSampleChunksRef = useRef<Float32Array[]>([]);
  const pendingSampleCountRef = useRef(0);
  const [recording, setRecording] = useState(false);
  const [paused, setPaused] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const voiceActive = recording && !paused && !disabled && !submitting;
  const turnTitle = disabled
    ? "AI speaking"
    : paused
      ? "Paused"
      : recording
        ? "Your turn — speak now"
        : "Your turn";
  const turnDetail = disabled
    ? "Listen to the examiner"
    : paused
      ? "Tap mic to resume"
      : recording
        ? "Recording is on"
        : "Microphone ready";
  const voiceButtonLabel = disabled
    ? "Microphone locked while AI is speaking"
    : paused
      ? "Resume recording"
      : "Pause recording";

  function cleanupStream() {
    const graph = graphRef.current;
    if (graph) {
      graph.processor.onaudioprocess = null;
      graph.source.disconnect();
      graph.processor.disconnect();
      graph.silence.disconnect();
      void graph.context.close();
      graphRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    resetPendingAudio();
  }

  function stopRecordingState() {
    recordingRef.current = false;
    pausedRef.current = false;
    setRecording(false);
    setPaused(false);
    setSubmitting(false);
  }

  async function startRecording() {
    if (disabled || recording || submitting) return;

    try {
      setErrorMessage("");
      chunkIdRef.current = 0;
      resetPendingAudio();

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      const context = new AudioContext();
      const source = context.createMediaStreamSource(stream);
      const processor = context.createScriptProcessor(4096, 1, 1);
      const silence = context.createGain();

      silence.gain.value = 0;
      source.connect(processor);
      processor.connect(silence);
      silence.connect(context.destination);

      processor.onaudioprocess = (event) => {
        if (!recordingRef.current || pausedRef.current || submitting) return;
        const input = event.inputBuffer.getChannelData(0);
        const pcm16 = downsampleTo16Khz(input, context.sampleRate);
        if (pcm16.length === 0) return;
        queueSamples(pcm16);
      };

      streamRef.current = stream;
      graphRef.current = { context, source, processor, silence };
      recordingRef.current = true;
      pausedRef.current = false;
      onRecordingStarted();
      await context.resume();
      setRecording(true);
    } catch (error) {
      cleanupStream();
      stopRecordingState();
      setErrorMessage(error instanceof Error ? error.message : "Microphone permission was not granted.");
    }
  }

  function togglePause() {
    if (!recording || submitting) return;
    pausedRef.current = !pausedRef.current;
    setPaused(pausedRef.current);
  }

  function submitAnswer() {
    if (!recording || submitting) return;
    setSubmitting(true);
    const flushed = flushPendingAudio({ ignoreBackpressure: true });
    cleanupStream();
    stopRecordingState();
    if (flushed) {
      onSubmit();
    }
  }

  function resetPendingAudio() {
    pendingSampleChunksRef.current = [];
    pendingSampleCountRef.current = 0;
  }

  function queueSamples(samples: Float32Array) {
    pendingSampleChunksRef.current.push(samples);
    pendingSampleCountRef.current += samples.length;

    if (pendingSampleCountRef.current >= TARGET_AUDIO_CHUNK_SAMPLES) {
      flushPendingAudio();
    }
  }

  function flushPendingAudio(options: { ignoreBackpressure?: boolean } = {}) {
    const totalLength = pendingSampleCountRef.current;
    if (totalLength === 0) return true;

    if (!options.ignoreBackpressure && getSocketBufferedAmount() > MAX_SOCKET_BUFFERED_BYTES) {
      pausedRef.current = true;
      setPaused(true);
      setErrorMessage("Connection is catching up. Recording paused; resume in a moment.");
      return false;
    }

    const samples = concatFloat32Arrays(pendingSampleChunksRef.current, totalLength);
    const sent = onChunk({
      type: "USER_AUDIO_CHUNK",
      chunkId: chunkIdRef.current++,
      mimeType: PCM_MIME_TYPE,
      dataBase64: floatToPcm16Base64(samples),
    });

    if (sent) {
      resetPendingAudio();
    } else {
      chunkIdRef.current -= 1;
      pausedRef.current = true;
      setPaused(true);
      setErrorMessage("Connection lost. Recording paused.");
    }

    return sent;
  }

  useEffect(() => {
    if (disabled) {
      autoStartAttemptedRef.current = false;
      if (recordingRef.current) {
        cleanupStream();
        stopRecordingState();
      }
      return;
    }
    if (autoStartAttemptedRef.current || recordingRef.current || submitting) return;

    autoStartAttemptedRef.current = true;
    void startRecording();
  }, [disabled, submitting]);

  useEffect(() => {
    return () => {
      cleanupStream();
      stopRecordingState();
    };
  }, []);

  return (
    <section className={`panel recorder ${cameraEnabled ? "camera-on" : "camera-off"}`}>
      <div className="panel-heading">
        <h2>Your Answer</h2>
        <span>{recording ? "Recording" : disabled ? "Locked" : "Ready"}</span>
      </div>
      <p className="hint">
        {disabled
          ? "Microphone locked. Wait for the examiner to finish."
          : "Listening now. Pause if you need to think, then submit."}
      </p>
      {errorMessage && <p className="error-text">{errorMessage}</p>}
      <div className="controls">
        <div className={`control-turn ${voiceActive ? "active" : "inactive"}`}>
          <button
            aria-label={voiceButtonLabel}
            aria-pressed={voiceActive}
            className="voice-toggle"
            disabled={disabled || !recording || submitting}
            onClick={togglePause}
            type="button"
          >
            {voiceActive ? <Mic size={32} /> : <MicOff size={30} />}
          </button>
          <div className="turn-copy">
            <strong>{turnTitle}</strong>
            <span><i aria-hidden="true" />{turnDetail}</span>
          </div>
          <div className={`voice-wave ${voiceActive ? "active" : "inactive"}`} aria-hidden="true">
            {Array.from({ length: 15 }, (_, index) => (
              <span key={index} />
            ))}
          </div>
        </div>
        <button className="control-submit" disabled={disabled || !recording || submitting} onClick={submitAnswer}>
          <Check size={19} />
          {submitting ? "Submitting" : "Submit"}
        </button>
        <button
          aria-controls="practice-transcript"
          aria-pressed={transcriptOpen}
          className="control-secondary"
          onClick={onToggleTranscript}
          type="button"
        >
          <MessageSquareText size={18} />
          Transcript
        </button>
        <button
          aria-label={cameraEnabled ? "Turn camera off" : "Turn camera on"}
          aria-pressed={cameraEnabled}
          className="control-camera"
          onClick={onToggleCamera}
          type="button"
        >
          {cameraEnabled ? <Video size={20} /> : <VideoOff size={20} />}
          Camera
        </button>
        <button className="control-exit" onClick={onExit} type="button">
          <LogOut size={18} />
          Exit
        </button>
      </div>
    </section>
  );
}
