/**
 * Minimal typings for Chrome's built-in Prompt API (LanguageModel), stable for extensions since Chrome 138.
 * https://developer.chrome.com/docs/extensions/ai/prompt-api
 */
export type LMAvailability = "available" | "downloadable" | "downloading" | "unavailable";

export interface LMPromptMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LMCreateOptions {
  initialPrompts?: LMPromptMessage[];
  temperature?: number;
  topK?: number;
  signal?: AbortSignal;
  monitor?: (m: LMCreateMonitor) => void;
  expectedInputs?: { type: "text" | "image" | "audio"; languages?: string[] }[];
  expectedOutputs?: { type: "text"; languages?: string[] }[];
}

export interface LMCreateMonitor {
  addEventListener(type: "downloadprogress", listener: (e: { loaded: number; total?: number }) => void): void;
}

export interface LMSession {
  prompt(input: string | LMPromptMessage[], options?: { signal?: AbortSignal }): Promise<string>;
  clone(options?: { signal?: AbortSignal }): Promise<LMSession>;
  destroy(): void;
  readonly inputUsage?: number;
  readonly inputQuota?: number;
}

export interface LMParams {
  defaultTopK: number;
  maxTopK: number;
  defaultTemperature: number;
  maxTemperature: number;
}

export interface LanguageModelStatic {
  availability(options?: Partial<LMCreateOptions>): Promise<LMAvailability>;
  create(options?: LMCreateOptions): Promise<LMSession>;
  params?(): Promise<LMParams | null>;
}

/** Returns the global LanguageModel if this context exposes it (extension pages, offscreen docs; not workers). */
export function getLanguageModel(): LanguageModelStatic | undefined {
  const g = globalThis as unknown as { LanguageModel?: LanguageModelStatic };
  return g.LanguageModel;
}
