export type UIState =
  | "idle"
  | "creating_session"
  | "avatar_connected"
  | "requesting_qwen_tts"
  | "streaming_audio_to_avatar"
  | "avatar_speaking"
  | "completed"
  | "error";

export interface SessionData {
  session_id: string;
  session_token: string;
  livekit_url: string | null;
  created_at_ms: number;
}

export interface MetricsData {
  qwen_tts_requested_at_ms: number | null;
  first_qwen_audio_at_ms: number | null;
  first_audio_sent_to_avatar_at_ms: number | null;
  avatar_stream_connected_at_ms: number | null;
  estimated_audio_to_video_delay_ms: number | null;
  pipeline_completed: boolean;
}
