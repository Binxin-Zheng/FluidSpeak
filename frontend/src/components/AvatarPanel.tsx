import { ReactNode, SyntheticEvent, useEffect, useMemo, useRef } from "react";

type Props = {
  state: "idle" | "speaking";
  children?: ReactNode;
};

const WS_BASE_URL = import.meta.env.VITE_WS_BASE_URL ?? "ws://127.0.0.1:8000";

function resolveAssetBaseUrl() {
  const configuredAssetBaseUrl = import.meta.env.VITE_ASSET_BASE_URL;
  const baseUrl = configuredAssetBaseUrl || WS_BASE_URL.replace(/^ws/i, "http");
  return baseUrl.replace(/\/$/, "");
}

export default function AvatarPanel({ state, children }: Props) {
  const isSpeaking = state === "speaking";
  const videoRef = useRef<HTMLVideoElement>(null);
  const assetBaseUrl = useMemo(resolveAssetBaseUrl, []);
  const videoSrc = `${assetBaseUrl}/assets/${isSpeaking ? "speaking" : "idle"}.mp4`;

  useEffect(() => {
    const video = videoRef.current;
    if (video) {
      video.muted = true;
      video.load();
      void video.play().catch(() => undefined);
    }
  }, [videoSrc]);

  function handleVideoReady(event: SyntheticEvent<HTMLVideoElement>) {
    event.currentTarget.muted = true;
    void event.currentTarget.play().catch(() => undefined);
  }

  return (
    <section className="avatar-card">
      <div className="avatar-video-stage" aria-hidden="true">
        <video
          key={videoSrc}
          ref={videoRef}
          className="avatar-video active"
          src={videoSrc}
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          onCanPlay={handleVideoReady}
        />
      </div>
      <div className="avatar-status">
        <span className="status-dot" />
        AI Examiner · {isSpeaking ? "Speaking" : "Live"}
        <span className="voice-bars" aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
        </span>
      </div>
      {children}
    </section>
  );
}
