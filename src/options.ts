import { bootstrapLanguageModel } from "./ai/bootstrap";
import { NanoClient } from "./ai/nano";
import { DEFAULT_SETTINGS, type AiStatus, type Settings } from "./shared/types";

const $ = <T extends HTMLElement = HTMLInputElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing`);
  return el as T;
};

let client: NanoClient;

function show(id: string, visible: boolean): void {
  $(id).classList.toggle("hidden", !visible);
}

function renderStatus(st: AiStatus): void {
  const dot = $("dot");
  const title = $("statusTitle");
  const msg = $("message");
  dot.className = "dot";
  show("enable", false);
  show("try", false);
  show("progress", st.availability === "downloading");
  switch (st.availability) {
    case "available":
      dot.classList.add("ok");
      title.textContent = "On-device AI is ready";
      msg.textContent = "Gemini Nano is installed in Chrome. Text Polish works offline and nothing leaves your computer.";
      show("try", true);
      break;
    case "downloadable":
      dot.classList.add("warn");
      title.textContent = "One-time setup needed";
      msg.textContent =
        "Chrome needs to download its on-device AI model once (a few GB, on an unmetered connection). Click “Enable on-device AI” to start; you can keep using Chrome meanwhile.";
      show("enable", true);
      break;
    case "downloading":
      dot.classList.add("warn");
      title.textContent = "Chrome is downloading the on-device model…";
      msg.textContent = "This happens once. Text Polish becomes available automatically when it finishes.";
      break;
    case "unavailable":
    case "unsupported":
    default:
      dot.classList.add("err");
      title.textContent = "Not supported on this machine";
      msg.textContent = st.message ?? "";
      break;
  }
}

async function refresh(): Promise<AiStatus> {
  const st = await client.status();
  renderStatus(st);
  return st;
}

$("recheck").addEventListener("click", () => void refresh());

$("enable").addEventListener("click", async () => {
  const btn = $<HTMLButtonElement>("enable");
  btn.disabled = true;
  show("progress", true);
  $("statusTitle").textContent = "Downloading the on-device model…";
  const bar = $<HTMLProgressElement>("progress");
  try {
    await client.download((p) => (bar.value = p));
    await refresh();
  } catch (e) {
    $("statusTitle").textContent = "Download failed";
    $("message").textContent = e instanceof Error ? e.message : String(e);
    $("dot").className = "dot err";
  } finally {
    btn.disabled = false;
    show("progress", false);
  }
});

$("try").addEventListener("click", async () => {
  const out = $<HTMLSpanElement>("tryResult");
  out.textContent = "Running…";
  out.className = "hint";
  const settings = await readSettings();
  const t0 = performance.now();
  try {
    const r = await client.run("proofread", "thier going to the meeting tomorow", settings);
    out.textContent = `✓ ${Math.round(performance.now() - t0)} ms → “${r}”`;
    out.className = "hint ok";
  } catch (e) {
    out.textContent = `✗ ${e instanceof Error ? e.message : String(e)}`;
    out.className = "hint err";
  }
});

async function readSettings(): Promise<Settings> {
  const s = (await chrome.storage.sync.get(DEFAULT_SETTINGS)) as Partial<Settings>;
  return { ...DEFAULT_SETTINGS, ...s };
}

function formToSettings(): Settings {
  return {
    ...DEFAULT_SETTINGS,
    language: $<HTMLSelectElement>("language").value,
    showToolbar: $("showToolbar").checked,
    temperature: Math.min(2, Math.max(0, Number($("temperature").value) || DEFAULT_SETTINGS.temperature)),
  };
}

$("save").addEventListener("click", async () => {
  await chrome.storage.sync.set(formToSettings());
  const st = $<HTMLSpanElement>("saveStatus");
  st.textContent = "Saved ✓";
  st.className = "hint ok";
  setTimeout(() => (st.textContent = ""), 2000);
});

void (async () => {
  await bootstrapLanguageModel();
  client = new NanoClient();
  const s = await readSettings();
  $<HTMLSelectElement>("language").value = s.language;
  $("showToolbar").checked = s.showToolbar !== false;
  $("temperature").value = String(s.temperature);
  await refresh();
})();
