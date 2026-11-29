import { test as base, chromium, type BrowserContext, type Page, type Worker } from "@playwright/test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, "../..");
export const PAGES = path.join(here, "pages");

export interface ExtFixtures {
  context: BrowserContext;
  extensionId: string;
  sw: Worker;
  page: Page;
  /** Trigger the "Text Polish → <action>" context-menu handler for the current page (native menus can't be clicked). */
  menu: (action: string, selectionText: string, page?: Page) => Promise<void>;
  /** Script the fake LanguageModel (dist-e2e builds only). */
  script: (s: FakeScript) => Promise<void>;
  optionsPage: () => Promise<Page>;
}

export interface FakeScript {
  availability?: "available" | "downloadable" | "downloading" | "unavailable";
  responses?: string[];
  failCreate?: string;
  delayMs?: number;
}

export function extensionDir(): string {
  return path.join(ROOT, process.env.TP_DIST ?? "dist-e2e");
}

export const test = base.extend<ExtFixtures>({
  // eslint-disable-next-line no-empty-pattern
  context: async ({}, use) => {
    const ext = extensionDir();
    const userDataDir = mkdtempSync(path.join(tmpdir(), "tp-e2e-"));
    const context = await chromium.launchPersistentContext(userDataDir, {
      channel: (process.env.TP_CHANNEL as "chrome" | "chromium" | undefined) ?? "chromium", // headless shell can't load extensions
      headless: process.env.TP_HEADFUL ? false : true,
      args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
    });
    await use(context);
    await context.close();
  },
  sw: async ({ context }, use) => {
    let [sw] = context.serviceWorkers();
    if (!sw) sw = await context.waitForEvent("serviceworker");
    await use(sw);
  },
  extensionId: async ({ sw }, use) => {
    await use(new URL(sw.url()).host);
  },
  page: async ({ context }, use) => {
    const page = await context.newPage();
    await use(page);
    await page.close();
  },
  menu: async ({ sw, page }, use) => {
    await use(async (action, selectionText, target = page) => {
      await target.bringToFront();
      await sw.evaluate(
        async ({ action, selectionText }) => {
          // Without the "tabs" permission, tab URLs are hidden; the test brought the page to front, so use the active tab.
          const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
          if (!tab?.id) throw new Error("no active tab");
          (globalThis as unknown as { __textPolish: { handleMenuClick: (i: unknown, t: unknown) => void } }).__textPolish.handleMenuClick(
            { menuItemId: `textpolish-${action}`, selectionText, frameId: 0 },
            { id: tab.id },
          );
        },
        { action, selectionText },
      );
    });
  },
  script: async ({ sw }, use) => {
    await use(async (s) => {
      await sw.evaluate(async (s) => {
        await chrome.storage.local.set({ __tpFake: s }); // visible extension pages (options) read this
        const hook = (globalThis as unknown as { __textPolish: { ensureOffscreen: () => Promise<void> } }).__textPolish;
        await hook.ensureOffscreen(); // offscreen docs have no chrome.storage → deliver by message
        await chrome.runtime.sendMessage({ type: "TP_FAKE_SCRIPT", script: s }).catch(() => undefined);
      }, s);
    });
  },
  optionsPage: async ({ context, extensionId }, use) => {
    await use(async () => {
      const p = await context.newPage();
      await p.goto(`chrome-extension://${extensionId}/options.html`);
      return p;
    });
  },
});

export const expect = test.expect;

export const pageUrl = (name: string): string => "file://" + path.join(PAGES, name);

/** Locators into the content script's open shadow root. */
export const ui = (page: Page) => {
  const host = page.locator("#text-polish-host");
  return {
    host,
    toolbar: host.locator(".tp-toolbar"),
    toolbarButton: (label: string) => host.locator(".tp-toolbar button", { hasText: label }),
    panel: host.locator(".tp-panel"),
    state: (s: "loading" | "result" | "error" | "message") => host.locator(`.tp-panel [data-state="${s}"]`),
    suggestion: host.locator("textarea.tp-result"),
    original: host.locator(".tp-orig"),
    error: host.locator(".tp-error"),
    button: (label: string) => host.locator(".tp-panel button", { hasText: label }),
    chip: (label: string) => host.locator(".tp-panel .tp-chip", { hasText: label }),
  };
};
