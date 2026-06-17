import { BarChart3 } from "lucide-react";

type Props = {
  metrics: Record<string, unknown> | null;
  summary: Record<string, unknown> | null;
};

type EvaluationRow = {
  label: string;
  value: string;
  helper: string;
  progress: number;
  tone: "green" | "blue" | "cyan";
};

function buildRows(metrics: Record<string, unknown> | null): EvaluationRow[] {
  const wordCount = Number(metrics?.wordCount ?? 0);
  const wordsPerMinute = Number(metrics?.wordsPerMinute ?? 0);
  const fluency = String(metrics?.fluencyLabel ?? "Pending");

  return [
    {
      label: "Fluency",
      value: fluency === "Pending" ? "--" : fluency,
      helper: fluency === "Pending" ? "Start speaking to generate feedback." : "You speak smoothly with natural flow.",
      progress: fluency === "Good" ? 0.66 : fluency === "Okay" ? 0.5 : fluency === "Pending" ? 0.22 : 0.32,
      tone: "green",
    },
    {
      label: "Pace",
      value: wordsPerMinute > 0 ? "Good" : "--",
      helper: wordsPerMinute > 0 ? "Your speaking pace is clear and steady." : "Pace appears after your first answer.",
      progress: wordsPerMinute > 0 ? 0.72 : 0.25,
      tone: "blue",
    },
    {
      label: "Vocabulary",
      value: wordCount >= 10 ? "Good" : wordCount > 0 ? "Short" : "--",
      helper: wordCount >= 10 ? "You use a good range of words." : wordCount > 0 ? "Try adding more detail to your answer." : "Vocabulary appears after your first answer.",
      progress: wordCount >= 10 ? 0.48 : wordCount > 0 ? 0.28 : 0.22,
      tone: "cyan",
    },
  ];
}

export default function MetricsPanel({ metrics, summary }: Props) {
  const rows = buildRows(metrics);

  return (
    <section className="panel telemetry-panel">
      <div className="panel-heading">
        <div className="panel-title-lockup">
          <span className="panel-icon"><BarChart3 size={22} /></span>
          <h2>Live Evaluation</h2>
        </div>
      </div>
      <div className="evaluation-stack">
        {rows.map((row) => (
          <div className="evaluation-row" key={row.label}>
            <div className="evaluation-meta">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
            </div>
            <div className={`evaluation-track ${row.tone}`} aria-hidden="true">
              <span style={{ width: `${Math.round(row.progress * 100)}%` }} />
            </div>
            <p>{row.helper}</p>
          </div>
        ))}
      </div>
      {summary && (
        <div className="summary-box">
          <h3>Session complete</h3>
          <p>{String(summary.overallFeedback ?? "Practice completed.")}</p>
          <dl>
            <div>
              <dt>Questions asked</dt>
              <dd>{String(summary.questionsAsked ?? "-")}</dd>
            </div>
            <div>
              <dt>Duration</dt>
              <dd>{String(summary.durationSec ?? "-")}s</dd>
            </div>
          </dl>
        </div>
      )}
    </section>
  );
}
