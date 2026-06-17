import { Maximize2, SwitchCamera, Video, VideoOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";

type FacingMode = "user" | "environment";

type Props = {
  onCameraUnavailable?: () => void;
};

export default function UserVideoPreview({ onCameraUnavailable }: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [status, setStatus] = useState<"loading" | "live" | "blocked">("loading");
  const [facingMode, setFacingMode] = useState<FacingMode>("user");

  function stopStream() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }

  useEffect(() => {
    let cancelled = false;

    async function startVideo() {
      setStatus("loading");
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            width: { ideal: 480 },
            height: { ideal: 320 },
            facingMode: { ideal: facingMode },
          },
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
        setStatus("live");
      } catch {
        setStatus("blocked");
        onCameraUnavailable?.();
      }
    }

    void startVideo();

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [facingMode]);

  return (
    <div className="user-video-card">
      <div className="user-video-label">You</div>
      <video
        aria-label="Local camera preview"
        autoPlay
        muted
        playsInline
        ref={videoRef}
      />
      {status !== "live" && (
        <div className="user-video-fallback">
          {status === "loading" ? <Video size={28} /> : <VideoOff size={28} />}
          <span>{status === "loading" ? "Starting camera" : "Camera off"}</span>
        </div>
      )}
      <button aria-label="Expand local camera preview" className="user-video-expand" type="button">
        <Maximize2 size={16} />
      </button>
      <button
        aria-label="Switch camera"
        className="user-video-switch"
        onClick={() => setFacingMode((mode) => (mode === "user" ? "environment" : "user"))}
        type="button"
      >
        <SwitchCamera size={16} />
      </button>
    </div>
  );
}
