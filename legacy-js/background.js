// Text Polish — background service worker
// Owns: context menus, settings, LLM calls (Ollama or OpenAI-compatible).

const ACTIONS = {
  proofread: { title: "Proofread", instruction: "Fix spelling, grammar, punctuation and capitalization. Change nothing else." },
  reformulate: { title: "Reformulate", instruction: "Rewrite with different wording, same meaning and length." },
  professional: { title: "Make professional", instruction: "Rewrite in a polite, professional tone." },
  shorten: { title: "Shorten", instruction: "Make it about half as long, keep the key points." },
  elaborate: { title: "Elaborate", instruction: "Rewrite the text with more detail, about twice as long. Do not reply to it or add a plan or lists; just rewrite it." },
};

const DEFAULT_SETTINGS = {
  provider: "ollama", // "ollama" | "openai"
  ollamaUrl: "http://localhost:11434",
  ollamaModel: "mimo-v2.6:latest",
  openaiUrl: "https://api.openai.com/v1",
  openaiModel: "gpt-4o-mini",
  openaiKey: "",
  language: "auto", // "auto" = same language as input, else e.g. "English", "French"
  showToolbar: true,
  temperature: 0.2,
  timeoutMs: 90000,
};

async function getSettings() {
  const stored = await chrome.storage.sync.get(DEFAULT_SETTINGS);
  return { ...DEFAULT_SETTINGS, ...stored };
}

// ---------- Context menus ----------
function buildMenus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "textpolish-root",
      title: "Text Polish",
      contexts: ["selection"],
    });
    for (const [id, a] of Object.entries(ACTIONS)) {
      chrome.contextMenus.create({
        id: `textpolish-${id}`,
        parentId: "textpolish-root",
        title: a.title,
        contexts: ["selection"],
      });
    }
    chrome.contextMenus.create({
      id: "textpolish-sep",
      parentId: "textpolish-root",
      type: "separator",
      contexts: ["selection"],
    });
    chrome.contextMenus.create({
      id: "textpolish-settings",
      parentId: "textpolish-root",
      title: "Settings…",
      contexts: ["selection"],
    });
  });
}

chrome.runtime.onInstalled.addListener(buildMenus);
chrome.runtime.onStartup.addListener(buildMenus);

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab?.id) return;
  if (info.menuItemId === "textpolish-settings") {
    chrome.runtime.openOptionsPage();
    return;
  }
  const action = String(info.menuItemId).replace("textpolish-", "");
  if (!ACTIONS[action]) return;
  // Tell the content script in the frame where the click happened to open the panel.
  chrome.tabs.sendMessage(
    tab.id,
    { type: "TP_OPEN", action, selectionText: info.selectionText || "" },
    { frameId: info.frameId ?? 0 },
    () => void chrome.runtime.lastError // swallow "no receiver" errors
  );
});

chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());

// ---------- Messaging ----------
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === "TP_RUN") {
    runAction(msg.action, msg.text)
      .then((result) => sendResponse({ ok: true, result }))
      .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
    return true; // async
  }
  if (msg?.type === "TP_GET_SETTINGS") {
    getSettings().then((s) => sendResponse({ ok: true, settings: s }));
    return true;
  }
  if (msg?.type === "TP_OPEN_OPTIONS") {
    chrome.runtime.openOptionsPage();
    return false;
  }
  if (msg?.type === "TP_GET_ACTIONS") {
    sendResponse({
      ok: true,
      actions: Object.fromEntries(Object.entries(ACTIONS).map(([k, v]) => [k, v.title])),
    });
    return false;
  }
  if (msg?.type === "TP_TEST") {
    // Used by options page: test connection with provided (unsaved) settings.
    callLLM(
      { ...DEFAULT_SETTINGS, ...msg.settings },
      "You are a test. Reply with exactly: OK",
      "ping"
    )
      .then((r) => sendResponse({ ok: true, result: r }))
      .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
    return true;
  }
  if (msg?.type === "TP_LIST_OLLAMA_MODELS") {
    fetch(`${(msg.url || DEFAULT_SETTINGS.ollamaUrl).replace(/\/+$/, "")}/api/tags`)
      .then((r) => r.json())
      .then((j) => sendResponse({ ok: true, models: (j.models || []).map((m) => m.name) }))
      .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
    return true;
  }
  return false;
});

// ---------- LLM ----------
function buildSystemPrompt(action, settings) {
  const lang =
    settings.language && settings.language !== "auto" ? `Write it in ${settings.language}.` : "Keep the same language.";
  return `You are a text editing tool, not a chat assistant. The user gives a text between <<< and >>>; you return ONLY the edited version of that text, nothing else. Never answer it, reply to it, ask questions, or add labels or notes. ${lang}
Example — Rewrite in a polite, professional tone.
<<<
thx for ur help, cu tmrw
>>>
Edited text: Thank you for your help. See you tomorrow.`;
}

function buildUserPrompt(action, text) {
  return `${ACTIONS[action].instruction}\n\n<<<\n${text}\n>>>\n\nEdited text:`;
}

