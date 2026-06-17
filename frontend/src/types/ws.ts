export type ClientEvent =
  | { type: "START_SESSION"; topicId: string }
  | { type: "USER_RECORDING_STARTED" }
  | { type: "USER_AUDIO_CHUNK"; chunkId: number; mimeType: string; dataBase64: string }
  | { type: "USER_SPEECH_END" }
  | { type: "CLIENT_AUDIO_PLAYBACK_ENDED"; utteranceId: string }
  | { type: "END_SESSION"; reason: string };

export type TranscriptItem = {
  id: string;
  role: "assistant" | "user" | string;
  text: string;
  timestamp: string;
};

export type ServerEvent =
  | { type: "SESSION_STATE"; state: string; micEnabled: boolean; message: string }
  | {
      type: "AI_UTTERANCE";
      utteranceId: string;
      text: string;
      audioMimeType?: string | null;
      durationMsEstimate: number;
    }
  | {
      type: "AI_AUDIO_CHUNK";
      utteranceId: string;
      audioBase64: string;
      audioMimeType: string;
      sampleRate: number;
    }
  | { type: "AI_UTTERANCE_DONE"; utteranceId: string }
  | { type: "TRANSCRIPT_UPDATE"; item: TranscriptItem }
  | { type: "METRICS_UPDATE"; payload: Record<string, unknown> }
  | { type: "SESSION_END"; summary: Record<string, unknown> }
  | { type: "ERROR"; message: string };
