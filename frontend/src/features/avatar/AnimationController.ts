import * as THREE from "three";
import type { AvatarState } from "./avatarTypes";
import { ANIMATION_MAP } from "./avatarConstants";

type AnimationName = keyof typeof ANIMATION_MAP;

export class AnimationController {
  private mixer: THREE.AnimationMixer | null = null;
  private clips: THREE.AnimationClip[] = [];
  private currentAction: THREE.AnimationAction | null = null;
  private currentState: AvatarState | null = null;

  init(mixer: THREE.AnimationMixer, clips: THREE.AnimationClip[]) {
    this.mixer = mixer;
    this.clips = clips;
    this.currentAction = null;
    this.currentState = null;

    if (this.findClip(ANIMATION_MAP.idle)) {
      this.crossfadeTo("idle");
    } else if (clips.length > 0) {
      // No clip named "Idle" yet — bind the first clip and sample frame 0 only,
      // so the model holds a relaxed rest pose instead of looping all animations.
      const fallback = this.mixer.clipAction(clips[0]);
      fallback.play();
      fallback.paused = true;
      fallback.time = 0;
      this.mixer.update(0);
      this.currentAction = fallback;
    }
  }

  update(delta: number) {
    this.mixer?.update(delta);
  }

  setState(state: AvatarState) {
    if (state === this.currentState) return;
    this.currentState = state;

    switch (state) {
      case "speaking":
        this.crossfadeTo("talking");
        break;
      case "listening":
        this.crossfadeTo("listening");
        break;
      case "thinking":
        this.crossfadeTo("thinking");
        break;
      case "feedback_positive":
        this.playOnce("positiveFeedback", () => {
          this.currentState = "idle";
          this.crossfadeTo("idle");
        });
        break;
      case "feedback_neutral":
      case "idle":
      default:
        this.crossfadeTo("idle");
        break;
    }
  }

  dispose() {
    this.mixer?.stopAllAction();
    this.currentAction = null;
    this.currentState = null;
  }

  private crossfadeTo(name: AnimationName) {
    const clip = this.findClip(ANIMATION_MAP[name]);
    if (!clip || !this.mixer) return;

    const next = this.mixer.clipAction(clip);
    if (this.currentAction === next) return;

    next.reset().fadeIn(0.3).play();
    this.currentAction?.fadeOut(0.3);
    this.currentAction = next;
  }

  private playOnce(name: AnimationName, onFinish: () => void) {
    const clip = this.findClip(ANIMATION_MAP[name]);
    if (!clip || !this.mixer) {
      onFinish();
      return;
    }

    const action = this.mixer.clipAction(clip);
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.reset().fadeIn(0.2).play();
    this.currentAction?.fadeOut(0.2);
    this.currentAction = action;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const handler = (e: any) => {
      if (e.action === action) {
        this.mixer!.removeEventListener("finished", handler);
        onFinish();
      }
    };
    this.mixer.addEventListener("finished", handler);
  }

  private findClip(name: string): THREE.AnimationClip | null {
    return this.clips.find((c) => c.name === name) ?? null;
  }
}
