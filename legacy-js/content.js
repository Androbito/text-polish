// Text Polish — content script
// Tracks the current selection, shows a floating toolbar + result panel (Shadow DOM),
// and replaces the selected text in inputs, textareas, contenteditable or copies otherwise.

(() => {
  if (window.__textPolishLoaded) return;
  window.__textPolishLoaded = true;

  const ACTION_TITLES = {
    proofread: "Proofread",
    reformulate: "Reformulate",
    professional: "Professional",
    shorten: "Shorten",
    elaborate: "Elaborate",
  };

  let settings = { showToolbar: true };
  chrome.runtime.sendMessage({ type: "TP_GET_SETTINGS" }, (r) => {
    if (r?.ok) settings = r.settings;
  });
  chrome.storage.onChanged.addListener(() => {
    chrome.runtime.sendMessage({ type: "TP_GET_SETTINGS" }, (r) => {
      if (r?.ok) settings = r.settings;
    });
  });

  // ---------- Selection capture ----------
  // Captured at mouseup / keyup / contextmenu so it survives focus moving to our panel.
  let captured = null; // { kind, element?, start?, end?, range?, text, rect }

  function isTextField(el) {
    if (!el) return false;
    if (el.tagName === "TEXTAREA") return true;
    if (el.tagName === "INPUT") {
      const t = (el.type || "text").toLowerCase();
      return ["text", "search", "url", "tel", "email", "password", ""].includes(t);
    }
    return false;
  }

  function captureSelection() {
    const active = document.activeElement;
    if (isTextField(active)) {
      const start = active.selectionStart ?? 0;
      const end = active.selectionEnd ?? 0;
      if (end > start) {
        const text = active.value.slice(start, end);
        const rect = active.getBoundingClientRect();
        captured = { kind: "field", element: active, start, end, text, rect };
        return captured;
      }
      captured = null;
      return null;
    }
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
      captured = null;
      return null;
    }
    const range = sel.getRangeAt(0).cloneRange();
    const text = sel.toString();
    if (!text.trim()) {
      captured = null;
      return null;
    }
    const rect = range.getBoundingClientRect();
    const editableHost = findEditableHost(range.commonAncestorContainer);
    captured = {
      kind: editableHost ? "editable" : "static",
      element: editableHost,
      range,
      text,
      rect,
    };
    return captured;
  }

  function findEditableHost(node) {
    let n = node?.nodeType === Node.TEXT_NODE ? node.parentElement : node;
    while (n && n !== document.documentElement) {
      if (n.isContentEditable) return n;
      n = n.parentElement;
    }
    return null;
  }

  // ---------- Shadow root UI ----------
  let host, shadow, toolbar, panel;

  function ensureUI() {
    if (host) return;
    host = document.createElement("div");
    host.id = "text-polish-host";
    host.style.cssText = "all:initial;position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647;";
    shadow = host.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = CSS;
    shadow.appendChild(style);

    toolbar = document.createElement("div");
    toolbar.className = "tp-toolbar";
    toolbar.hidden = true;
    for (const [id, title] of Object.entries(ACTION_TITLES)) {
      const b = document.createElement("button");
      b.className = "tp-tb-btn";
      b.textContent = title;
      b.dataset.action = id;
      b.addEventListener("mousedown", (e) => e.preventDefault()); // keep selection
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
    panel.hidden = true;
    shadow.appendChild(panel);

    (document.body || document.documentElement).appendChild(host);
  }

  // ---------- Toolbar ----------
  let toolbarTimer = null;
  function maybeShowToolbar() {
    if (!settings.showToolbar) return;
    clearTimeout(toolbarTimer);
    toolbarTimer = setTimeout(() => {
      const c = captureSelection();
      if (!c || (panel && !panel.hidden)) return hideToolbar();
      if (c.text.trim().length < 3) return hideToolbar();
      ensureUI();
      const r = c.rect;
      if (!r || (r.width === 0 && r.height === 0)) return hideToolbar();
      toolbar.hidden = false;
      // position above the selection, clamped to viewport
      const tw = toolbar.offsetWidth || 320;
      let left = r.left + r.width / 2 - tw / 2;
      left = Math.max(8, Math.min(left, window.innerWidth - tw - 8));
      let top = r.top - 40;
      if (top < 8) top = r.bottom + 8;
      toolbar.style.left = `${left}px`;
      toolbar.style.top = `${top}px`;
    }, 120);
  }

  function hideToolbar() {
    if (toolbar) toolbar.hidden = true;
  }

  document.addEventListener("mouseup", (e) => {
    if (host && e.composedPath().includes(host)) return;
    maybeShowToolbar();
  });
  document.addEventListener("keyup", (e) => {
    if (e.key === "Shift" || e.key.startsWith("Arrow") || (e.shiftKey && e.key.length === 1)) maybeShowToolbar();
  });
  document.addEventListener("mousedown", (e) => {
    if (host && e.composedPath().includes(host)) return;
    hideToolbar();
  });
  document.addEventListener("contextmenu", () => captureSelection(), true);
  document.addEventListener("scroll", hideToolbar, true);
  window.addEventListener("resize", hideToolbar);

  // ---------- Panel ----------
  let currentJob = 0;

  function openPanel(action, sel) {
    ensureUI();
    hideToolbar();
    if (!sel || !sel.text.trim()) {
      sel = captureSelection();
    }
    if (!sel) {
      showPanel(renderMessage("No text selected.", "error"));
      return;
    }
    const job = ++currentJob;
    const state = { action, sel, result: null };
    showPanel(renderLoading(state));

    chrome.runtime.sendMessage({ type: "TP_RUN", action, text: sel.text }, (resp) => {
      if (job !== currentJob) return;
      if (chrome.runtime.lastError) {
        showPanel(renderError(state, chrome.runtime.lastError.message));
        return;
      }
      if (!resp?.ok) {
        showPanel(renderError(state, resp?.error || "Unknown error"));
        return;
      }
      state.result = resp.result;
      showPanel(renderResult(state));
    });
  }

  function showPanel(contentEl) {
    panel.replaceChildren(contentEl);
    panel.hidden = false;
    positionPanel();
  }

  function positionPanel() {
    const r = captured?.rect;
    const pw = Math.min(520, window.innerWidth - 24);
    panel.style.width = `${pw}px`;
    let left = r ? r.left : window.innerWidth / 2 - pw / 2;
    left = Math.max(12, Math.min(left, window.innerWidth - pw - 12));
    let top = r ? r.bottom + 10 : 80;
    const ph = panel.offsetHeight || 260;
    if (top + ph > window.innerHeight - 12) top = Math.max(12, (r ? r.top : window.innerHeight / 2) - ph - 10);
    if (top + ph > window.innerHeight - 12) top = Math.max(12, window.innerHeight - ph - 12);
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
  }

  function closePanel() {
    currentJob++;
    if (panel) panel.hidden = true;
  }

  function header(state, subtitle) {
    const h = el("div", "tp-head");
    const t = el("div", "tp-title");
    t.append(el("span", "tp-logo", "✎"), " Text Polish ", el("span", "tp-badge", ACTION_TITLES[state.action] || ""));
    const close = el("button", "tp-icon", "✕");
    close.title = "Close (Esc)";
    close.addEventListener("click", closePanel);
    h.append(t, close);
    if (subtitle) h.append(el("div", "tp-sub", subtitle));
    return h;
  }

  function renderLoading(state) {
    const wrap = el("div");
    wrap.append(header(state));
    const body = el("div", "tp-body");
    body.append(el("div", "tp-label", "Original"), el("div", "tp-orig", state.sel.text));
    const ld = el("div", "tp-loading");
    ld.append(el("span", "tp-spinner"), " Working…");
    body.append(ld);
    wrap.append(body);
    const foot = el("div", "tp-foot");
    const cancel = btn("Cancel", "tp-btn", closePanel);
    foot.append(cancel);
    wrap.append(foot);
    return wrap;
  }

  function renderError(state, message) {
    const wrap = el("div");
    wrap.append(header(state));
    const body = el("div", "tp-body");
    body.append(el("div", "tp-error", message));
    wrap.append(body);
    const foot = el("div", "tp-foot");
    foot.append(
      btn("Settings", "tp-btn", () => chrome.runtime.sendMessage({ type: "TP_OPEN_OPTIONS" })),
      btn("Retry", "tp-btn", () => openPanel(state.action, state.sel)),
      btn("Close", "tp-btn", closePanel)
    );
    wrap.append(foot);
    return wrap;
  }

  function renderMessage(message, cls) {
    const wrap = el("div");
    const h = el("div", "tp-head");
    h.append(el("div", "tp-title", "Text Polish"));
    const close = el("button", "tp-icon", "✕");
    close.addEventListener("click", closePanel);
    h.append(close);
    wrap.append(h);
    const body = el("div", "tp-body");
    body.append(el("div", cls === "error" ? "tp-error" : "tp-info", message));
    wrap.append(body);
    return wrap;
  }

  function renderResult(state) {
    const canReplace = state.sel.kind !== "static";
    const wrap = el("div");
    wrap.append(header(state));
    const body = el("div", "tp-body");

    body.append(el("div", "tp-label", "Original"), el("div", "tp-orig", state.sel.text));

    const lab = el("div", "tp-label");
    lab.append("Suggestion ", el("span", "tp-hint", "(editable)"));
    body.append(lab);
    const ta = el("textarea", "tp-result");
    ta.value = state.result;
    ta.rows = Math.min(14, Math.max(3, state.result.split("\n").length + 1));
    body.append(ta);

    const diffStats = el("div", "tp-stats");
    diffStats.textContent = `${state.sel.text.length} → ${state.result.length} chars`;
    body.append(diffStats);

    if (!canReplace) {
      body.append(
        el("div", "tp-info", "This text is not editable here. Use “Copy” and paste it where you need it.")
      );
    }
    wrap.append(body);

    const foot = el("div", "tp-foot");
    const actionsRow = el("div", "tp-actions");
    // quick re-run with another action on the same selection
    for (const [id, title] of Object.entries(ACTION_TITLES)) {
      if (id === state.action) continue;
      actionsRow.append(btn(title, "tp-chip", () => openPanel(id, state.sel)));
    }
    foot.append(actionsRow);
    const right = el("div", "tp-right");
    right.append(
      btn("Retry", "tp-btn", () => openPanel(state.action, state.sel)),
      btn("Copy", "tp-btn", async (e) => {
        try {
          await navigator.clipboard.writeText(ta.value);
          flash(e.currentTarget, "Copied ✓");
        } catch {
          ta.select();
          document.execCommand("copy");
          flash(e.currentTarget, "Copied ✓");
        }
      })
    );
    if (canReplace) {
      const rep = btn("Replace ✓", "tp-btn tp-primary", () => {
        const ok = replaceSelection(state.sel, ta.value);
        if (ok) closePanel();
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

  function flash(button, text) {
    const old = button.textContent;
    button.textContent = text;
    setTimeout(() => (button.textContent = old), 1200);
  }

  // ---------- Replacement ----------
  function replaceSelection(sel, newText) {
    try {
      if (sel.kind === "field") {
        const elem = sel.element;
        if (!elem || !elem.isConnected) return false;
        elem.focus();
        // Guard: the field may have changed since capture; re-validate the slice.
        const current = elem.value.slice(sel.start, sel.end);
        if (current !== sel.text) {
          const idx = elem.value.indexOf(sel.text);
          if (idx === -1) return false;
          sel.start = idx;
          sel.end = idx + sel.text.length;
        }
        elem.setSelectionRange(sel.start, sel.end);
        // execCommand keeps undo history + fires input events in React/Vue apps
        let done = false;
        try {
          done = document.execCommand("insertText", false, newText);
        } catch {
          done = false;
        }
        if (!done || elem.value.slice(sel.start, sel.start + newText.length) !== newText) {
          elem.setRangeText(newText, sel.start, sel.end, "end");
          elem.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: newText }));
          elem.dispatchEvent(new Event("change", { bubbles: true }));
        }
        return true;
      }
      if (sel.kind === "editable") {
        const hostEl = sel.element;
        if (!hostEl || !hostEl.isConnected) return false;
        hostEl.focus();
        const s = window.getSelection();
        s.removeAllRanges();
        s.addRange(sel.range);
        if (s.toString() !== sel.text) {
          // selection drifted — bail out rather than overwrite wrong text
          if (s.toString().trim() !== sel.text.trim()) return false;
        }
        let done = false;
        try {
          done = document.execCommand("insertText", false, newText);
        } catch {
          done = false;
        }
        if (!done) {
          sel.range.deleteContents();
          const lines = newText.split("\n");
          const frag = document.createDocumentFragment();
          lines.forEach((line, i) => {
            frag.appendChild(document.createTextNode(line));
            if (i < lines.length - 1) frag.appendChild(document.createElement("br"));
          });
          sel.range.insertNode(frag);
          hostEl.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: newText }));
        }
        return true;
      }
      return false;
    } catch (e) {
      console.warn("[Text Polish] replace failed", e);
      return false;
    }
  }

  // ---------- Messages from background ----------
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === "TP_OPEN") {
      // Prefer our captured selection (has element/range); fall back to the menu's text.
      let sel = captured;
      if (!sel || (msg.selectionText && sel.text.trim() !== msg.selectionText.trim() && !sel.text.includes(msg.selectionText.trim()))) {
        sel = captureSelection() || (msg.selectionText ? { kind: "static", text: msg.selectionText, rect: null } : null);
      }
      openPanel(msg.action, sel);
    }
  });

  // Esc closes, clicks outside close
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape" && panel && !panel.hidden) {
        closePanel();
        e.stopPropagation();
      }
    },
    true
  );
  document.addEventListener("mousedown", (e) => {
    if (panel && !panel.hidden && host && !e.composedPath().includes(host)) {
      // don't close while loading — user may be selecting elsewhere; close only if result shown
      if (panel.querySelector(".tp-result")) closePanel();
    }
  });

  // ---------- helpers ----------
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function btn(text, cls, onClick) {
    const b = el("button", cls, text);
    b.type = "button";
    b.addEventListener("mousedown", (e) => e.preventDefault());
    b.addEventListener("click", onClick);
    return b;
  }

  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .tp-toolbar, .tp-panel {
      position: fixed; font: 13px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      color: #1f2328; background: #fff; border: 1px solid #d0d7de; border-radius: 10px;
      box-shadow: 0 8px 28px rgba(0,0,0,.18); z-index: 2147483647;
    }
    @media (prefers-color-scheme: dark) {
      .tp-toolbar, .tp-panel { color: #e6edf3; background: #1c2128; border-color: #3d444d; }
      .tp-orig { background: #22272e !important; }
      .tp-result { background: #0d1117 !important; color: #e6edf3 !important; border-color: #3d444d !important; }
      .tp-btn, .tp-chip, .tp-tb-btn { background: #2d333b !important; color: #e6edf3 !important; border-color: #444c56 !important; }
      .tp-btn:hover, .tp-chip:hover, .tp-tb-btn:hover { background: #373e47 !important; }
      .tp-primary { background: #238636 !important; border-color: #2ea043 !important; color: #fff !important; }
      .tp-head { border-color: #3d444d !important; }
      .tp-foot { border-color: #3d444d !important; }
    }
    .tp-toolbar { display: flex; gap: 2px; padding: 4px; }
    .tp-toolbar[hidden], .tp-panel[hidden] { display: none; }
    .tp-tb-btn { font: inherit; font-size: 12px; padding: 4px 8px; border: 1px solid transparent; border-radius: 6px; background: #fff; color: inherit; cursor: pointer; white-space: nowrap; }
    .tp-tb-btn:hover { background: #f3f4f6; border-color: #d0d7de; }
    .tp-panel { max-height: 80vh; display: flex; flex-direction: column; overflow: hidden; }
    .tp-panel > div { display: flex; flex-direction: column; max-height: 80vh; }
    .tp-head { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; padding: 10px 12px; border-bottom: 1px solid #d0d7de; cursor: default; }
    .tp-title { font-weight: 600; display: flex; align-items: center; gap: 6px; }
    .tp-logo { color: #0969da; font-size: 15px; }
    .tp-badge { font-weight: 500; font-size: 11px; padding: 1px 7px; border-radius: 999px; background: #ddf4ff; color: #0969da; }
    .tp-icon { font: inherit; border: 0; background: transparent; color: inherit; cursor: pointer; padding: 2px 6px; border-radius: 6px; opacity: .7; }
    .tp-icon:hover { opacity: 1; background: rgba(127,127,127,.15); }
    .tp-body { padding: 10px 12px; overflow: auto; display: flex; flex-direction: column; gap: 6px; }
    .tp-label { font-size: 11px; text-transform: uppercase; letter-spacing: .04em; opacity: .65; margin-top: 4px; }
    .tp-hint { text-transform: none; letter-spacing: 0; }
    .tp-orig { max-height: 90px; overflow: auto; white-space: pre-wrap; word-break: break-word; background: #f6f8fa; border-radius: 6px; padding: 6px 8px; font-size: 12px; opacity: .85; }
    .tp-result { font: inherit; width: 100%; resize: vertical; min-height: 70px; padding: 8px; border: 1px solid #d0d7de; border-radius: 6px; background: #fff; color: inherit; outline: none; white-space: pre-wrap; }
    .tp-result:focus { border-color: #0969da; box-shadow: 0 0 0 2px rgba(9,105,218,.25); }
    .tp-stats { font-size: 11px; opacity: .6; text-align: right; }
    .tp-loading { display: flex; align-items: center; gap: 8px; padding: 14px 4px; opacity: .8; }
    .tp-spinner { width: 14px; height: 14px; border: 2px solid rgba(9,105,218,.25); border-top-color: #0969da; border-radius: 50%; animation: tp-spin .8s linear infinite; display: inline-block; }
    @keyframes tp-spin { to { transform: rotate(360deg); } }
    .tp-error { background: #ffebe9; color: #a40e26; border: 1px solid #ff818266; border-radius: 6px; padding: 8px 10px; white-space: pre-wrap; }
    .tp-info { background: #fff8c5; color: #4d2d00; border: 1px solid #d4a72c66; border-radius: 6px; padding: 6px 10px; font-size: 12px; }
    .tp-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; padding: 8px 12px; border-top: 1px solid #d0d7de; }
    .tp-actions { display: flex; gap: 4px; flex-wrap: wrap; }
    .tp-right { display: flex; gap: 6px; margin-left: auto; }
    .tp-btn, .tp-chip { font: inherit; padding: 5px 11px; border: 1px solid #d0d7de; border-radius: 6px; background: #f6f8fa; color: inherit; cursor: pointer; }
    .tp-chip { font-size: 11px; padding: 3px 8px; border-radius: 999px; }
    .tp-btn:hover, .tp-chip:hover { background: #eaeef2; }
    .tp-primary { background: #1f883d; border-color: #1f883d; color: #fff; font-weight: 600; }
    .tp-primary:hover { background: #1a7f37; }
  `;
})();
