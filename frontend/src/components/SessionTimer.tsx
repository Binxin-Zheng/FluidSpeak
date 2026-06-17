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
      <div>
        <span className="timer-label">{active ? "Time left" : "Session"}</span>
        <strong>{formatTime(remainingSec)}</strong>
      </div>
      <div className="timer-track" aria-hidden="true">
        <span style={{ width: `${progress * 100}%` }} />
      </div>
    </div>
  );
}
