import { MessageSquareText, UserCircle2 } from "lucide-react";
import { useEffect, useRef } from "react";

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
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [items]);

  return (
    <section className="panel transcript" id="practice-transcript">
      <div className="panel-heading">
        <div className="panel-title-lockup">
          <span className="panel-icon"><MessageSquareText size={21} /></span>
          <h2>Transcript</h2>
        </div>
      </div>
      <div className="transcript-scroll" ref={scrollRef}>
        {items.length === 0 && <p className="hint">Transcript will appear here.</p>}
        {items.map((item) => (
          <div className={`transcript-item ${item.role}`} key={item.id}>
            <div className="transcript-avatar" aria-hidden="true">
              <UserCircle2 size={28} />
            </div>
            <div>
              <div className="transcript-meta">
                <strong>{item.role === "assistant" ? "Examiner" : "You"}</strong>
                <time>{new Date(item.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time>
              </div>
              <p>{item.text}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
