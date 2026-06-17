type Props = {
  answeredCount: number;
  statusMessage: string;
  text: string;
  state: string;
};

export default function QuestionPanel({ answeredCount, statusMessage, text, state }: Props) {
  const micLocked = state === "AI_SPEAKING" || state === "AI_PREPARING";
  const isComplete = state === "SESSION_END";

  return (
    <section className="panel prompt-panel">
      <div className="panel-heading">
        <h2>Examiner Prompt</h2>
        <span>{Math.min(answeredCount + 1, 4)} / 4</span>
      </div>
      <p className="question-text">{text || "Preparing practice..."}</p>
      {isComplete ? (
        <p className="hint">This practice is complete.</p>
      ) : micLocked ? (
        <p className="hint warning">Listening disabled while examiner is speaking.</p>
      ) : (
        <p className="hint">You can answer now. Click Submit when you finish.</p>
      )}
      <p className="state-message">{statusMessage}</p>
    </section>
  );
}
