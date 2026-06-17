import { Check, LogOut, MessageSquareText, Pause, Video, VideoOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { downsampleTo16Khz, floatToPcm16Base64, PCM_MIME_TYPE } from "../audio/pcm";
import { ClientEvent } from "../types/ws";

type Props = {
  disabled: boolean;
  onRecordingStarted: () => void;
  onChunk: (event: Extract<ClientEvent, { type: "USER_AUDIO_CHUNK" }>) => void;
  onSubmit: () => void;
  onExit: () => void;
  onToggleCamera: () => void;
  onToggleTranscript: () => void;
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
  cameraEnabled,
  transcriptOpen,
}: Props) {
  const streamRef = useRef<MediaStream | null>(null);
  const graphRef = useRef<RecorderGraph | null>(null);
  const recordingRef = useRef(false);
  const pausedRef = useRef(false);
  const autoStartAttemptedRef = useRef(false);
  const chunkIdRef = useRef(0);
  const [recording, setRecording] = useState(false);
  const [paused, setPaused] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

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
        onChunk({
          type: "USER_AUDIO_CHUNK",
          chunkId: chunkIdRef.current++,
          mimeType: PCM_MIME_TYPE,
          dataBase64: floatToPcm16Base64(pcm16),
        });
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
    cleanupStream();
    stopRecordingState();
    onSubmit();
  }

  useEffect(() => {
    if (disabled) {
      autoStartAttemptedRef.current = false;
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
        <button className="control-primary" disabled={disabled || !recording || submitting} onClick={togglePause}>
          <Pause size={18} />
          {paused ? "Resume" : "Pause"}
        </button>
        <button className="control-submit" disabled={disabled || !recording || submitting} onClick={submitAnswer}>
          <Check size={19} />
          {submitting ? "Submitting" : "Submit"}
        </button>
        <button
          aria-label={cameraEnabled ? "Turn camera off" : "Turn camera on"}
          aria-pressed={cameraEnabled}
          className="control-camera"
          onClick={onToggleCamera}
          type="button"
        >
          {cameraEnabled ? <Video size={20} /> : <VideoOff size={20} />}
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
        <button className="control-exit" onClick={onExit} type="button">
          <LogOut size={18} />
          Exit
        </button>
      </div>
    </section>
  );
}
