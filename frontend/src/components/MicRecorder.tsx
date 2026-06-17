import { useEffect, useRef, useState } from "react";
import { ClientEvent } from "../types/ws";

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onloadend = () => {
      const result = String(reader.result);
      resolve(result.split(",")[1] ?? "");
    };
    reader.readAsDataURL(blob);
  });
}

function getPreferredMimeType() {
  if (MediaRecorder.isTypeSupported("audio/webm;codecs=opus")) {
    return "audio/webm;codecs=opus";
  }
  if (MediaRecorder.isTypeSupported("audio/webm")) {
    return "audio/webm";
  }
  return "";
}

type Props = {
  disabled: boolean;
  onRecordingStarted: () => void;
  onChunk: (event: Extract<ClientEvent, { type: "USER_AUDIO_CHUNK" }>) => void;
  onSubmit: () => void;
};

export default function MicRecorder({ disabled, onRecordingStarted, onChunk, onSubmit }: Props) {
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunkIdRef = useRef(0);
  const pendingChunksRef = useRef<Promise<void>[]>([]);
  const [recording, setRecording] = useState(false);
  const [paused, setPaused] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  function cleanupStream() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    recorderRef.current = null;
  }

  async function flushPendingChunks() {
    const pending = pendingChunksRef.current;
    pendingChunksRef.current = [];
    if (pending.length > 0) {
      await Promise.allSettled(pending);
    }
  }

  async function startRecording() {
    if (disabled || recording || submitting) return;

    try {
      setErrorMessage("");
      chunkIdRef.current = 0;
      pendingChunksRef.current = [];

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = getPreferredMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);

      streamRef.current = stream;
      recorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (!event.data.size) return;
        const chunkPromise = blobToBase64(event.data).then((dataBase64) => {
          onChunk({
            type: "USER_AUDIO_CHUNK",
            chunkId: chunkIdRef.current++,
            mimeType: recorder.mimeType || mimeType || "audio/webm",
            dataBase64,
          });
        });
        pendingChunksRef.current.push(chunkPromise);
      };

      recorder.onstop = async () => {
        await flushPendingChunks();
        cleanupStream();
        setRecording(false);
        setPaused(false);
        setSubmitting(false);
        onSubmit();
      };

      onRecordingStarted();
      recorder.start(1000);
      setRecording(true);
    } catch (error) {
      cleanupStream();
      setRecording(false);
      setPaused(false);
      setSubmitting(false);
      setErrorMessage(error instanceof Error ? error.message : "Microphone permission was not granted.");
    }
  }

  function togglePause() {
    const recorder = recorderRef.current;
    if (!recorder || !recording || submitting) return;

    if (recorder.state === "recording") {
      recorder.pause();
      setPaused(true);
      return;
    }

    if (recorder.state === "paused") {
      recorder.resume();
      setPaused(false);
    }
  }

  function submitAnswer() {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === "inactive" || submitting) return;

    setSubmitting(true);
    if (recorder.state === "paused") {
      recorder.resume();
    }
    recorder.requestData();
    recorder.stop();
  }

  useEffect(() => {
    return () => {
      const recorder = recorderRef.current;
      if (recorder) {
        recorder.ondataavailable = null;
        recorder.onstop = null;
        if (recorder.state !== "inactive") {
          recorder.stop();
        }
      }
      cleanupStream();
    };
  }, []);

  return (
    <section className="panel recorder">
      <div className="panel-heading">
        <h2>Your Answer</h2>
        <span>{recording ? "Recording" : "Ready"}</span>
      </div>
      <p className="hint">
        {disabled
          ? "Microphone locked. Wait for the examiner to finish."
          : "Record your answer, pause if you need to think, then submit."}
      </p>
      {errorMessage && <p className="error-text">{errorMessage}</p>}
      <div className="controls">
        <button disabled={disabled || recording || submitting} onClick={startRecording}>Start</button>
        <button disabled={disabled || !recording || submitting} onClick={togglePause}>
          {paused ? "Resume" : "Pause"}
        </button>
        <button disabled={disabled || !recording || submitting} onClick={submitAnswer}>
          {submitting ? "Submitting" : "Submit"}
        </button>
      </div>
    </section>
  );
}
