
// Runs the production NanoClient pipeline against the REAL Gemini Nano in a Chrome page (Prompt API, Chrome 148+).
// Served on localhost and opened in the user's Chrome; results are posted to /result.
import { NanoClient } from "../../src/ai/nano";
import { DEFAULT_SETTINGS } from "../../src/shared/types";

const CASES: [string, string][] = [
  ["proofread", "hey john, i hope ur doing good. i wanted to ask if u recieved the documents i sended yesterday becuase i didnt get any anwser from u."],
  ["proofread", "Bonjour, je voulait savoir si vous avez recu mon mail d'hier."],
  ["professional", "yo boss im gonna be late, traffic is crazy. cant make it today, sick. will catch up tmrw"],
  ["shorten", "I just wanted to reach out and let you know that, after thinking about it for a while, I believe we should probably consider postponing the launch until next week."],
  ["reformulate", "The quick brown fox jumps over the lazy dog."],
  ["elaborate", "We should test the app before release."],
  ["proofread", "can you help me? i dont understand this error"],
];

(async () => {
  const log = (s: string) => { document.body.insertAdjacentHTML("beforeend", `<pre>${s.replace(/</g, "&lt;")}</pre>`); };
  const client = new NanoClient();
  const status = await client.status();
  log("status: " + JSON.stringify(status));
  const results: unknown[] = [{ status }];
  for (const [action, text] of CASES) {
    const t0 = performance.now();
    try {
      const out = await client.run(action, text, DEFAULT_SETTINGS);
      const ms = Math.round(performance.now() - t0);
      results.push({ action, text, out, ms });
      log(`✓ ${action} (${ms} ms)\n   in : ${text}\n   out: ${out}`);
    } catch (e) {
      results.push({ action, text, error: String(e) });
      log(`✗ ${action}: ${String(e)}`);
    }
  }
  await fetch("/result", { method: "POST", body: JSON.stringify(results) });
  log("DONE");
})();
