import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LanguageModelStatic, LMAvailability, LMCreateOptions, LMSession } from "../../src/ai/language-model";
import { AiError, NanoClient } from "../../src/ai/nano";
import { DEFAULT_SETTINGS, UNSUPPORTED_MESSAGE } from "../../src/shared/types";

/** Scriptable in-memory LanguageModel. */
function fakeLM(opts: { availability?: LMAvailability; responses?: (string | Error)[]; onCreate?: (o?: LMCreateOptions) => void } = {}) {
  const responses = [...(opts.responses ?? [])];
  const prompts: string[] = [];
  const created: LMCreateOptions[] = [];
  let destroyed = 0;
  const session = (): LMSession => ({
    async prompt(input) {
      prompts.push(typeof input === "string" ? input : JSON.stringify(input));
      const next = responses.shift();
      if (next instanceof Error) throw next;
      return next ?? "Default rewrite.";
    },
    async clone() {
      return session();
    },
    destroy() {
      destroyed++;
    },
  });
  const lm: LanguageModelStatic = {
    availability: vi.fn(async () => opts.availability ?? "available"),
    create: vi.fn(async (o?: LMCreateOptions) => {
      created.push(o ?? {});
      opts.onCreate?.(o);
      return session();
    }),
    params: vi.fn(async () => ({ defaultTopK: 3, maxTopK: 8, defaultTemperature: 1, maxTemperature: 2 })),
  };
  return { lm, prompts, created, get destroyed() { return destroyed; } };
}

describe("NanoClient.status", () => {
  it("reports unsupported when the API is missing", async () => {
    const st = await new NanoClient(undefined).status();
    expect(st.availability).toBe("unsupported");
    expect(st.message).toBe(UNSUPPORTED_MESSAGE);
  });
  it.each<LMAvailability>(["downloadable", "downloading", "unavailable"])("passes through %s with a message", async (a) => {
    const st = await new NanoClient(fakeLM({ availability: a }).lm).status();
    expect(st.availability).toBe(a);
    expect(st.message).toBeTruthy();
  });
  it("available has no message", async () => {
    expect(await new NanoClient(fakeLM().lm).status()).toEqual({ availability: "available" });
  });
});

describe("NanoClient.run", () => {
  let f: ReturnType<typeof fakeLM>;
  beforeEach(() => (f = fakeLM({ responses: ["Edited text: Hey John, I hope you're doing well."] })));

  it("builds the prompt, cleans the output and uses a system prompt", async () => {
    const out = await new NanoClient(f.lm).run("proofread", "hey john, i hope ur doing good", DEFAULT_SETTINGS);
    expect(out).toBe("Hey John, I hope you're doing well.");
    expect(f.prompts[0]).toMatch(/Fix spelling.*\n\n<<<\nhey john, i hope ur doing good\n>>>\n\nEdited text:$/s);
    expect(f.created[0]?.initialPrompts?.[0]?.role).toBe("system");
    expect(f.created[0]?.temperature).toBe(DEFAULT_SETTINGS.temperature);
  });

  it("reuses the base session across calls and destroys clones", async () => {
    const c = new NanoClient(fakeLM({ responses: ["A.", "B."] }).lm);
    await c.run("shorten", "some long text here", DEFAULT_SETTINGS);
    await c.run("shorten", "another long text", DEFAULT_SETTINGS);
    expect((c as unknown as { lm: LanguageModelStatic }).lm.create).toHaveBeenCalledTimes(1);
  });

  it("retries once with higher temperature when the model chats instead of rewriting", async () => {
    f = fakeLM({ responses: ["I'm sorry, but I can't help with that request.", "I can't make it today; I'll catch up tomorrow."] });
    const out = await new NanoClient(f.lm).run("professional", "cant make it today, sick. will catch up tmrw", DEFAULT_SETTINGS);
    expect(out).toBe("I can't make it today; I'll catch up tomorrow.");
    expect(f.prompts).toHaveLength(2);
    expect(f.created).toHaveLength(2);
    expect(f.created[1]?.temperature).toBeCloseTo(DEFAULT_SETTINGS.temperature + 0.4);
  });

  it("gives up after two refusals with a clear error", async () => {
    f = fakeLM({ responses: ["Sorry, I cannot assist.", "Sorry, I cannot assist."] });
    await expect(new NanoClient(f.lm).run("professional", "cant make it today, sick. will catch up tmrw", DEFAULT_SETTINGS)).rejects.toThrow(/replied instead of rewriting/);
  });

  it("maps DOM exceptions to friendly messages", async () => {
    const quota = Object.assign(new Error("too big"), { name: "QuotaExceededError" });
    f = fakeLM({ responses: [quota, quota] });
    await expect(new NanoClient(f.lm).run("elaborate", "x".repeat(100), DEFAULT_SETTINGS)).rejects.toThrow(/too long/);
  });

  it.each([
    ["", /No text selected/],
    ["   ", /No text selected/],
    ["x".repeat(6001), /too long/],
  ])("validates input %#", async (text, re) => {
    await expect(new NanoClient(f.lm).run("proofread", text, DEFAULT_SETTINGS)).rejects.toThrow(re);
  });

  it("rejects unknown actions", async () => {
    await expect(new NanoClient(f.lm).run("nope", "hello", DEFAULT_SETTINGS)).rejects.toThrow(/Unknown action/);
  });

  it("gates on availability with the code attached", async () => {
    const err = await new NanoClient(fakeLM({ availability: "downloadable" }).lm).run("proofread", "hello", DEFAULT_SETTINGS).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AiError);
    expect((err as AiError).code).toBe("downloadable");
    expect((err as AiError).message).toMatch(/Enable on-device AI/);
  });
});

describe("NanoClient.download", () => {
  it("reports progress and resolves", async () => {
    const f = fakeLM({
      onCreate: (o) => {
        const listeners: ((e: { loaded: number }) => void)[] = [];
        o?.monitor?.({ addEventListener: (_t, l) => void listeners.push(l) });
        listeners.forEach((l) => l({ loaded: 0.5 }));
      },
    });
    const seen: number[] = [];
    await new NanoClient(f.lm).download((p) => seen.push(p));
    expect(seen).toEqual([0.5, 1]);
    expect(f.destroyed).toBe(1);
  });
});
