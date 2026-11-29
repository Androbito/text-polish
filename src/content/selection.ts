/** Capture and later restore/replace the user's selection. */

export type Captured =
  | { kind: "field"; element: HTMLInputElement | HTMLTextAreaElement; start: number; end: number; text: string; rect: DOMRect }
  | { kind: "editable"; element: HTMLElement; range: Range; text: string; rect: DOMRect }
  | { kind: "static"; range: Range | null; text: string; rect: DOMRect | null };

const TEXT_INPUT_TYPES = new Set(["text", "search", "url", "tel", "email", "password", ""]);

export function isTextField(el: Element | null): el is HTMLInputElement | HTMLTextAreaElement {
  if (!el) return false;
  if (el.tagName === "TEXTAREA") return true;
  if (el.tagName === "INPUT") return TEXT_INPUT_TYPES.has(((el as HTMLInputElement).type || "text").toLowerCase());
  return false;
}

export function findEditableHost(node: Node | null): HTMLElement | null {
  let n: Element | null = node?.nodeType === Node.TEXT_NODE ? node.parentElement : (node as Element | null);
  while (n && n !== document.documentElement) {
    if ((n as HTMLElement).isContentEditable) return n as HTMLElement;
    n = n.parentElement;
  }
  return null;
}

/** Snapshot the current selection (call on mouseup/keyup/contextmenu, before focus moves to our panel). */
export function captureSelection(): Captured | null {
  const active = document.activeElement;
  if (isTextField(active)) {
    const start = active.selectionStart ?? 0;
    const end = active.selectionEnd ?? 0;
    if (end > start) {
      return { kind: "field", element: active, start, end, text: active.value.slice(start, end), rect: active.getBoundingClientRect() };
    }
    return null;
  }
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
  const range = sel.getRangeAt(0).cloneRange();
  const text = sel.toString();
  if (!text.trim()) return null;
  const rect = range.getBoundingClientRect();
  const host = findEditableHost(range.commonAncestorContainer);
  return host ? { kind: "editable", element: host, range, text, rect } : { kind: "static", range, text, rect };
}

function execInsertText(text: string): boolean {
  try {
    return document.execCommand("insertText", false, text);
  } catch {
    return false;
  }
}

/** Replace the captured selection with newText. Returns false if the page changed underneath us. */
export function replaceSelection(sel: Captured, newText: string): boolean {
  try {
    if (sel.kind === "field") {
      const el = sel.element;
      if (!el.isConnected) return false;
      el.focus();
      let { start, end } = sel;
      if (el.value.slice(start, end) !== sel.text) {
        const idx = el.value.indexOf(sel.text);
        if (idx === -1) return false;
        start = idx;
        end = idx + sel.text.length;
      }
      el.setSelectionRange(start, end);
      // execCommand keeps the undo stack and fires the input events React/Vue listen to
      const done = execInsertText(newText) && el.value.slice(start, start + newText.length) === newText;
      if (!done) {
        el.setRangeText(newText, start, end, "end");
        el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: newText }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      }
      return true;
    }
    if (sel.kind === "editable") {
      const host = sel.element;
      if (!host.isConnected) return false;
      host.focus();
      const s = window.getSelection();
      if (!s) return false;
      s.removeAllRanges();
      s.addRange(sel.range);
      if (s.toString().trim() !== sel.text.trim()) return false; // selection drifted — never overwrite the wrong text
      if (!execInsertText(newText)) {
        sel.range.deleteContents();
        const frag = document.createDocumentFragment();
        newText.split("\n").forEach((line, i, arr) => {
          frag.appendChild(document.createTextNode(line));
          if (i < arr.length - 1) frag.appendChild(document.createElement("br"));
        });
        sel.range.insertNode(frag);
        host.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: newText }));
      }
      return true;
    }
    return false;
  } catch (e) {
    console.warn("[Text Polish] replace failed", e);
    return false;
  }
}
