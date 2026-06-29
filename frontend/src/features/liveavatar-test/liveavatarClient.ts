/**
 * Wrapper around @heygen/liveavatar-web-sdk.
 *
 * Verified event names from SDK types (v0.0.18):
 *   "session.stream_ready"  — fires when avatar video/audio track is ready (no arg)
 *   "avatar.speak_started"  — avatar begins speaking
 *   "avatar.speak_ended"    — avatar finishes speaking
 *   "session.disconnected"  — session dropped
 *
 * Constructor: new LiveAvatarSession(sessionAccessToken: string, config?)
 * Attach video: session.attach(htmlMediaElement)
 */

import {
  LiveAvatarSession,
  SessionEvent,
  AgentEventsEnum,
} from "@heygen/liveavatar-web-sdk";

export interface AvatarClientCallbacks {
  onStreamReady: () => void;
  onAvatarStartTalking: () => void;
  onAvatarStopTalking: () => void;
  onDisconnected: (reason: string) => void;
  onError: (err: Error) => void;
}

let _session: LiveAvatarSession | null = null;

export async function initSession(
  sessionToken: string,
  callbacks: AvatarClientCallbacks
): Promise<LiveAvatarSession> {
  _session = new LiveAvatarSession(sessionToken);

  _session.on(SessionEvent.SESSION_STREAM_READY, () => {
    callbacks.onStreamReady();
  });

  _session.on(AgentEventsEnum.AVATAR_SPEAK_STARTED, () => {
    callbacks.onAvatarStartTalking();
  });

  _session.on(AgentEventsEnum.AVATAR_SPEAK_ENDED, () => {
    callbacks.onAvatarStopTalking();
  });

  _session.on(SessionEvent.SESSION_DISCONNECTED, (reason) => {
    callbacks.onDisconnected(String(reason));
  });

  await _session.start();
  return _session;
}

export function attachToElement(element: HTMLVideoElement): void {
  _session?.attach(element);
}

export function sendAudioToAvatar(pcmBinaryString: string): void {
  if (!_session) {
    console.warn("sendAudioToAvatar: no active session");
    return;
  }
  // pcmBinaryString must be a binary string (atob(base64)), not raw base64.
  // The SDK splits it into 20ms chunks and sends each via WebSocket to HeyGen.
  _session.repeatAudio(pcmBinaryString);
}

export async function stopSession(): Promise<void> {
  if (_session) {
    try {
      await _session.stop();
    } catch {
      // best-effort cleanup
    }
    _session = null;
  }
}
