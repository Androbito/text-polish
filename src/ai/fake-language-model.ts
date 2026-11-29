/**
 * Deterministic stand-in for Chrome's LanguageModel, compiled in ONLY when esbuild defines __TP_FAKE_LM__ (E2E builds).
 * Behaviour can be scripted from tests through chrome.storage.local["__tpFake"]:
 *   { availability?: LMAvailability; responses?: string[]; failCreate?: string; delayMs?: number }
 * Each prompt() shifts one scripted response; when none is queued it applies a visible deterministic rewrite.
 */
import type { LanguageModelStatic, LMAvailability, LMCreateOptions, LMPromptMessage, LMSession } from "./language-model";

interface FakeScript {
  availability?: LMAvailability;
  responses?: string[];
  failCreate?: string;
  delayMs?: number;
}

// Offscreen documents cannot use chrome.storage, so the script is primarily delivered by a runtime message
// ({ type: "TP_FAKE_SCRIPT", script }) and kept in memory; chrome.storage.local is a fallback for visible pages.
let memScript: FakeScript | undefined;

async function readScript(): Promise<FakeScript> {
  if (memScript) return memScript;
  try {
    const get = chrome.storage?.local.get as unknown as ((keys: string[]) => Promise<Record<string, unknown>>) | undefined;
    const r = (await get?.call(chrome.storage.local, ["__tpFake"])) as { __tpFake?: FakeScript } | undefined;
    return r?.__tpFake ?? {};
  } catch {
    return {};
  }
}

async function writeScript(s: FakeScript): Promise<void> {
  memScript = s;
  try {
    await chrome.storage?.local.set({ __tpFake: s });
  } catch {
    /* offscreen: memory only */
  }
}

export function deterministicRewrite(userPrompt: string): string {
  const m = userPrompt.match(/<<<\n([\s\S]*?)\n>>>/);
  const text = (m?.[1] ?? userPrompt).trim();
  const instruction = userPrompt.split("\n")[0] ?? "";
  let out = text
    .replace(/\bu\b/g, "you")
    .replace(/\bur\b/g, "your")
    .replace(/\brecieved\b/g, "received")
    .replace(/\bsended\b/g, "sent")
    .replace(/\bbecuase\b/g, "because")
    .replace(/\banwser\b/g, "answer")
    .replace(/\bdidnt\b/g, "didn't")
    .replace(/\bdont\b/g, "don't")
    .replace(/\bthier\b/g, "their")
    .replace(/\btomorow\b/g, "tomorrow")
    .replace(/\btst\b/g, "test")
    .replace(/(^|[.!?]\s+)([a-z])/g, (_, p, c: string) => p + c.toUpperCase())
    .replace(/\bi\b/g, "I");
  if (/half as long/i.test(instruction)) out = out.split(/(?<=[.!?])\s+/)[0] ?? out;
  else if (/twice as long/i.test(instruction)) out = `${out} ${out}`;
  else if (/professional/i.test(instruction)) out = `Dear colleague, ${out.charAt(0).toLowerCase()}${out.slice(1)} Kind regards.`;
  else if (/different wording/i.test(instruction)) out = out.split(" ").reverse().join(" ");
  return out;
}

class FakeSession implements LMSession {
  constructor(private readonly opts: LMCreateOptions = {}) {}
  async prompt(input: string | LMPromptMessage[]): Promise<string> {
    const s = await readScript();
    if (s.delayMs) await new Promise((r) => setTimeout(r, s.delayMs));
    const text = typeof input === "string" ? input : (input.at(-1)?.content ?? "");
    if (s.responses?.length) {
      const next = s.responses.shift();
      await writeScript(s);
      if (next?.startsWith("!throw:")) {
        const err = new Error(next.slice(7));
        err.name = next.slice(7);
        throw err;
      }
      return next ?? "";
    }
    return deterministicRewrite(text);
  }
  async clone(): Promise<LMSession> {
    return new FakeSession(this.opts);
  }
  destroy(): void {}
}

export const FakeLanguageModel: LanguageModelStatic = {
  async availability() {
    return (await readScript()).availability ?? "available";
  },
  async create(options) {
    const s = await readScript();
    if (s.failCreate) {
      const err = new Error(s.failCreate);
      err.name = s.failCreate;
      throw err;
    }
    if (options?.monitor) {
      const listeners: ((e: { loaded: number }) => void)[] = [];
      options.monitor({ addEventListener: (_t, l) => void listeners.push(l) });
      for (const loaded of [0.25, 0.5, 1]) {
        await new Promise((r) => setTimeout(r, 30));
        listeners.forEach((l) => l({ loaded }));
      }
      await writeScript({ ...s, availability: "available" });
    }
    return new FakeSession(options);
  },
  async params() {
    return { defaultTopK: 3, maxTopK: 8, defaultTemperature: 1, maxTemperature: 2 };
  },
};

export function installFakeLanguageModel(): void {
  (globalThis as unknown as { LanguageModel: LanguageModelStatic }).LanguageModel = FakeLanguageModel;
  chrome.runtime.onMessage.addListener((raw: unknown, _sender, sendResponse: (r: unknown) => void) => {
    const msg = raw as { type?: string; script?: FakeScript };
    if (msg?.type !== "TP_FAKE_SCRIPT") return false;
    memScript = msg.script ?? {};
    sendResponse({ ok: true });
    return false;
  });
}
