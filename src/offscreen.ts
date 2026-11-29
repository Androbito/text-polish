import { bootstrapLanguageModel } from "./ai/bootstrap";
import { AiError, NanoClient } from "./ai/nano";
import type { OffscreenRequest, Response } from "./shared/types";

// Offscreen document: the only extension context (besides visible pages) where LanguageModel exists.
const ready = bootstrapLanguageModel().then(() => new NanoClient());

chrome.runtime.onMessage.addListener((raw: unknown, _sender, sendResponse: (r: Response<Record<string, unknown>>) => void) => {
  const msg = raw as OffscreenRequest;
  if (msg?.type !== "TP_OFFSCREEN_RUN" && msg?.type !== "TP_OFFSCREEN_STATUS") return false;
  void (async () => {
    const client = await ready;
    try {
      if (msg.type === "TP_OFFSCREEN_STATUS") {
        sendResponse({ ok: true, status: await client.status() });
      } else {
        const result = await client.run(msg.action, msg.text, msg.settings);
        sendResponse({ ok: true, result });
      }
    } catch (e) {
      sendResponse({ ok: false, error: e instanceof Error ? e.message : String(e), code: e instanceof AiError ? e.code : undefined });
    }
  })();
  return true;
});
