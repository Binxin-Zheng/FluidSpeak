export type TranscriptItem = {
  id: string;
  role: string;
  text: string;
  timestamp: string;
};

type Props = {
  items: TranscriptItem[];
};

export default function TranscriptPanel({ items }: Props) {
  return (
    <section className="panel transcript">
      <div className="panel-heading">
        <h2>Transcript</h2>
        <span>Auto-save</span>
      </div>
      {items.length === 0 && <p className="hint">Transcript will appear here.</p>}
      {items.map((item) => (
        <div className={`transcript-item ${item.role}`} key={item.id}>
          <div className="transcript-meta">
            <strong>{item.role === "assistant" ? "Examiner" : "You"}</strong>
            <time>{new Date(item.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time>
          </div>
          <p>{item.text}</p>
        </div>
      ))}
    </section>
  );
}
