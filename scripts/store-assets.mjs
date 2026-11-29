/**
 * Generates everything needed for a Chrome Web Store submission into ./store and refreshes public/icons:
 *  - icons 16/32/48/128 (rendered from SVG)
 *  - 3 screenshots 1280×800 (real extension UI in Chromium, dist-e2e build with scripted real-Nano outputs)
 *  - small promo tile 440×280 and marquee 1400×560
 * Usage: node scripts/store-assets.mjs   (run `npm run build:e2e` first)
 */
import { chromium } from "@playwright/test";
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STORE = path.join(ROOT, "store");
mkdirSync(path.join(STORE, "icons"), { recursive: true });
mkdirSync(path.join(STORE, "screenshots"), { recursive: true });

// ---------- Icon (SVG) ----------
const iconSvg = (size) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 128 128">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2f81f7"/><stop offset="1" stop-color="#0a4fb8"/></linearGradient></defs>
  <rect x="8" y="8" width="112" height="112" rx="28" fill="url(#g)"/>
  <path d="M34 92 L82 44 L90 52 L42 100 L30 104 Z" fill="#fff"/>
  <path d="M86 40 L94 32 L104 42 L96 50 Z" fill="#ffd33d"/>
  <path d="M30 104 L42 100 L34 92 Z" fill="#c9d1d9"/>
  <path d="M46 36 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3z" fill="#fff" opacity=".9"/>
  <path d="M96 76 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2z" fill="#fff" opacity=".9"/>
</svg>`;
writeFileSync(path.join(STORE, "icons", "icon.svg"), iconSvg(128));

const browser = await chromium.launch({ channel: "chromium" });
const page = await browser.newPage({ deviceScaleFactor: 1 });

for (const size of [16, 32, 48, 128]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<body style="margin:0;background:transparent">${iconSvg(size)}</body>`);
  const buf = await page.locator("svg").screenshot({ omitBackground: true });
  writeFileSync(path.join(STORE, "icons", `icon${size}.png`), buf);
  writeFileSync(path.join(ROOT, "public", "icons", `icon${size}.png`), buf);
}
console.log("icons ✓");

// ---------- Promo tiles ----------
const tile = (w, h, big) => `<body style="margin:0;width:${w}px;height:${h}px;display:flex;align-items:center;gap:${big ? 56 : 28}px;padding:0 ${big ? 90 : 36}px;box-sizing:border-box;background:linear-gradient(135deg,#0d1117 0%,#102a4c 100%);font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#fff">
  <div style="flex:0 0 auto">${iconSvg(big ? 220 : 120)}</div>
  <div>
    <div style="font-size:${big ? 64 : 34}px;font-weight:700;letter-spacing:-.5px">Text Polish</div>
    <div style="font-size:${big ? 30 : 17}px;opacity:.9;margin-top:${big ? 14 : 8}px;line-height:1.3">Proofread, reformulate, shorten or elaborate any selected text — on-device, free, private.</div>
    ${big ? `<div style="margin-top:28px;display:flex;gap:12px;flex-wrap:wrap">${["Proofread", "Reformulate", "Make professional", "Shorten", "Elaborate"].map((t) => `<span style="font-size:22px;padding:8px 18px;border:1px solid rgba(255,255,255,.35);border-radius:999px;background:rgba(255,255,255,.08)">${t}</span>`).join("")}</div>` : ""}
  </div></body>`;
for (const [name, w, h, big] of [["promo-small-440x280.png", 440, 280, false], ["promo-marquee-1400x560.png", 1400, 560, true]]) {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(tile(w, h, big));
  writeFileSync(path.join(STORE, name), await page.screenshot());
}
await browser.close();
console.log("promo tiles ✓");

