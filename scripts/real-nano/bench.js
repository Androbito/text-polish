"use strict";
(() => {
  // src/shared/actions.ts
  var ACTIONS = {
    proofread: {
      title: "Proofread",
      instruction: "Fix spelling, grammar, punctuation and capitalization. Change nothing else."
    },
    reformulate: {
      title: "Reformulate",
      instruction: "Rewrite with different wording, same meaning and length."
    },
    professional: {
      title: "Make professional",
      instruction: "Rewrite in a polite, professional tone."
    },
    shorten: {
      title: "Shorten",
      instruction: "Make it about half as long, keep the key points."
    },
    elaborate: {
      title: "Elaborate",
      instruction: "Rewrite the text with more detail, about twice as long. Do not reply to it or add a plan or lists; just rewrite it."
    }
  };
  function buildSystemPrompt(settings) {
    const lang = settings.language && settings.language !== "auto" ? `Write it in ${settings.language}.` : "Keep the same language.";
    return `You are a text editing tool, not a chat assistant. The user gives a text between <<< and >>>; you return ONLY the edited version of that text, nothing else. Never answer it, reply to it, ask questions, or add labels or notes. ${lang}
Example \u2014 Rewrite in a polite, professional tone.
<<<
thx for ur help, cu tmrw
>>>
Edited text: Thank you for your help. See you tomorrow.`;
  }
  function buildUserPrompt(action, text) {
    return `${ACTIONS[action].instruction}

<<<
${text}
>>>

Edited text:`;
  }

  // src/shared/clean.ts
  function cleanOutput(out, original) {
    let s = String(out ?? "");
    s = s.replace(/<think>[\s\S]*?<\/think>/gi, "");
    s = s.replace(/^\s*\**\s*edited\s+text\s*:?\s*\**\s*/gim, "").replace(/^\s*<<<\s*/, "").replace(/\s*>>>\s*$/, "").trim();
    const fence = s.match(/^```[a-z]*\n([\s\S]*?)\n```$/i);
    if (fence?.[1] !== void 0) s = fence[1].trim();
    const isPreamble = (line) => /^(?:i['’]ll|i will|here(?:'s| is)|sure|certainly|below|of course|okay|ok)\b/i.test(line.trim()) || /:\s*\**\s*$/.test(line.trim());
    const lines = s.split("\n");
    while (lines.length > 1 && (isPreamble(lines[0] ?? "") || !(lines[0] ?? "").trim())) lines.shift();
    s = lines.join("\n").trim();
    const paras = s.split(/\n\s*\n/);
    while (paras.length > 1 && isPreamble(paras[0] ?? "")) paras.shift();
    s = paras.join("\n\n").trim();
    if (s.length > 2 && /^["“«']/.test(s) && /["”»']$/.test(s) && !/^["“«']/.test(original.trim())) {
      s = s.slice(1, -1).trim();
    }
    s = s.replace(/^(?:here(?:'s| is)[^:\n]*:|(?:corrected|revised|rewritten|output)\s*(?:text)?\s*:)\s*/i, "");
    if (!s) throw new Error("The model returned an empty response.");
    return s;
  }
  function looksLikeNonRewrite(out, original) {
    const o = out.trim();
    if (/^(?:i['’]m sorry|sorry,|i can(?:'|’|no)?t (?:help|assist|do that)|i cannot (?:help|assist)|as an ai|i can help (?:you )?(?:re)?writ|i need (?:more|to be clear)|could you (?:please )?(?:let me know|clarify|provide|tell me)|please (?:provide|clarify|let me know))/i.test(
      o
    ))
      return true;
    if (original.trim().length > 20 && /\?\s*$/.test(o) && !/\?/.test(original) && o.length < 160) return true;
    return false;
  }

  // src/shared/types.ts
  var ACTION_IDS = ["proofread", "reformulate", "professional", "shorten", "elaborate"];
  function isActionId(x) {
    return typeof x === "string" && ACTION_IDS.includes(x);
  }
  var DEFAULT_SETTINGS = {
    language: "auto",
    showToolbar: true,
    temperature: 0.3,
    timeoutMs: 6e4
  };
  var UNSUPPORTED_MESSAGE = "On-device AI isn't available on this machine. Text Polish needs Google Chrome 138+ on Windows 10/11, macOS 13+, Linux or Chromebook Plus, with at least 22 GB of free disk space and either 16 GB RAM + 4 CPU cores or a GPU with more than 4 GB VRAM. Mobile Chrome is not supported.";

  // src/ai/language-model.ts
  function getLanguageModel() {
    const g = globalThis;
    return g.LanguageModel;
  }

  // src/ai/nano.ts
  var AiError = class extends Error {
    constructor(message, code) {
      super(message);
      this.code = code;
      this.name = "AiError";
    }
  };
  var STATUS_MESSAGES = {
    unsupported: UNSUPPORTED_MESSAGE,
    unavailable: UNSUPPORTED_MESSAGE,
    downloadable: "Chrome needs to download its on-device AI model once (a few GB). Open Text Polish settings and click \u201CEnable on-device AI\u201D.",
    downloading: "Chrome is downloading its on-device AI model. This happens once; try again in a few minutes."
  };
  var NanoClient = class {
    constructor(lm = getLanguageModel()) {
      this.lm = lm;
    }
    base = null;
    baseKey = "";
    creating = null;
    async status() {
      if (!this.lm) return { availability: "unsupported", message: STATUS_MESSAGES.unsupported };
      let availability;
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
    async download(onProgress, signal) {
      if (!this.lm) throw new AiError(UNSUPPORTED_MESSAGE, "unsupported");
      const session = await this.lm.create({
        signal,
        monitor(m) {
          m.addEventListener("downloadprogress", (e) => onProgress?.(Math.max(0, Math.min(1, e.loaded))));
        }
      });
      session.destroy();
      onProgress?.(1);
    }
    async baseSession(system, temperature, signal) {
      const key = `${temperature}
${system}`;
      if (this.base && this.baseKey === key) return this.base;
      if (this.creating) await this.creating.catch(() => void 0);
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
        }
        return lm.create({
          initialPrompts: [{ role: "system", content: system }],
          temperature: temp,
          topK,
          signal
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
    async run(action, text, settings, maxAttempts = 2) {
      if (!isActionId(action)) throw new AiError(`Unknown action: ${action}`);
      const trimmed = (text ?? "").trim();
      if (!trimmed) throw new AiError("No text selected.");
      if (trimmed.length > 6e3) throw new AiError("Selection too long for on-device AI (max ~6 000 characters). Select a smaller passage.");
      const st = await this.status();
      if (st.availability !== "available") throw new AiError(st.message ?? UNSUPPORTED_MESSAGE, st.availability);
      const system = buildSystemPrompt(settings);
      const user = buildUserPrompt(action, text);
      let lastErr;
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), settings.timeoutMs || 6e4);
        let session = null;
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
  };
  function normaliseError(e) {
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

  // scripts/real-nano/bench.ts
  var CASES = [
    ["proofread", "hey john, i hope ur doing good. i wanted to ask if u recieved the documents i sended yesterday becuase i didnt get any anwser from u."],
    ["proofread", "Bonjour, je voulait savoir si vous avez recu mon mail d'hier."],
    ["professional", "yo boss im gonna be late, traffic is crazy. cant make it today, sick. will catch up tmrw"],
    ["shorten", "I just wanted to reach out and let you know that, after thinking about it for a while, I believe we should probably consider postponing the launch until next week."],
    ["reformulate", "The quick brown fox jumps over the lazy dog."],
    ["elaborate", "We should test the app before release."],
    ["proofread", "can you help me? i dont understand this error"]
  ];
  (async () => {
    const log = (s) => {
      document.body.insertAdjacentHTML("beforeend", `<pre>${s.replace(/</g, "&lt;")}</pre>`);
    };
    const client = new NanoClient();
    const status = await client.status();
    log("status: " + JSON.stringify(status));
    const results = [{ status }];
    for (const [action, text] of CASES) {
      const t0 = performance.now();
      try {
        const out = await client.run(action, text, DEFAULT_SETTINGS);
        const ms = Math.round(performance.now() - t0);
        results.push({ action, text, out, ms });
        log(`\u2713 ${action} (${ms} ms)
   in : ${text}
   out: ${out}`);
      } catch (e) {
        results.push({ action, text, error: String(e) });
        log(`\u2717 ${action}: ${String(e)}`);
      }
    }
    await fetch("/result", { method: "POST", body: JSON.stringify(results) });
    log("DONE");
  })();
})();
