import { Check, Clock, Mic2, Plane, Sparkles } from "lucide-react";

type Props = {
  onStart: () => void;
};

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
            <div className="brand">SpeakFlow</div>
            <div className="subtitle">AI Speaking Practice</div>
          </div>
        </div>
        <div className="topbar-actions">
          <span>IELTS MVP</span>
          <span>Mock AI ready</span>
        </div>
      </nav>

      <section className="hero">
        <h1>Practice speaking with an AI examiner</h1>
        <p>Start a 5-minute IELTS Part 1 Travel session with real microphone recording and a mock examiner voice.</p>
      </section>

      <section className="selection-grid">
        <div className="card">
          <div className="card-icon"><Mic2 size={20} /></div>
          <h2>Assessment</h2>
          <p className="hint">Fixed for this MVP.</p>
          <div className="tile selected">
            <Check size={20} />
            <strong>IELTS</strong>
            <span>Part 1</span>
          </div>
        </div>

        <div className="card">
          <div className="card-icon"><Plane size={20} /></div>
          <h2>Topic</h2>
          <p className="hint">Four travel questions in order.</p>
          <button className="topic selected" type="button">
            <span>Travel</span>
            <Check size={20} />
          </button>
        </div>

        <div className="card summary-card">
          <div className="card-icon"><Sparkles size={20} /></div>
          <h2>Practice Summary</h2>
          <div className="summary-list">
            <p><strong>Assessment</strong><span>IELTS Part 1</span></p>
            <p><strong>Topic</strong><span>Travel</span></p>
            <p><strong>Duration</strong><span><Clock size={16} /> 5 min</span></p>
          </div>
          <button className="primary" onClick={onStart} type="button">
            <Sparkles size={24} />
            Start Practice
          </button>
          <p className="hint center">You will enter a live speaking room with an AI examiner.</p>
        </div>
      </section>
    </main>
  );
}
