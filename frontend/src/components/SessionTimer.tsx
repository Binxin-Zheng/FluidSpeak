import { SESSION_TIME_LIMIT_SEC } from "../../../shared/constants";

type Props = {
  remainingSec: number;
  active: boolean;
};

function formatTime(totalSec: number) {
  const minutes = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export default function SessionTimer({ remainingSec, active }: Props) {
  const progress = Math.max(0, Math.min(1, remainingSec / SESSION_TIME_LIMIT_SEC));
  const isLow = remainingSec <= 60;

  return (
    <div className={`session-timer ${isLow ? "low" : ""}`} aria-label="Session timer">
      <svg
        aria-hidden="true"
        className="timer-icon"
        fill="none"
        viewBox="0 0 36 36"
        xmlns="http://www.w3.org/2000/svg"
      >
        <circle cx="18" cy="18" r="13" />
        <path d="M18 10.5V18l5.5 3.5" />
      </svg>
      <div className="timer-content">
        <span className="timer-label">{active ? "Time left" : "Session"}</span>
        <strong>{formatTime(remainingSec)}</strong>
      </div>
      <div className="timer-track" aria-hidden="true">
        <span style={{ width: `${progress * 100}%` }} />
      </div>
    </div>
  );
}
