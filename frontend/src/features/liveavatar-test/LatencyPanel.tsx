import type { MetricsData } from "./types";

interface LatencyPanelProps {
  metrics: MetricsData | null;
  avatarConnectedAt: number | null;
}

function fmt(ms: number | null | undefined): string {
  if (ms == null) return "—";
  return new Date(ms).toISOString().slice(11, 23);
}

function diff(a: number | null | undefined, b: number | null | undefined): string {
  if (a == null || b == null) return "—";
  return `${b - a} ms`;
}

export default function LatencyPanel({ metrics, avatarConnectedAt }: LatencyPanelProps) {
  const m = metrics;

  return (
    <div
      style={{
        fontFamily: "monospace",
        fontSize: 13,
        border: "1px solid #333",
        borderRadius: 8,
        padding: 16,
        background: "#0a0a0a",
        color: "#ccc",
        minWidth: 340,
      }}
    >
      <div style={{ fontWeight: 700, marginBottom: 10, color: "#fff" }}>Latency metrics</div>
      <table style={{ borderCollapse: "collapse", width: "100%" }}>
        <tbody>
          <Row label="Qwen TTS requested" value={fmt(m?.qwen_tts_requested_at_ms)} />
          <Row label="First Qwen audio chunk" value={fmt(m?.first_qwen_audio_at_ms)} />
          <Row
            label="Qwen first-audio latency"
            value={diff(m?.qwen_tts_requested_at_ms, m?.first_qwen_audio_at_ms)}
          />
          <Row label="Audio forwarding started" value={fmt(m?.first_audio_sent_to_avatar_at_ms)} />
          <Row
            label="Audio forward latency"
            value={diff(m?.first_qwen_audio_at_ms, m?.first_audio_sent_to_avatar_at_ms)}
          />
          <Row label="Avatar stream connected" value={fmt(avatarConnectedAt)} />
          <Row
            label="Avatar response latency"
            value={diff(m?.qwen_tts_requested_at_ms, avatarConnectedAt)}
          />
          <Row
            label="Est. audio→video delay"
            value={
              m?.estimated_audio_to_video_delay_ms != null
                ? `${m.estimated_audio_to_video_delay_ms} ms`
                : "—"
            }
          />
        </tbody>
      </table>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <tr>
      <td style={{ paddingRight: 16, paddingBottom: 4, color: "#888" }}>{label}</td>
      <td style={{ paddingBottom: 4, color: value === "—" ? "#444" : "#7fff7f" }}>{value}</td>
    </tr>
  );
}
