export type VoiceCategory =
  | "Men"
  | "Women"
  | "Youth"
  | "Children"
  | "Elders"
  | "Characters";

export type VoiceGender = "Male" | "Female";

export type AvatarColorToken =
  | "ice"
  | "violet"
  | "amber"
  | "coral"
  | "teal"
  | "rose";

export interface VoicePersona {
  id: string;
  name: string;
  category: VoiceCategory;
  gender: VoiceGender;
  baseVoice: string;
  style: string;
  avatarColor: AvatarColorToken;
}

export interface LanguageOption {
  code: string;
  label: string;
  promptName: string;
  sttSupported: boolean;
}

export interface GenerationReceipt {
  id: string;
  voiceId: string;
  voiceName: string;
  personaStyle: string;
  characters: number;
  chunksCompleted: number;
  chunksTotal: number;
  durationSeconds: number;
  fileSizeBytes: number;
  generatedAt: string;
  audioUrl: string | null;
  mode: "gemini" | "browser-fallback";
  cancelled?: boolean;
  text: string;
  speed: number;
  language: string;
  styleNotes: string;
}

export interface HistoryItem {
  id: string;
  textPreview: string;
  fullText: string;
  voiceId: string;
  voiceName: string;
  characters: number;
  durationSeconds: number;
  createdAt: string;
  speed: number;
  language: string;
  styleNotes: string;
}

export type ThemePreference = "system" | "dark" | "light";

export interface VoxaSettings {
  defaultVoiceId: string;
  defaultSpeed: number;
  defaultLanguage: string;
  theme: ThemePreference;
}

export interface GenerationProgress {
  status: "idle" | "generating" | "retrying" | "error" | "done" | "cancelled";
  completedChunks: number;
  totalChunks: number;
  percent: number;
  statusMessage: string;
}

export interface ToastItem {
  id: string;
  type: "info" | "warning" | "error";
  message: string;
}

export interface AdminUserRecord {
  uid: string;
  email: string;
  displayName: string;
  generationCount: number;
  createdAtMs: number | null;
  updatedAtMs: number | null;
}

export type StudioTab = "tts" | "stt" | "history" | "users";
