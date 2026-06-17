type Props = {
  metrics: Record<string, unknown> | null;
  summary: Record<string, unknown> | null;
};

function metricValue(metrics: Record<string, unknown>, key: string) {
  return String(metrics[key] ?? "-");
}

export default function MetricsPanel({ metrics, summary }: Props) {
  return (
    <section className="panel telemetry-panel">
      <div className="panel-heading">
        <h2>Live Telemetry</h2>
        <span>{summary ? "Done" : "Live"}</span>
      </div>
      {!metrics && <p className="hint">Metrics appear after your first answer.</p>}
      {metrics && (
        <div className="metric-stack">
          <div className="metric-row">
            <span>Word count</span>
            <strong>{metricValue(metrics, "wordCount")}</strong>
          </div>
          <div className="metric-row">
            <span>Words / min</span>
            <strong>{metricValue(metrics, "wordsPerMinute")}</strong>
          </div>
          <div className="metric-row">
            <span>Fluency</span>
            <strong>{metricValue(metrics, "fluencyLabel")}</strong>
          </div>
        </div>
      )}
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