async function runAction(action, text) {
  if (!ACTIONS[action]) throw new Error(`Unknown action: ${action}`);
  const trimmed = (text || "").trim();
  if (!trimmed) throw new Error("No text selected.");
  if (trimmed.length > 20000) throw new Error("Selection too long (max 20 000 characters).");
  const settings = await getSettings();
  const system = buildSystemPrompt(action, settings);
  const user = buildUserPrompt(action, text);
  // Small local models occasionally refuse or chat instead of rewriting; retry a couple of times with more randomness.
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    const s = attempt === 0 ? settings : { ...settings, temperature: Math.min(1, Number(settings.temperature || 0.2) + 0.3 * attempt) };
    const raw = await callLLM(s, system, user);
    try {
      const cleaned = cleanOutput(raw, text);
      if (looksLikeNonRewrite(cleaned, text)) throw new Error("The model replied instead of rewriting. Try again or pick another model in settings.");
      return cleaned;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr;
}

function looksLikeNonRewrite(out, original) {
  const o = out.trim();
  if (/^(?:i['’]m sorry|sorry,|i can(?:'|’|no)?t (?:help|assist|do that)|i cannot (?:help|assist)|as an ai|i can help (?:you )?(?:re)?writ|i need (?:more|to be clear)|could you (?:please )?(?:let me know|clarify|provide|tell me)|please (?:provide|clarify|let me know))/i.test(o)) return true;
  if (original.trim().length > 20 && /\?\s*$/.test(o) && !/\?/.test(original) && o.length < 160) return true; // turned a statement into a question for us
  return false;
}

function cleanOutput(out, original) {
  let s = String(out ?? "");
  // strip <think>…</think> blocks some local models emit
  s = s.replace(/<think>[\s\S]*?<\/think>/gi, "");
  s = s.replace(/^\s*\**\s*edited\s+text\s*:?\s*\**\s*/gim, "").replace(/^\s*<<<\s*/, "").replace(/\s*>>>\s*$/, "").trim();
  // strip a wrapping markdown fence
  const fence = s.match(/^```[a-z]*\n([\s\S]*?)\n```$/i);
  if (fence) s = fence[1].trim();
  // drop leading preamble paragraphs ("I'll rewrite this…", "Here is…:", "Sure!") when real content follows
  {
    const isPreamble = (line) =>
      /^(?:i['’]ll|i will|here(?:'s| is)|sure|certainly|below|of course|okay|ok)\b/i.test(line.trim()) || /:\s*\**\s*$/.test(line.trim());
    const lines = s.split("\n");
    while (lines.length > 1 && (isPreamble(lines[0]) || !lines[0].trim())) lines.shift();
    s = lines.join("\n").trim();
    const paras = s.split(/\n\s*\n/);
    while (paras.length > 1 && isPreamble(paras[0])) paras.shift();
    s = paras.join("\n\n").trim();
  }
  // strip wrapping quotes if the original had none
  if (
    s.length > 2 &&
    /^["“«']/.test(s) &&
    /["”»']$/.test(s) &&
    !/^["“«']/.test(original.trim())
  ) {
    s = s.slice(1, -1).trim();
  }
  // strip common label prefixes
  s = s.replace(/^(?:here(?:'s| is)[^:\n]*:|(?:corrected|revised|rewritten|output)\s*(?:text)?\s*:)\s*/i, "");
  if (!s) throw new Error("The model returned an empty response.");
  return s;
}

async function callLLM(settings, system, user) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), settings.timeoutMs || 90000);
  try {
    if (settings.provider === "openai") return await callOpenAI(settings, system, user, controller.signal);
    return await callOllama(settings, system, user, controller.signal);
  } catch (e) {
    if (e?.name === "AbortError") throw new Error("Request timed out.");
    if (e instanceof TypeError && /fetch/i.test(e.message)) {
      throw new Error(
        settings.provider === "ollama"
          ? `Cannot reach Ollama at ${settings.ollamaUrl}. Is it running? (ollama serve)`
          : `Network error reaching ${settings.openaiUrl}.`
      );
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

async function callOllama(settings, system, user, signal) {
  const url = `${settings.ollamaUrl.replace(/\/+$/, "")}/api/chat`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      model: settings.ollamaModel,
      stream: false,
      keep_alive: "30m",
      think: false,
      options: { temperature: Number(settings.temperature) || 0.3, num_predict: Math.min(3000, 100 + Math.ceil(user.length)) },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    if (res.status === 404 && /model/i.test(body))
      throw new Error(`Model "${settings.ollamaModel}" not found. Run: ollama pull ${settings.ollamaModel}`);
    if (res.status === 403)
      throw new Error("Ollama refused the request (CORS). Start it with OLLAMA_ORIGINS=chrome-extension://*");
    throw new Error(`Ollama error ${res.status}: ${body.slice(0, 200)}`);
  }
  const json = await res.json();
  return json?.message?.content ?? "";
}

async function callOpenAI(settings, system, user, signal) {
  if (!settings.openaiKey) throw new Error("No API key set. Open Text Polish settings.");
  const url = `${settings.openaiUrl.replace(/\/+$/, "")}/chat/completions`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + settings.openaiKey,
    },
    signal,
    body: JSON.stringify({
      model: settings.openaiModel,
      temperature: Number(settings.temperature) || 0.3,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    if (res.status === 401) throw new Error("Invalid API key (401).");
    if (res.status === 429) throw new Error("Rate limited / quota exceeded (429). Try again shortly.");
    if (res.status === 402) throw new Error("Payment required / insufficient credits (402).");
    throw new Error(`API error ${res.status}: ${body.slice(0, 200)}`);
  }
  const json = await res.json();
  return json?.choices?.[0]?.message?.content ?? "";
}