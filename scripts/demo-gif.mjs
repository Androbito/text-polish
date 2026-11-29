/**
 * Records a demo of the extension (real UI in Chromium, dist-e2e build with the real Gemini Nano outputs replayed)
 * and converts it to docs/demo.gif. Usage: npm run build:e2e && node scripts/demo-gif.mjs
 */
import { chromium } from "@playwright/test";
import { execSync } from "node:child_process";
import { mkdtempSync, renameSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ext = path.join(ROOT, "dist-e2e");
const W = 1000, H = 700;
const videoDir = mkdtempSync(path.join(tmpdir(), "tp-video-"));

const ctx = await chromium.launchPersistentContext(mkdtempSync(path.join(tmpdir(), "tp-demo-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: W, height: H },
  deviceScaleFactor: 1,
  recordVideo: { dir: videoDir, size: { width: W, height: H } },
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});
let [sw] = ctx.serviceWorkers();
if (!sw) sw = await ctx.waitForEvent("serviceworker");

const demo = `<!doctype html><html><head><meta charset="utf-8"><title>New message</title>
<style>body{margin:0;font-family:"Helvetica Neue",Helvetica,Arial,sans-serif;background:#f6f8fa;color:#1f2328}
.top{background:#fff;border-bottom:1px solid #d0d7de;padding:12px 24px;font-weight:600;display:flex;gap:12px;align-items:center}
.mail{max-width:760px;margin:26px auto;background:#fff;border:1px solid #d0d7de;border-radius:12px;box-shadow:0 2px 12px rgba(0,0,0,.06)}
.row{padding:11px 18px;border-bottom:1px solid #eaeef2;display:flex;gap:10px;color:#57606a}.row b{color:#1f2328}
textarea{width:100%;box-sizing:border-box;border:0;padding:18px;font:16px/1.6 "Helvetica Neue",Helvetica,Arial,sans-serif;min-height:200px;resize:none;outline:none;color:#1f2328}
#cursor{position:fixed;width:18px;height:18px;pointer-events:none;z-index:2147483647;transition:left .35s ease,top .35s ease;filter:drop-shadow(0 1px 2px rgba(0,0,0,.4))}
</style></head><body>
<div class="top">✉️ Mail <span style="opacity:.5;font-weight:400">— New message</span></div>
<div class="mail"><div class="row"><span>To</span><b>john.carter@acme.com</b></div><div class="row"><span>Subject</span><b>Documents from yesterday</b></div>
<textarea id="ta"></textarea></div>
<svg id="cursor" viewBox="0 0 24 24" style="left:40px;top:40px"><path d="M5 3l14 8-6 1.5L9 20z" fill="#111" stroke="#fff" stroke-width="1.5"/></svg>
</body></html>`;
const demoPath = path.join(tmpdir(), "tp-demo-gif.html");
writeFileSync(demoPath, demo);

const p = await ctx.newPage();
await p.goto("file://" + demoPath);
await p.bringToFront();
const host = p.locator("#text-polish-host");
const sleep = (ms) => p.waitForTimeout(ms);

// fake cursor helpers (headless videos don't show the real pointer)
const moveTo = async (x, y) => { await p.evaluate(([x, y]) => { const c = document.getElementById("cursor"); c.style.left = x + "px"; c.style.top = y + "px"; }, [x, y]); await sleep(450); };
const clickLocator = async (loc) => {
  const b = await loc.boundingBox();
  await moveTo(b.x + b.width / 2, b.y + b.height / 2);
  await p.evaluate(() => { const c = document.getElementById("cursor"); c.style.transform = "scale(.8)"; setTimeout(() => (c.style.transform = ""), 120); });
  await loc.click();
};
const setScript = (s) => sw.evaluate(async (s) => { await globalThis.__textPolish.ensureOffscreen(); await chrome.runtime.sendMessage({ type: "TP_FAKE_SCRIPT", script: s }).catch(() => undefined); }, s);

// 1. type a sloppy message
const ta = p.locator("#ta");
await sleep(600);
await clickLocator(ta);
const text = "hey john, i hope ur doing good. i wanted to ask if u recieved the documents i sended yesterday becuase i didnt get any anwser from u.";
await ta.pressSequentially(text, { delay: 28 });
await sleep(500);

// 2. select all → toolbar appears
await ta.evaluate((el) => { el.select(); document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true })); });
await host.locator(".tp-toolbar").waitFor({ state: "visible" });
await sleep(900);

// 3. click Proofread → loading → result (real Gemini Nano output, ~1.2 s like on-device)
await setScript({ delayMs: 1200, responses: ["Hey John, I hope you're doing good. I wanted to ask if you received the documents I sent yesterday because I didn't get any answer from you."] });
await clickLocator(host.locator(".tp-toolbar button[data-action=proofread]"));
await host.locator("textarea.tp-result").waitFor();
await sleep(1800);

// 4. try "Make professional" chip
await setScript({ delayMs: 1400, responses: ["Hi John,\n\nI hope you're doing well. I wanted to check whether you received the documents I sent yesterday, as I haven't heard back from you.\n\nBest regards"] });
await ta.evaluate((el) => el.select());
await clickLocator(host.locator(".tp-panel .tp-chip", { hasText: "Make professional" }));
await sleep(400);
await host.locator("textarea.tp-result").waitFor();
await sleep(2000);

// 5. Replace
await clickLocator(host.locator(".tp-panel button", { hasText: "Replace" }));
await sleep(2200);

const video = p.video();
await p.close();
await ctx.close();

// convert → gif (palette-optimised, 12 fps). Use this page's video: the persistent context's initial blank tab is recorded too.
const src = await video.path();
mkdirSync(path.join(ROOT, "docs"), { recursive: true });
const out = path.join(ROOT, "docs", "demo.gif");
execSync(`ffmpeg -y -loglevel error -i "${src}" -vf "fps=12,scale=${W}:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=128:stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle" "${out}"`);
renameSync(src, path.join(ROOT, "docs", "demo.webm"));
console.log("gif →", out);