// ---------- Screenshots with the real extension UI ----------
const ext = path.join(ROOT, "dist-e2e");
const ctx = await chromium.launchPersistentContext(mkdtempSync(path.join(tmpdir(), "tp-shots-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 1,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});
let [sw] = ctx.serviceWorkers();
if (!sw) sw = await ctx.waitForEvent("serviceworker");

const demoHtml = `<!doctype html><html><head><meta charset="utf-8"><title>New message</title>
<style>body{margin:0;font-family:-apple-system,Segoe UI,Roboto,sans-serif;background:#f6f8fa;color:#1f2328}
.top{background:#fff;border-bottom:1px solid #d0d7de;padding:14px 28px;font-weight:600;display:flex;gap:16px;align-items:center}
.mail{max-width:820px;margin:36px auto;background:#fff;border:1px solid #d0d7de;border-radius:12px;box-shadow:0 2px 12px rgba(0,0,0,.06)}
.row{padding:12px 20px;border-bottom:1px solid #eaeef2;display:flex;gap:10px;color:#57606a}.row b{color:#1f2328}
textarea{width:100%;box-sizing:border-box;border:0;padding:20px;font:16px/1.6 inherit;min-height:260px;resize:none;outline:none;color:#1f2328}
</style></head><body>
<div class="top">✉️ Mail <span style="opacity:.5;font-weight:400">— New message</span></div>
<div class="mail"><div class="row"><span>To</span><b>john.carter@acme.com</b></div><div class="row"><span>Subject</span><b>Documents from yesterday</b></div>
<textarea id="ta">hey john, i hope ur doing good. i wanted to ask if u recieved the documents i sended yesterday becuase i didnt get any anwser from u.

yo also im gonna be late tomorrow, traffic is crazy on mondays. will catch up asap</textarea></div></body></html>`;
const demoPath = path.join(tmpdir(), "tp-demo.html");
writeFileSync(demoPath, demoHtml);

const setScript = async (s) => {
  await sw.evaluate(async (s) => {
    await globalThis.__textPolish.ensureOffscreen();
    await chrome.runtime.sendMessage({ type: "TP_FAKE_SCRIPT", script: s }).catch(() => undefined);
  }, s);
};
const menu = async (action, text) => {
  await sw.evaluate(
    async ({ action, text }) => {
      const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      globalThis.__textPolish.handleMenuClick({ menuItemId: `textpolish-${action}`, selectionText: text, frameId: 0 }, { id: tab.id });
    },
    { action, text },
  );
};

const p = await ctx.newPage();
await p.goto("file://" + demoPath);
await p.bringToFront();
const host = p.locator("#text-polish-host");

// Shot 1: floating toolbar over a selection
await p.locator("#ta").evaluate((el) => { el.focus(); el.setSelectionRange(0, 133); document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true })); });
await host.locator(".tp-toolbar").waitFor({ state: "visible" });
writeFileSync(path.join(STORE, "screenshots", "1-toolbar.png"), await p.screenshot());

// Shot 2: Proofread result (real Gemini Nano output, recorded on an M4 Mac)
await setScript({ responses: ["Hey John, I hope you're doing good. I wanted to ask if you received the documents I sent yesterday because I didn't get any answer from you."] });
await host.locator(".tp-toolbar button[data-action=proofread]").click();
await host.locator("textarea.tp-result").waitFor();
writeFileSync(path.join(STORE, "screenshots", "2-proofread.png"), await p.screenshot());

// Shot 3: Make professional on the whole message via context menu
await p.keyboard.press("Escape");
await p.locator("#ta").evaluate((el) => { el.focus(); el.select(); document.dispatchEvent(new Event("contextmenu", { bubbles: true })); });
await setScript({
  responses: [
    "Hi John,\n\nI hope you're doing well. I wanted to check whether you received the documents I sent yesterday, as I haven't heard back from you.\n\nPlease also note that I will be arriving late tomorrow because of heavy Monday traffic. I will catch up as soon as I arrive.",
  ],
});
await menu("professional", await p.locator("#ta").inputValue());
await host.locator("textarea.tp-result").waitFor();
writeFileSync(path.join(STORE, "screenshots", "3-professional.png"), await p.screenshot());

// Shot 4: settings page
const o = await ctx.newPage();
await o.goto(`chrome-extension://${new URL(sw.url()).host}/options.html`);
await o.locator("#statusTitle").waitFor();
await o.waitForTimeout(300);
writeFileSync(path.join(STORE, "screenshots", "4-settings.png"), await o.screenshot());

await ctx.close();
cpSync(path.join(STORE, "icons", "icon128.png"), path.join(STORE, "store-icon-128.png"));
console.log("screenshots ✓ →", STORE);
