import { ACTIONS } from "../shared/actions";
import { ACTION_IDS, type ActionId, type AiAvailability, type OpenPanelMessage, type Response, type Settings } from "../shared/types";
import { captureSelection, replaceSelection, type Captured } from "./selection";
import { PANEL_CSS } from "./styles";

declare global {
  interface Window {
    __textPolishLoaded?: boolean;
  }
}

(() => {
  if (window.__textPolishLoaded) return;
  window.__textPolishLoaded = true;

  let settings: Pick<Settings, "showToolbar"> = { showToolbar: true };
  const loadSettings = (): void => {
    chrome.runtime.sendMessage({ type: "TP_GET_SETTINGS" }, (r: Response<{ settings: Settings }> | undefined) => {
      if (!chrome.runtime.lastError && r?.ok) settings = r.settings;
    });
  };
  loadSettings();
  chrome.storage.onChanged.addListener(loadSettings);

  // ---------- Selection capture ----------
  let captured: Captured | null = null;
  const capture = (): Captured | null => (captured = captureSelection());

  // ---------- Shadow UI ----------
  let host: HTMLDivElement | undefined;
  let toolbar: HTMLDivElement;
  let panel: HTMLDivElement;

  function ensureUI(): void {
    if (host) return;
    host = document.createElement("div");
    host.id = "text-polish-host";
    host.style.cssText = "all:initial;position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647;";
    const shadow = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = PANEL_CSS;
    shadow.appendChild(style);

    toolbar = document.createElement("div");
    toolbar.className = "tp-toolbar";
    toolbar.setAttribute("role", "toolbar");
    toolbar.hidden = true;
    for (const id of ACTION_IDS) {
      const b = document.createElement("button");
      b.className = "tp-tb-btn";
      b.textContent = ACTIONS[id].title;
      b.dataset.action = id;
      b.addEventListener("mousedown", (e) => e.preventDefault()); // keep the page selection
      b.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        hideToolbar();
        openPanel(id, captured);
      });
      toolbar.appendChild(b);
    }
    shadow.appendChild(toolbar);

    panel = document.createElement("div");
    panel.className = "tp-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "Text Polish");
    panel.hidden = true;
    shadow.appendChild(panel);
    (document.body || document.documentElement).appendChild(host);
  }

  // ---------- Toolbar ----------
  let toolbarTimer: number | undefined;
  function maybeShowToolbar(): void {
    if (!settings.showToolbar) return;
    clearTimeout(toolbarTimer);
    toolbarTimer = window.setTimeout(() => {
      const c = capture();
      if (!c || (panel && !panel.hidden) || c.text.trim().length < 3) return hideToolbar();
      ensureUI();
      const r = c.rect;
      if (!r || (r.width === 0 && r.height === 0)) return hideToolbar();
      toolbar.hidden = false;
      const tw = toolbar.offsetWidth || 320;
      const left = Math.max(8, Math.min(r.left + r.width / 2 - tw / 2, window.innerWidth - tw - 8));
      let top = r.top - 40;
      if (top < 8) top = r.bottom + 8;
      toolbar.style.left = `${left}px`;
      toolbar.style.top = `${top}px`;
    }, 120);
  }
  function hideToolbar(): void {
    if (toolbar) toolbar.hidden = true;
  }

  const inHost = (e: Event): boolean => !!host && e.composedPath().includes(host);
  document.addEventListener("mouseup", (e) => {
    if (!inHost(e)) maybeShowToolbar();
  });
  document.addEventListener("keyup", (e) => {
    if (e.key === "Shift" || e.key.startsWith("Arrow") || (e.shiftKey && e.key.length === 1)) maybeShowToolbar();
  });
  document.addEventListener("mousedown", (e) => {
    if (!inHost(e)) hideToolbar();
  });
  document.addEventListener("contextmenu", () => void capture(), true);
  document.addEventListener("scroll", hideToolbar, true);
  window.addEventListener("resize", hideToolbar);

  // ---------- Panel ----------
  let currentJob = 0;
  interface State {
    action: ActionId;
    sel: Captured;
    result: string | null;
  }

  function openPanel(action: ActionId, sel: Captured | null): void {
    ensureUI();
    hideToolbar();
    if (!sel || !sel.text.trim()) sel = capture();
    if (!sel) return showPanel(renderMessage("No text selected."));
    const job = ++currentJob;
    panelAnchor = sel.rect;
    const state: State = { action, sel, result: null };
    showPanel(renderLoading(state));
    chrome.runtime.sendMessage(
      { type: "TP_RUN", action, text: sel.text },
      (resp: Response<{ result: string }> | undefined) => {
        if (job !== currentJob) return;
        if (chrome.runtime.lastError) return showPanel(renderError(state, chrome.runtime.lastError.message ?? "Extension error"));
        if (!resp) return showPanel(renderError(state, "No response from the extension. Try reloading the page."));
        if (!resp.ok) return showPanel(renderError(state, resp.error, resp.code));
        state.result = resp.result;
        showPanel(renderResult(state));
      },
    );
  }

  function showPanel(content: HTMLElement): void {
    panel.replaceChildren(content);
    panel.hidden = false;
    positionPanel();
  }

  let panelAnchor: DOMRect | null = null; // selection rect the open panel belongs to (not the live capture)
  function positionPanel(): void {
    const r = panelAnchor;
    const pw = Math.min(520, window.innerWidth - 24);
    panel.style.width = `${pw}px`;
    const left = Math.max(12, Math.min(r ? r.left : window.innerWidth / 2 - pw / 2, window.innerWidth - pw - 12));
    let top = r ? r.bottom + 10 : 80;
    const ph = panel.offsetHeight || 260;
    const fitsBelow = top + ph <= window.innerHeight - 12;
    if (!fitsBelow) {
      const above = r ? r.top - ph - 10 : -1;
      // Prefer above the selection; otherwise clamp to the bottom edge so the panel stays fully on screen.
      top = above >= 12 ? above : Math.max(12, window.innerHeight - ph - 12);
    }
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
  }

  function closePanel(): void {
    currentJob++;
    if (panel) panel.hidden = true;
  }

  // ---------- Renderers ----------
  function header(state: State | null): HTMLElement {
    const h = el("div", "tp-head");
    const t = el("div", "tp-title");
    t.append(el("span", "tp-logo", "✎"), " Text Polish ");
    if (state) t.append(el("span", "tp-badge", ACTIONS[state.action].title));
    const close = el("button", "tp-icon", "✕");
    close.setAttribute("aria-label", "Close");
    close.title = "Close (Esc)";
    close.addEventListener("click", closePanel);
    h.append(t, close);
    return h;
  }

  function renderLoading(state: State): HTMLElement {
    const wrap = el("div");
    wrap.dataset.state = "loading";
    wrap.append(header(state));
    const body = el("div", "tp-body");
    body.append(el("div", "tp-label", "Original"), el("div", "tp-orig", state.sel.text));
    const ld = el("div", "tp-loading");
    ld.append(el("span", "tp-spinner"), " Working on device…");
    body.append(ld);
    wrap.append(body);
    const foot = el("div", "tp-foot");
    foot.append(btn("Cancel", "tp-btn", closePanel));
    wrap.append(foot);
    return wrap;
  }

  function renderError(state: State, message: string, code?: AiAvailability): HTMLElement {
    const wrap = el("div");
    wrap.dataset.state = "error";
    wrap.append(header(state));
    const body = el("div", "tp-body");
    const box = el("div", "tp-error", message);
    box.setAttribute("role", "alert");
    body.append(box);
    wrap.append(body);
    const foot = el("div", "tp-foot");
    const right = el("div", "tp-right");
    const needsSetup = code === "downloadable" || code === "downloading" || code === "unavailable" || code === "unsupported";
    if (needsSetup) right.append(btn("Open settings", "tp-btn tp-primary", () => chrome.runtime.sendMessage({ type: "TP_OPEN_OPTIONS" })));
    else right.append(btn("Retry", "tp-btn", () => openPanel(state.action, state.sel)));
    right.append(btn("Close", "tp-btn", closePanel));
    foot.append(right);
    wrap.append(foot);
    return wrap;
  }

  function renderMessage(message: string): HTMLElement {
    const wrap = el("div");
    wrap.dataset.state = "message";
    wrap.append(header(null));
    const body = el("div", "tp-body");
    body.append(el("div", "tp-info", message));
    wrap.append(body);
    return wrap;
  }

  function renderResult(state: State): HTMLElement {
    const result = state.result ?? "";
    const canReplace = state.sel.kind !== "static";
    const wrap = el("div");
    wrap.dataset.state = "result";
    wrap.append(header(state));
    const body = el("div", "tp-body");
    body.append(el("div", "tp-label", "Original"), el("div", "tp-orig", state.sel.text));
    const lab = el("div", "tp-label");
    lab.append("Suggestion ", el("span", "tp-hint", "(editable)"));
    body.append(lab);
    const ta = el("textarea", "tp-result") as HTMLTextAreaElement;
    ta.value = result;
    ta.rows = Math.min(14, Math.max(3, result.split("\n").length + 1));
    ta.setAttribute("aria-label", "Suggestion");
    body.append(ta);
    body.append(el("div", "tp-stats", `${state.sel.text.length} → ${result.length} chars`));
    if (!canReplace) body.append(el("div", "tp-info", "This text is not editable here. Use “Copy” and paste it where you need it."));
    wrap.append(body);

    const foot = el("div", "tp-foot");
    const chips = el("div", "tp-actions");
    for (const id of ACTION_IDS) {
      if (id !== state.action) chips.append(btn(ACTIONS[id].title, "tp-chip", () => openPanel(id, state.sel)));
    }
    foot.append(chips);
    const right = el("div", "tp-right");
    right.append(
      btn("Retry", "tp-btn", () => openPanel(state.action, state.sel)),
      btn("Copy", "tp-btn", async (e) => {
        const b = e.currentTarget as HTMLButtonElement;
        try {
          await navigator.clipboard.writeText(ta.value);
        } catch {
          ta.select();
          document.execCommand("copy");
        }
        flash(b, "Copied ✓");
      }),
    );
    if (canReplace) {
      const rep = btn("Replace ✓", "tp-btn tp-primary", () => {
        if (replaceSelection(state.sel, ta.value)) closePanel();
        else showPanel(renderError(state, "Could not replace the text (the page may have changed). Use Copy instead."));
      });
      rep.title = "Replace selected text (Ctrl/Cmd+Enter)";
      right.append(rep);
      ta.addEventListener("keydown", (e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
          e.preventDefault();
          rep.click();
        }
      });
    }
    foot.append(right);
    wrap.append(foot);
    setTimeout(() => ta.focus(), 0);
    return wrap;
  }

  function flash(button: HTMLButtonElement, text: string): void {
    const old = button.textContent;
    button.textContent = text;
    setTimeout(() => (button.textContent = old), 1200);
  }

  // ---------- Messages from background (context menu) ----------
  chrome.runtime.onMessage.addListener((raw: unknown) => {
    const msg = raw as OpenPanelMessage;
    if (msg?.type !== "TP_OPEN") return;
    let sel = captured;
    const menuText = msg.selectionText?.trim() ?? "";
    if (!sel || (menuText && sel.text.trim() !== menuText && !sel.text.includes(menuText))) {
      sel = capture() ?? (menuText ? { kind: "static", range: null, text: msg.selectionText, rect: null } : null);
    }
    openPanel(msg.action, sel);
  });

  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape" && panel && !panel.hidden) {
        closePanel();
        e.stopPropagation();
      }
    },
    true,
  );
  document.addEventListener("mousedown", (e) => {
    if (panel && !panel.hidden && !inHost(e) && panel.querySelector(".tp-result")) closePanel();
  });

  // ---------- helpers ----------
  function el(tag: string, cls?: string, text?: string): HTMLElement {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function btn(text: string, cls: string, onClick: (e: MouseEvent) => void): HTMLButtonElement {
    const b = el("button", cls, text) as HTMLButtonElement;
    b.type = "button";
    b.addEventListener("mousedown", (e) => e.preventDefault());
    b.addEventListener("click", onClick);
    return b;
  }
})();
