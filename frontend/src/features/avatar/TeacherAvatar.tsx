import { Component, type ReactNode } from "react";
import AvatarScene from "./AvatarScene";
import type { AvatarState } from "./avatarTypes";

type Props = {
  avatarState: AvatarState;
  analyserNode: AnalyserNode | null;
};

type BoundaryState = { failed: boolean; error?: Error };

class AvatarErrorBoundary extends Component<{ children: ReactNode }, BoundaryState> {
  state: BoundaryState = { failed: false };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { failed: true, error };
  }

  componentDidCatch(err: Error) {
    console.error("[TeacherAvatar] render error:", err);
  }

  render() {
    if (this.state.failed) {
      return (
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#888",
            fontSize: "0.85rem",
          }}
        >
          Avatar unavailable
        </div>
      );
    }
    return this.props.children;
  }
}

export default function TeacherAvatar({ avatarState, analyserNode }: Props) {
  return (
    <AvatarErrorBoundary>
      <AvatarScene avatarState={avatarState} analyserNode={analyserNode} />
    </AvatarErrorBoundary>
  );
}
