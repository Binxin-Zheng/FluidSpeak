import { Video, VideoOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";

type Props = {
  onCameraUnavailable?: () => void;
};

export default function UserVideoPreview({ onCameraUnavailable }: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [status, setStatus] = useState<"loading" | "live" | "blocked">("loading");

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
            facingMode: { ideal: "user" },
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
  }, []);

  return (
    <div className="user-video-card">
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
    </div>
  );
}
