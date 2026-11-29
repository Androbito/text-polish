export const ACTION_IDS = ["proofread", "reformulate", "professional", "shorten", "elaborate"] as const;
export type ActionId = (typeof ACTION_IDS)[number];

export function isActionId(x: unknown): x is ActionId {
  return typeof x === "string" && (ACTION_IDS as readonly string[]).includes(x);
}

export interface Settings {
  language: string; // "auto" or a language name
  showToolbar: boolean;
  temperature: number; // 0..2 (Gemini Nano default 1.0; low = more faithful rewrites)
  timeoutMs: number;
}

export const DEFAULT_SETTINGS: Settings = {
  language: "auto",
  showToolbar: true,
  temperature: 0.3,
  timeoutMs: 60_000,
};

/** Mirrors Chrome's LanguageModel.availability() plus our own "unsupported" (API missing). */
export type AiAvailability = "available" | "downloadable" | "downloading" | "unavailable" | "unsupported";

export interface AiStatus {
  availability: AiAvailability;
  /** 0..1 while downloading */
  progress?: number;
  /** Human-readable explanation for anything other than "available". */
  message?: string;
}

/** Content script / options page → background. */
export type Request =
  | { type: "TP_RUN"; action: ActionId; text: string }
  | { type: "TP_GET_SETTINGS" }
  | { type: "TP_OPEN_OPTIONS" }
  | { type: "TP_STATUS" };

/** Background → offscreen document (forwarded inference). */
export type OffscreenRequest =
  | { type: "TP_OFFSCREEN_RUN"; action: ActionId; text: string; settings: Settings }
  | { type: "TP_OFFSCREEN_STATUS" };

export type Response<T = unknown> = ({ ok: true } & T) | { ok: false; error: string; code?: AiAvailability };

/** Background → content script. */
export interface OpenPanelMessage {
  type: "TP_OPEN";
  action: ActionId;
  selectionText: string;
}

export const UNSUPPORTED_MESSAGE =
  "On-device AI isn't available on this machine. Text Polish needs Google Chrome 138+ on Windows 10/11, macOS 13+, Linux or Chromebook Plus, with at least 22 GB of free disk space and either 16 GB RAM + 4 CPU cores or a GPU with more than 4 GB VRAM. Mobile Chrome is not supported.";
