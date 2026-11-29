const DEFAULTS = {
  provider: "ollama",
  ollamaUrl: "http://localhost:11434",
  ollamaModel: "mimo-v2.6:latest",
  openaiUrl: "https://api.openai.com/v1",
  openaiModel: "gpt-4o-mini",
  openaiKey: "",
  language: "auto",
  showToolbar: true,
  temperature: 0.2,
};

const $ = (id) => document.getElementById(id);
const fields = ["provider", "ollamaUrl", "ollamaModel", "openaiUrl", "openaiModel", "openaiKey", "language", "temperature"];

function read() {
  const s = {};
  for (const f of fields) s[f] = $(f).value.trim();
  s.temperature = Number(s.temperature) || 0.3;
  s.showToolbar = $("showToolbar").checked;
  s.ollamaUrl = s.ollamaUrl || DEFAULTS.ollamaUrl;
  s.openaiUrl = s.openaiUrl || DEFAULTS.openaiUrl;
  return s;
}

function write(s) {
  for (const f of fields) $(f).value = s[f] ?? DEFAULTS[f];
  $("showToolbar").checked = s.showToolbar !== false;
  toggleProvider();
}

function toggleProvider() {
  const p = $("provider").value;
  $("ollamaFields").classList.toggle("hidden", p !== "ollama");
  $("openaiFields").classList.toggle("hidden", p !== "openai");
}

function status(msg, cls) {
  const el = $("status");
  el.textContent = msg;
  el.className = cls || "";
}

$("provider").addEventListener("change", toggleProvider);

$("save").addEventListener("click", async () => {
  const s = read();
  if (s.provider === "openai" && !s.openaiKey) return status("API key is required for this provider.", "err");
  if (s.provider === "ollama" && !s.ollamaModel) return status("Choose an Ollama model.", "err");
  await chrome.storage.sync.set(s);
  status("Saved ✓", "ok");
  setTimeout(() => status(""), 2000);
});

$("test").addEventListener("click", () => {
  status("Testing…");
  chrome.runtime.sendMessage({ type: "TP_TEST", settings: read() }, (r) => {
    if (chrome.runtime.lastError) return status(chrome.runtime.lastError.message, "err");
    if (r?.ok) status(`Connected ✓ (model replied: "${String(r.result).slice(0, 40)}")`, "ok");
    else status(`Failed: ${r?.error}`, "err");
  });
});

$("refreshModels").addEventListener("click", () => {
  status("Fetching models…");
  chrome.runtime.sendMessage({ type: "TP_LIST_OLLAMA_MODELS", url: $("ollamaUrl").value.trim() }, (r) => {
    if (chrome.runtime.lastError) return status(chrome.runtime.lastError.message, "err");
    if (!r?.ok) return status(`Failed: ${r?.error}`, "err");
    const dl = $("ollamaModels");
    dl.replaceChildren(...r.models.map((m) => Object.assign(document.createElement("option"), { value: m })));
    if (!$("ollamaModel").value && r.models[0]) $("ollamaModel").value = r.models[0];
    status(r.models.length ? `${r.models.length} model(s) found: ${r.models.join(", ")}` : "No models installed. Run: ollama pull llama3.1", r.models.length ? "ok" : "err");
  });
});

chrome.storage.sync.get(DEFAULTS).then(write);
