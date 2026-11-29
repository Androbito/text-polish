// Node test harness: runs the real background.js prompt + LLM + cleanOutput pipeline
// against a live Ollama, with chrome.* APIs stubbed. Usage: node test/run.js [action] [text]
import fs from "node:fs";
import vm from "node:vm";

const src = fs.readFileSync(new URL("../background.js", import.meta.url), "utf8");
const storage = {};
const chrome = {
  storage: { sync: { get: async (d) => ({ ...d, ...storage }) } },
  contextMenus: { removeAll: (cb) => cb && cb(), create() {}, onClicked: { addListener() {} } },
  runtime: {
    onInstalled: { addListener() {} },
    onStartup: { addListener() {} },
    onMessage: { addListener(fn) { chrome._onMessage = fn; } },
    openOptionsPage() {},
    lastError: null,
  },
  tabs: { sendMessage() {} },
  action: { onClicked: { addListener() {} } },
};
const ctx = vm.createContext({ chrome, fetch, AbortController, setTimeout, clearTimeout, console, TypeError, InputEvent: class {} });
vm.runInContext(src, ctx);

const send = (msg) => new Promise((res) => chrome._onMessage(msg, {}, res));

// Allow Ollama CORS-free since Node has no origin; model from env or default
if (process.env.OLLAMA_MODEL) storage.ollamaModel = process.env.OLLAMA_MODEL;

// Single-shot mode: node test/run.mjs <action> "<text>"  → prints only the result (used by the browser UI test)
if (process.argv[3]) {
  const r = await send({ type: "TP_RUN", action: process.argv[2], text: process.argv[3] });
  if (!r.ok) { console.error(r.error); process.exit(1); }
  process.stdout.write(r.result);
  process.exit(0);
}

const cases = [
  ["proofread", "Their going to the meeting tomorow, but i dont think its gonna be usefull."],
  ["professional", "hey can u send me the report asap? thx"],
  ["shorten", "I just wanted to reach out and let you know that, after thinking about it for a while, I believe we should probably consider postponing the launch until next week."],
  ["reformulate", "The quick brown fox jumps over the lazy dog."],
  ["elaborate", "We should test the app before release."],
  ["proofread", "Bonjour, je voulait savoir si vous avez recu mon mail d'hier."],
];
let fail = 0;
const only = process.argv[2];
for (const [action, text] of cases) {
  if (only && only !== action) continue;
  const t0 = Date.now();
  const r = await send({ type: "TP_RUN", action, text: process.argv[3] || text });
  const ms = Date.now() - t0;
  if (!r.ok) { fail++; console.log(`✗ ${action} (${ms}ms): ${r.error}`); continue; }
  console.log(`✓ ${action} (${ms}ms)\n   in : ${text}\n   out: ${r.result.replace(/\n/g, "\n        ")}\n`);
}
// error paths
const e1 = await send({ type: "TP_RUN", action: "proofread", text: "   " });
console.log(e1.ok ? "✗ empty text should fail" : `✓ empty text rejected: ${e1.error}`);
const e2 = await send({ type: "TP_RUN", action: "nope", text: "x" });
console.log(e2.ok ? "✗ bad action should fail" : `✓ bad action rejected: ${e2.error}`);
storage.ollamaModel = "does-not-exist:latest";
const e3 = await send({ type: "TP_RUN", action: "proofread", text: "hello" });
console.log(e3.ok ? "✗ missing model should fail" : `✓ missing model: ${e3.error}`);
delete storage.ollamaModel;
storage.ollamaUrl = "http://localhost:1";
const e4 = await send({ type: "TP_RUN", action: "proofread", text: "hello" });
console.log(e4.ok ? "✗ down server should fail" : `✓ server down: ${e4.error}`);
process.exit(fail ? 1 : 0);
