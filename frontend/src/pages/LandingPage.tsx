import { Check, Clock, Mic2, Plane, Sparkles } from "lucide-react";

type Props = {
  onStart: () => void;
};

const assessmentOptions = [
  { title: "IELTS", detail: "Part 1", selected: true },
  { title: "IELTS", detail: "Part 2" },
  { title: "IELTS", detail: "Part 3" },
  { title: "HKDSE", detail: "Speaking" },
];

const topicOptions = [
  { label: "Travel", selected: true },
  { label: "Work", placeholder: true },
  { label: "Study", placeholder: true },
  { label: "Daily life", placeholder: true },
  { label: "Technology", placeholder: true },
];

export default function LandingPage({ onStart }: Props) {
  return (
    <main className="landing">
      <nav className="topbar">
        <div className="brand-lockup">
          <div className="logo-mark" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
          </div>
          <div>
            <div className="brand">OneSpeak</div>
            <div className="subtitle">The only one you need for speaking practice.</div>
          </div>
        </div>
      </nav>

      <div className="landing-content">
        <section className="hero">
          <h1>Practice speaking with an AI examiner</h1>
        </section>

        <section className="selection-grid">
          <div className="card">
            <div className="card-heading">
              <div className="card-icon"><Mic2 size={20} /></div>
              <h2>Assessment</h2>
            </div>
            <div className="option-grid" aria-label="Assessment type options">
              {assessmentOptions.map((option) => (
                <div
                  aria-disabled={!option.selected}
                  className={`tile${option.selected ? " selected" : " placeholder"}`}
                  key={`${option.title}-${option.detail}`}
                >
                  <div className="tile-topline">
                    <strong>{option.title}</strong>
                    {option.selected ? <Check size={18} /> : <span className="pill">Soon</span>}
                  </div>
                  <span>{option.detail}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="card">
            <div className="card-heading">
              <div className="card-icon"><Plane size={20} /></div>
              <h2>Topic</h2>
            </div>
            <div className="topic-list" aria-label="Topic options">
              {topicOptions.map((topic) => (
                <button
                  className={`topic${topic.selected ? " selected" : " placeholder"}`}
                  disabled={topic.placeholder}
                  key={topic.label}
                  type="button"
                >
                  <span>{topic.label}</span>
                  {topic.selected ? <Check size={18} /> : <span className="pill">Soon</span>}
                </button>
              ))}
            </div>
          </div>

          <div className="card summary-card">
            <div className="summary-list">
              <p><strong>Assessment</strong><span>IELTS Part 1</span></p>
              <p><strong>Topic</strong><span>Travel</span></p>
              <p><strong>Duration</strong><span><Clock size={16} /> 5 min</span></p>
            </div>
            <button className="primary" onClick={onStart} type="button">
              <Sparkles size={24} />
              Start Practice
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}
