import type { FitnessProfile, WorkoutPlan } from "./fitness";
export type { FitnessProfile, WorkoutPlan };
export type Mode = "automatic" | "push-to-talk";
export interface RealtimeError {
  code: string;
  message: string;
  recoverable: boolean;
}
export interface UseRealtimeOptions {
  onAudio?: (track: MediaStreamTrack | null) => void;
  greet?: boolean;
  getWorkout?: () => WorkoutPlan | undefined;
  getProfile?: () => Partial<FitnessProfile>;
  onProfileUpdate?: (
    patch: Partial<FitnessProfile>,
  ) => Partial<FitnessProfile> | Promise<Partial<FitnessProfile>>;
  onWorkoutGenerated?: (plan: WorkoutPlan) => void;
  onError?: (error: RealtimeError) => void;
}
export interface RealtimeState {
  connectionStatus:
    | "idle"
    | "connecting"
    | "connected"
    | "disconnecting"
    | "disconnected"
    | "error";
  conversationStatus:
    "idle" | "listening" | "thinking" | "speaking" | "tool-running";
  mode: Mode;
  isMuted: boolean;
  isRecording: boolean;
  messages: RealtimeMessage[];
  error: RealtimeError | null;
}
export interface RealtimeMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  inputType: "text" | "voice" | "image";
  status: "streaming" | "complete" | "error";
  createdAt: number;
}
export interface Realtime extends RealtimeState {
  connect(): Promise<void>;

  disconnect(): Promise<void>;

  sendText(text: string): Promise<void>;

  sendImage(
    imageDataUrl: string,
    prompt?: string,
    options?: { requestResponse?: boolean },
  ): Promise<void>;

  setMode(mode: "automatic" | "push-to-talk"): Promise<void>;

  startPushToTalk(): Promise<void>;

  stopPushToTalk(): Promise<void>;

  cancelPushToTalk(): Promise<void>;

  setMuted(muted: boolean): void;

  interrupt(): Promise<void>;
}
