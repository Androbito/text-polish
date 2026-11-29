# Chrome Web Store listing — Text Polish

## Store listing tab

**Name**: Text Polish — on-device proofreading & rewriting

**Summary (≤132 chars)**
Proofread, reformulate, shorten or elaborate any selected text with Chrome's built-in AI. Free, private, no account.

**Description**
Select text anywhere — an email in Gmail, a LinkedIn post, a form, a chat message — and let Text Polish improve it, right where you are.

✓ Proofread — fixes spelling, grammar and punctuation, keeps your voice
✓ Reformulate — says the same thing differently
✓ Make professional — polished, workplace-ready tone
✓ Shorten — same message, fewer words
✓ Elaborate — adds detail and structure

Review the suggestion, edit it if you like, then click Replace: the selected text is swapped in place. Works in inputs, text areas and rich editors (Gmail, Outlook web, LinkedIn, Notion, Slack, GitHub…). For text that isn't editable you get a Copy button.

PRIVATE BY DESIGN
Text Polish uses Gemini Nano, the language model built into Google Chrome, which runs entirely on your device. Your text never leaves your computer. No account, no API key, no subscription, no tracking, no servers. Works offline.

HOW TO USE
• Select text → floating toolbar appears → pick an action, or
• Right-click a selection → Text Polish → pick an action
• ⌘/Ctrl+Enter replaces, Esc closes

REQUIREMENTS
Chrome's on-device AI needs Chrome 138+ on Windows 10/11, macOS 13+, Linux or Chromebook Plus, with 22 GB free disk space and either 16 GB RAM + 4 CPU cores or a GPU with more than 4 GB VRAM. The first time, Chrome downloads the model (a few GB) — Text Polish guides you through it with one click. On machines that don't meet the requirements the extension says so clearly instead of failing silently.

Open source: https://github.com/Androbito/text-polish

**Category**: Productivity → Tools (or Workflow & Planning)
**Language**: English

**Assets** (in this folder)
- Icon 128×128: `store-icon-128.png`
- Screenshots 1280×800: `screenshots/1-toolbar.png`, `2-proofread.png`, `3-professional.png`, `4-settings.png`
- Small promo tile 440×280: `promo-small-440x280.png`
- Marquee 1400×560: `promo-marquee-1400x560.png`

## Privacy tab

**Single purpose description**
Rewrites the text the user selects (proofread, reformulate, make professional, shorten, elaborate) using Chrome's built-in on-device AI and replaces it on request.

**Permission justifications**
- `contextMenus`: adds "Text Polish → Proofread / Reformulate / …" to the right-click menu on selected text.
- `storage`: saves the user's preferences (output language, toolbar visibility, creativity).
- `offscreen`: hosts Chrome's Prompt API (LanguageModel) in an offscreen document, since it is not available in service workers.
- `clipboardWrite`: the "Copy" button, used when the selected text is not editable in place.
- `scripting`: on install/update, injects the content script once into already-open tabs so users don't have to reload them.
- Host permission (http/https): the content script shows the floating toolbar and result panel on the page and replaces the selected text when the user confirms. It only reads the current text selection.

**Remote code**: No, I am not using remote code. (All code is bundled; the model is a Chrome component.)

**Data usage** — tick NONE of the data types. Then certify:
- [x] I do not sell or transfer user data to third parties, outside of the approved use cases
- [x] I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- [x] I do not use or transfer user data to determine creditworthiness or for lending purposes

**Privacy policy URL**: https://androbito.github.io/text-polish/  (GitHub Pages from `docs/`; alternatively link `PRIVACY.md` on the repo)

## Distribution tab
Visibility: Public · Regions: all · Pricing: free

## Before you upload
1. `npm test` green, `npm run zip` → `text-polish.zip`
2. Developer account ($5 one-time) at https://chrome.google.com/webstore/devconsole
3. Upload the zip, fill the tabs above, submit. Review usually takes 1–3 days; extensions with broad host permissions can take longer.
