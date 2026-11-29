# Text Polish — Chrome extension (on-device AI)

Select text on any page → **right-click → Text Polish → Proofread / Reformulate / Make professional / Shorten / Elaborate**
(or use the floating toolbar over a selection). A panel shows the suggestion (editable); **Replace ✓** (⌘/Ctrl+Enter)
swaps the selected text in place; **Copy** when the text isn't editable.

![Text Polish demo: proofread and make professional, then replace](docs/demo.gif)

Runs entirely **on the user's device** with Chrome's built-in Gemini Nano (Prompt API). Free, private, no account, no API key,
no server. Nothing is installed outside Chrome; Chrome downloads its own model once (a few GB).

Works in `<input>`, `<textarea>` and contenteditable editors (Gmail, LinkedIn, Notion, Slack web…). Google Docs (canvas) is not supported.

## Requirements (Chrome's, for the Prompt API)
Google Chrome 138+ desktop · Windows 10/11, macOS 13+, Linux, Chromebook Plus · 22 GB free disk · 16 GB RAM + 4 cores **or** GPU > 4 GB VRAM.
Unsupported machines get an explicit "Not supported on this machine" message in the panel and on the settings page.

## Install (unpacked)
```
npm install && npm run build
```
`chrome://extensions` → Developer mode → **Load unpacked** → `dist/`. Open the extension's settings page: it shows the model status,
a one-click **Enable on-device AI** (first-time download, needs a user click) and **Run a quick test**.

## Architecture
```
src/background.ts        MV3 service worker: context menus, messaging, settings, offscreen-document lifecycle
src/offscreen.ts         offscreen document hosting the Prompt API (not exposed to service workers)
src/ai/nano.ts           NanoClient: availability gate, session reuse (clone per request), timeout, refusal detection + retry,
                         DOMException → friendly messages
src/ai/language-model.ts typings for Chrome's LanguageModel
src/ai/fake-language-model.ts deterministic fake, compiled ONLY into dist-e2e (define __TP_FAKE_LM__)
src/content/*            selection capture, floating toolbar, result panel (open Shadow DOM), in-place replacement
src/options.ts           settings page
src/shared/*             action prompts, output cleaner, types
```
Notes: offscreen documents cannot use `chrome.storage` → settings travel with each request. Output is cleaned of labels,
preambles, quotes and fences; a reply/refusal is detected and retried once with higher temperature.

## Tests
```
npm run typecheck      # tsc strict
npm run test:unit      # vitest: cleaner, refusal detector, NanoClient against a scripted fake (34 tests)
npm run test:e2e       # Playwright: real extension in Chromium (channel "chromium") with the fake model (16 tests)
npm test               # all of the above
```
E2E covers: toolbar → proofread → replace (+ input events), context-menu path (handler invoked from the service worker — native
menus can't be clicked), contenteditable, static text copy-only, editable suggestion + ⌘Enter, action chips, refusal retry,
persistent refusal error, model-not-downloaded → Open settings, unsupported machine message, Esc/click-outside, toolbar toggle,
options page states and persistence.

Real model: Chrome ≥137 refuses `--load-extension`, and Chromium has no Gemini Nano, so the real-model check runs the production
`NanoClient` pipeline as a localhost page in the user's Chrome: `node scripts/real-nano/server.mjs out.json` then open
`http://127.0.0.1:8731/` (bundle with `npx esbuild scripts/real-nano/bench.ts --bundle --outfile=scripts/real-nano/bench.js --define:__TP_FAKE_LM__=false`).
Last run on an M4 Mac: 7/7 correct, 0.6–2 s per request after a ~15 s first-call model load.

## Publish
`npm run zip` → `text-polish.zip`; `npm run store-assets` regenerates icons, screenshots and promo tiles into `store/`; `npm run demo-gif` re-records `docs/demo.gif`.
`store/LISTING.md` has the complete listing copy, permission justifications and data-disclosure answers; `PRIVACY.md` is the privacy policy
(published via GitHub Pages from `docs/`). Permissions: `contextMenus`, `storage`, `offscreen`, `clipboardWrite`, `scripting` + http/https host
access (content script; also used once on install to activate already-open tabs so users never need to reload).

## Privacy
Everything runs on-device. No servers, accounts, keys, analytics or data collection — see `PRIVACY.md`.

## License
MIT.

`legacy-js/` holds the first JavaScript version (Ollama/OpenAI-compatible backends) for reference.
