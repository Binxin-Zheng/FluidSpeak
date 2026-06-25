import { useEffect, useRef, useState } from "react";
import { attachToElement } from "./liveavatarClient";

interface AvatarVideoProps {
  streamReady: boolean;
}

export default function AvatarVideo({ streamReady }: AvatarVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);

  useEffect(() => {
    if (!streamReady || !videoRef.current) return;
    // LiveAvatarSession.attach() wires the remote WebRTC track to the element
    attachToElement(videoRef.current);
    videoRef.current.play().catch(() => {
      setAutoplayBlocked(true);
    });
  }, [streamReady]);

  function handleEnableSound() {
    videoRef.current?.play().catch(() => {});
    setAutoplayBlocked(false);
  }

  return (
    <div style={{ position: "relative", width: "100%", maxWidth: 640, margin: "0 auto" }}>
      <video
        ref={videoRef}
        autoPlay
        playsInline
        style={{
          width: "100%",
          borderRadius: 12,
          background: "#111",
          display: "block",
          minHeight: 360,
        }}
      />
      {!streamReady && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#666",
            fontSize: 14,
          }}
        >
          Avatar not connected
        </div>
      )}
      {autoplayBlocked && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "rgba(0,0,0,0.6)",
          }}
        >
          <button
            onClick={handleEnableSound}
            style={{
              padding: "12px 24px",
              background: "#fff",
              border: "none",
              borderRadius: 8,
              cursor: "pointer",
              fontWeight: 600,
            }}
          >
            Enable sound
          </button>
        </div>
      )}
    </div>
  );
}
