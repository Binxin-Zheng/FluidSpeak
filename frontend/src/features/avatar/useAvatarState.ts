import { useMemo } from "react";
import type { AvatarState } from "./avatarTypes";

type Metrics = Record<string, unknown> | null;

export function useAvatarState(sessionState: string, metrics: Metrics): AvatarState {
  return useMemo((): AvatarState => {
    const fluencyLabel =
      metrics && typeof metrics.fluencyLabel === "string" ? metrics.fluencyLabel : null;

    // Show positive feedback briefly after a "Good" answer, before the next question starts.
    // This resets to speaking when AI_SPEAKING fires next.
    if (sessionState === "WAIT_USER" && fluencyLabel === "Good") {
      return "feedback_positive";
    }

    switch (sessionState) {
      case "AI_SPEAKING":
        return "speaking";
      case "WAIT_USER":
        return "listening";
      case "USER_RECORDING":
        return "listening";
      case "AI_PREPARING":
        return "thinking";
      case "PROCESSING_USER_AUDIO":
        return "thinking";
      case "SESSION_END":
        return "idle";
      default:
        return "idle";
    }
  }, [sessionState, metrics]);
}
