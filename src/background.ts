import { ACTIONS } from "./shared/actions";
import {
  ACTION_IDS,
  DEFAULT_SETTINGS,
  isActionId,
  type AiStatus,
  type OffscreenRequest,
  type OpenPanelMessage,
  type Request,
  type Response,
  type Settings,
} from "./shared/types";

const MENU_ROOT = "textpolish-root";
const MENU_PREFIX = "textpolish-";
const OFFSCREEN_URL = "offscreen.html";

export async function getSettings(): Promise<Settings> {
  const stored = (await chrome.storage.sync.get(DEFAULT_SETTINGS)) as Partial<Settings>;
  return { ...DEFAULT_SETTINGS, ...stored };
}

// ---------- Context menus ----------
function buildMenus(): void {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: MENU_ROOT, title: "Text Polish", contexts: ["selection"] });
    for (const id of ACTION_IDS) {
      chrome.contextMenus.create({ id: `${MENU_PREFIX}${id}`, parentId: MENU_ROOT, title: ACTIONS[id].title, contexts: ["selection"] });
    }
    chrome.contextMenus.create({ id: `${MENU_PREFIX}sep`, parentId: MENU_ROOT, type: "separator", contexts: ["selection"] });
    chrome.contextMenus.create({ id: `${MENU_PREFIX}settings`, parentId: MENU_ROOT, title: "Settings…", contexts: ["selection"] });
  });
}
chrome.runtime.onInstalled.addListener(buildMenus);
chrome.runtime.onStartup.addListener(buildMenus);

// Chrome does not inject content scripts into tabs that were already open when the extension was installed or
// updated, so users would have to reload every tab. Inject once into all open http(s) tabs instead.
async function injectIntoOpenTabs(): Promise<void> {
  const tabs = await chrome.tabs.query({ url: ["http://*/*", "https://*/*"] });
  await Promise.all(
    tabs.map((tab) =>
      tab.id
        ? chrome.scripting
            .executeScript({ target: { tabId: tab.id, allFrames: true }, files: ["content.js"] })
            .catch(() => undefined) // chrome://, Web Store and other restricted pages reject injection
        : Promise.resolve(),
    ),
  );
}
chrome.runtime.onInstalled.addListener(() => void injectIntoOpenTabs());

/** Exported for tests: Playwright cannot click native context menus, so E2E invokes this directly. */
export function handleMenuClick(
  info: Pick<chrome.contextMenus.OnClickData, "menuItemId" | "selectionText" | "frameId">,
  tab?: { id?: number },
): void {
  if (!tab?.id) return;
  if (info.menuItemId === `${MENU_PREFIX}settings`) {
    void chrome.runtime.openOptionsPage();
    return;
  }
  const action = String(info.menuItemId).replace(MENU_PREFIX, "");
  if (!isActionId(action)) return;
  const msg: OpenPanelMessage = { type: "TP_OPEN", action, selectionText: info.selectionText ?? "" };
  chrome.tabs.sendMessage(tab.id, msg, { frameId: info.frameId ?? 0 }, () => void chrome.runtime.lastError);
}
chrome.contextMenus.onClicked.addListener((info, tab) => handleMenuClick(info, tab));
chrome.action.onClicked.addListener(() => void chrome.runtime.openOptionsPage());

// ---------- Offscreen document (hosts the Prompt API; not available in service workers) ----------
let creating: Promise<void> | null = null;

async function ensureOffscreen(): Promise<void> {
  const url = chrome.runtime.getURL(OFFSCREEN_URL);
  const contexts = await chrome.runtime.getContexts({ contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT], documentUrls: [url] });
  if (contexts.length > 0) return;
  if (!creating) {
    creating = chrome.offscreen
      .createDocument({
        url: OFFSCREEN_URL,
        reasons: [chrome.offscreen.Reason.WORKERS],
        justification: "Runs Chrome's built-in on-device language model, which is not exposed to service workers.",
      })
      .catch((e: unknown) => {
        // Another caller may have created it in between.
        if (!(e instanceof Error && /single offscreen|already exists/i.test(e.message))) throw e;
      })
      .finally(() => (creating = null));
  }
  await creating;
}

async function askOffscreen<T extends Record<string, unknown>>(msg: OffscreenRequest): Promise<T> {
  await ensureOffscreen();
  const r = (await chrome.runtime.sendMessage(msg)) as Response<T> | undefined;
  if (!r) throw new Error("No response from the AI worker.");
  if (!r.ok) {
    const err = new Error(r.error) as Error & { code?: AiStatus["availability"] };
    err.code = r.code;
    throw err;
  }
  return r as T;
}

// ---------- Messaging from content script / options ----------
chrome.runtime.onMessage.addListener((raw: unknown, _sender, sendResponse: (r: Response<Record<string, unknown>>) => void) => {
  const msg = raw as Request;
  const reply = (p: Promise<Record<string, unknown>>): true => {
    p.then((r) => sendResponse({ ok: true, ...r })).catch((e: unknown) =>
      sendResponse({
        ok: false,
        error: e instanceof Error ? e.message : String(e),
        code: (e as { code?: AiStatus["availability"] })?.code,
      }),
    );
    return true;
  };
  switch (msg?.type) {
    case "TP_RUN":
      return reply(
        getSettings().then((settings) =>
          askOffscreen<{ result: string }>({ type: "TP_OFFSCREEN_RUN", action: msg.action, text: msg.text, settings }),
        ),
      );
    case "TP_STATUS":
      return reply(askOffscreen<{ status: AiStatus }>({ type: "TP_OFFSCREEN_STATUS" }));
    case "TP_GET_SETTINGS":
      return reply(getSettings().then((settings) => ({ settings })));
    case "TP_OPEN_OPTIONS":
      void chrome.runtime.openOptionsPage();
      sendResponse({ ok: true });
      return false;
    default:
      return false; // TP_OFFSCREEN_* are answered by the offscreen document
  }
});

// Test hook: lets E2E drive the menu handler from the service worker context (no native menu clicks in Playwright).
(globalThis as unknown as { __textPolish: unknown }).__textPolish = { handleMenuClick, getSettings, ensureOffscreen };
