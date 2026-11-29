import { buildSystemPrompt, buildUserPrompt } from "../shared/actions";
import { cleanOutput, looksLikeNonRewrite } from "../shared/clean";
import { UNSUPPORTED_MESSAGE, isActionId, type ActionId, type AiStatus, type Settings } from "../shared/types";
import { getLanguageModel, type LanguageModelStatic, type LMSession } from "./language-model";

export class AiError extends Error {
  constructor(
    message: string,
    readonly code?: AiStatus["availability"],
  ) {
    super(message);
    this.name = "AiError";
  }
}

const STATUS_MESSAGES: Record<Exclude<AiStatus["availability"], "available">, string> = {
  unsupported: UNSUPPORTED_MESSAGE,
  unavailable: UNSUPPORTED_MESSAGE,
  downloadable: "Chrome needs to download its on-device AI model once (a few GB). Open Text Polish settings and click “Enable on-device AI”.",
  downloading: "Chrome is downloading its on-device AI model. This happens once; try again in a few minutes.",
};

/**
 * Thin, testable wrapper around Chrome's Prompt API.
 * Keeps one base session per system prompt and clones it per request so history never accumulates.
 */
export class NanoClient {
  private base: LMSession | null = null;
  private baseKey = "";
  private creating: Promise<LMSession> | null = null;

  constructor(private readonly lm: LanguageModelStatic | undefined = getLanguageModel()) {}

  async status(): Promise<AiStatus> {
    if (!this.lm) return { availability: "unsupported", message: STATUS_MESSAGES.unsupported };
    let availability: AiStatus["availability"];
    try {
      availability = await this.lm.availability();
    } catch (e) {
      return { availability: "unavailable", message: `${UNSUPPORTED_MESSAGE} (${e instanceof Error ? e.message : String(e)})` };
    }
    return availability === "available" ? { availability } : { availability, message: STATUS_MESSAGES[availability] };
  }

  /**
   * Start the model download. Must be called from a user gesture (button click) in an extension page.
   * Resolves when the model is ready; reports progress 0..1.
   */
  async download(onProgress?: (p: number) => void, signal?: AbortSignal): Promise<void> {
    if (!this.lm) throw new AiError(UNSUPPORTED_MESSAGE, "unsupported");
    const session = await this.lm.create({
      signal,
      monitor(m) {
        m.addEventListener("downloadprogress", (e) => onProgress?.(Math.max(0, Math.min(1, e.loaded))));
      },
    });
    session.destroy();
    onProgress?.(1);
  }

  private async baseSession(system: string, temperature: number, signal?: AbortSignal): Promise<LMSession> {
    const key = `${temperature}\n${system}`;
    if (this.base && this.baseKey === key) return this.base;
    if (this.creating) await this.creating.catch(() => undefined);
    if (this.base && this.baseKey === key) return this.base;
    if (!this.lm) throw new AiError(UNSUPPORTED_MESSAGE, "unsupported");
    this.base?.destroy();
    this.base = null;
    const lm = this.lm;
    this.creating = (async () => {
      let topK = 3;
      let temp = temperature;
      try {
        const p = await lm.params?.();
        if (p) {
          topK = Math.min(p.defaultTopK, p.maxTopK);
          temp = Math.min(temperature, p.maxTemperature);
        }
      } catch {
        /* params() optional */
      }
      return lm.create({
        initialPrompts: [{ role: "system", content: system }],
        temperature: temp,
        topK,
        signal,
      });
    })();
    try {
      this.base = await this.creating;
      this.baseKey = key;
      return this.base;
    } finally {
      this.creating = null;
    }
  }

  /** Full pipeline: validate → status gate → prompt → clean → detect refusals → retry. */
  async run(action: string, text: string, settings: Settings, maxAttempts = 2): Promise<string> {
    if (!isActionId(action)) throw new AiError(`Unknown action: ${action}`);
    const trimmed = (text ?? "").trim();
    if (!trimmed) throw new AiError("No text selected.");
    if (trimmed.length > 6000) throw new AiError("Selection too long for on-device AI (max ~6 000 characters). Select a smaller passage.");

    const st = await this.status();
    if (st.availability !== "available") throw new AiError(st.message ?? UNSUPPORTED_MESSAGE, st.availability);

    const system = buildSystemPrompt(settings);
    const user = buildUserPrompt(action as ActionId, text);
    let lastErr: unknown;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), settings.timeoutMs || 60_000);
      let session: LMSession | null = null;
      try {
        const temperature = Math.min(2, (settings.temperature ?? 0.3) + 0.4 * attempt);
        const base = await this.baseSession(system, temperature, controller.signal);
        session = await base.clone({ signal: controller.signal });
        const raw = await session.prompt(user, { signal: controller.signal });
        const cleaned = cleanOutput(raw, text);
        if (looksLikeNonRewrite(cleaned, text)) throw new AiError("The model replied instead of rewriting. Try again.");
        return cleaned;
      } catch (e) {
        lastErr = normaliseError(e);
        // A dead session (quota/abort) must not be reused.
        if (e instanceof Error && (e.name === "AbortError" || e.name === "InvalidStateError")) {
          this.base?.destroy();
          this.base = null;
        }
      } finally {
        clearTimeout(timer);
        session?.destroy();
      }
    }
    throw lastErr instanceof Error ? lastErr : new AiError(String(lastErr));
  }
}

function normaliseError(e: unknown): Error {
  if (e instanceof AiError) return e;
  if (e instanceof Error) {
    if (e.name === "AbortError" || e.name === "TimeoutError") return new AiError("On-device AI timed out. Try a shorter selection.");
    if (e.name === "QuotaExceededError") return new AiError("Selection too long for the on-device model. Select a smaller passage.");
    if (e.name === "NotSupportedError") return new AiError(UNSUPPORTED_MESSAGE, "unavailable");
    if (e.name === "NotAllowedError") return new AiError("Chrome blocked the on-device model request. Check chrome://flags and that you are not in an incognito or guest profile.");
    return new AiError(e.message || String(e));
  }
  return new AiError(String(e));
}
