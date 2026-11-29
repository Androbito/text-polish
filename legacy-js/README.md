# Text Polish — Chrome extension

Select text on any page → **right-click → Text Polish → Proofread / Reformulate / Make professional / Shorten / Elaborate**
(or use the floating toolbar that appears over a selection). A panel shows the suggestion (editable);
click **Replace ✓** (or ⌘/Ctrl+Enter) to swap the selected text in place. **Copy** when the text isn't editable.

Works in `<input>`, `<textarea>`, contenteditable editors (Gmail, Notion, LinkedIn, Slack web, Google Docs *not* supported — it uses a canvas).

## Install (unpacked)
1. `chrome://extensions` → enable **Developer mode** → **Load unpacked** → pick this folder.
2. Click the extension icon (or right-click → Text Polish → Settings…) to configure the backend.

## Backend
- **Ollama (default, local & private)** — `http://localhost:11434`, default model `mimo-v2.6:latest`.
  Click *List installed models* in settings to pick another. If you get a 403/CORS error:
  `OLLAMA_ORIGINS="chrome-extension://*" ollama serve` (or `launchctl setenv OLLAMA_ORIGINS "chrome-extension://*"` then restart Ollama).
- **OpenAI-compatible** — OpenAI, OpenRouter, Groq, Mistral… set base URL, model and API key.

Options: output language (auto = same as input), temperature, toggle floating toolbar.

## Files
- `manifest.json` — MV3
- `background.js` — context menus, prompts, Ollama/OpenAI calls, output cleanup (`<think>` blocks, fences, quotes, "Here is…" prefixes)
- `content.js` — selection capture, floating toolbar, result panel (closed Shadow DOM), in-place replacement
- `options.html/js` — settings page
- `test/run.mjs` — runs the real background pipeline against live Ollama: `/opt/homebrew/opt/node@24/bin/node test/run.mjs`

## Error handling
Empty selection, >20k chars, unknown action, Ollama down, model missing (with the `ollama pull` hint), CORS 403,
401/402/429 from APIs, timeout (90 s), empty model output, selection drifted before replace (falls back to Copy).
