type Props = {
  state: "idle" | "speaking";
};

export default function AvatarPanel({ state }: Props) {
  const isSpeaking = state === "speaking";

  return (
    <section className="avatar-card">
      <div className="room-depth" />
      <div className={`avatar-placeholder ${state}`}>
        <div className="avatar-hair" />
        <div className="avatar-head">
          <div className="avatar-brows">
            <span />
            <span />
          </div>
          <div className="avatar-eyes">
            <span />
            <span />
          </div>
          <div className="avatar-nose" />
          <div className="mouth" />
        </div>
        <div className="avatar-body" />
      </div>
      <div className="avatar-status">
        <span className="status-dot" />
        AI Examiner - {isSpeaking ? "Speaking" : "Live"}
      </div>
    </section>
  );
}
