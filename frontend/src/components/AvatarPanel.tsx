import { type ReactNode } from "react";
import TeacherAvatar from "../features/avatar/TeacherAvatar";
import type { AvatarState } from "../features/avatar/avatarTypes";

type Props = {
  avatarState: AvatarState;
  analyserNode: AnalyserNode | null;
  children?: ReactNode;
};

export default function AvatarPanel({ avatarState, analyserNode, children }: Props) {
  const isSpeaking = avatarState === "speaking";

  return (
    <section className="avatar-card">
      <div className="avatar-video-stage" aria-hidden="true">
        <TeacherAvatar avatarState={avatarState} analyserNode={analyserNode} />
      </div>
      <div className="avatar-status">
        <span className="status-dot" />
        AI Examiner · {isSpeaking ? "Speaking" : "Live"}
        <span className="voice-bars" aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
        </span>
      </div>
      {children}
    </section>
  );
}
