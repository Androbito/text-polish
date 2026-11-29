import { expect, pageUrl, test, ui } from "./fixtures";

test.describe("Text Polish — end to end (real extension in Chromium, fake on-device model)", () => {
  test.beforeEach(async ({ page, script }) => {
    await script({ availability: "available" }); // reset any scripted responses
    await page.goto(pageUrl("editor.html"));
  });

  test("floating toolbar → Proofread → Replace rewrites the textarea and fires input events", async ({ page }) => {
    const u = ui(page);
    const ta = page.locator("#ta");
    const original = await ta.inputValue();
    await ta.click();
    await page.keyboard.press(process.platform === "darwin" ? "Meta+A" : "Control+A");
    await page.mouse.move(100, 100); // keyup path selects; mouseup needed for toolbar → simulate a mouse release on the field
    await ta.dispatchEvent("mouseup");
    await expect(u.toolbar).toBeVisible();
    await expect(u.toolbar.locator("button")).toHaveText(["Proofread", "Reformulate", "Make professional", "Shorten", "Elaborate"]);

    await u.toolbarButton("Proofread").click();
    await expect(u.state("result")).toBeVisible();
    await expect(u.original).toHaveText(original);
    const suggestion = await u.suggestion.inputValue();
    expect(suggestion).toContain("Hey john, I hope your doing good.");
    expect(suggestion).toContain("received the documents I sent yesterday because I didn't get any answer from you.");
    await expect(u.host.locator(".tp-stats")).toHaveText(`${original.length} → ${suggestion.length} chars`);

    await u.button("Replace").click();
    await expect(u.panel).toBeHidden();
    await expect(ta).toHaveValue(suggestion);
    const events = await page.evaluate(() => (window as unknown as { __events: { id: string }[] }).__events);
    expect(events.some((e) => e.id === "ta")).toBe(true);
  });

  test("context menu path on a partial selection in an <input>", async ({ page, menu }) => {
    const u = ui(page);
    const inp = page.locator("#inp");
    await inp.focus();
    await inp.evaluate((el: HTMLInputElement) => el.setSelectionRange(0, 11)); // "dont forget"
    await inp.dispatchEvent("contextmenu");
    await menu("proofread", "dont forget");
    await expect(u.state("result")).toBeVisible();
    await expect(u.suggestion).toHaveValue("Don't forget");
    await u.button("Replace").click();
    await expect(inp).toHaveValue("Don't forget the tst tomorow");
  });

  test("contenteditable: Shorten via context menu keeps surrounding markup", async ({ page, menu }) => {
    const u = ui(page);
    await page.evaluate(() => {
      const ce = document.getElementById("ce")!;
      const r = document.createRange();
      r.selectNodeContents(ce);
      const s = getSelection()!;
      s.removeAllRanges();
      s.addRange(r);
      document.dispatchEvent(new Event("contextmenu", { bubbles: true }));
    });
    const text = await page.locator("#ce").innerText();
    await menu("shorten", text);
    await expect(u.state("result")).toBeVisible();
    const suggestion = await u.suggestion.inputValue();
    expect(suggestion.length).toBeLessThan(text.length);
    await u.button("Replace").click();
    await expect(page.locator("#ce")).toHaveText(suggestion);
  });

  test("static text offers Copy only", async ({ page, menu }) => {
    const u = ui(page);
    await page.locator("#static").selectText();
    await page.dispatchEvent("#static", "contextmenu");
    await menu("professional", await page.locator("#static").innerText());
    await expect(u.state("result")).toBeVisible();
    await expect(u.host.locator(".tp-info")).toContainText("not editable");
    await expect(u.button("Replace")).toHaveCount(0);
    await expect(u.button("Copy")).toBeVisible();
  });

  test("suggestion is editable before replacing; Cmd/Ctrl+Enter replaces", async ({ page, menu }) => {
    const u = ui(page);
    const inp = page.locator("#inp");
    await inp.focus();
    await inp.evaluate((el: HTMLInputElement) => el.select());
    await inp.dispatchEvent("contextmenu");
    await menu("proofread", await inp.inputValue());
    await expect(u.suggestion).toBeVisible();
    await u.suggestion.fill("My own version.");
    await u.suggestion.press(process.platform === "darwin" ? "Meta+Enter" : "Control+Enter");
    await expect(inp).toHaveValue("My own version.");
  });

  test("action chips re-run another action on the same selection", async ({ page, menu, script }) => {
    const u = ui(page);
    const inp = page.locator("#inp");
    await inp.focus();
    await inp.evaluate((el: HTMLInputElement) => el.select());
    await inp.dispatchEvent("contextmenu");
    await menu("proofread", await inp.inputValue());
    await expect(u.state("result")).toBeVisible();
    await script({ responses: ["Kindly remember the test scheduled for tomorrow."] });
    await u.chip("Make professional").click();
    await expect(u.host.locator(".tp-badge")).toHaveText("Make professional");
    await expect(u.suggestion).toHaveValue("Kindly remember the test scheduled for tomorrow.");
  });

  test("model refusal is retried automatically; cleaner strips labels and quotes", async ({ page, menu, script }) => {
    const u = ui(page);
    await script({ responses: ["I'm sorry, but I can't help with that request.", 'Edited text: "I will be late because of heavy traffic."'] });
    const inp = page.locator("#inp");
    await inp.focus();
    await inp.evaluate((el: HTMLInputElement) => el.select());
    await inp.dispatchEvent("contextmenu");
    await menu("professional", await inp.inputValue());
    await expect(u.suggestion).toHaveValue("I will be late because of heavy traffic.");
  });

  test("persistent refusal shows an error with Retry, and Retry works", async ({ page, menu, script }) => {
    const u = ui(page);
    await script({ responses: ["Sorry, I cannot assist.", "Sorry, I cannot assist."] });
    const inp = page.locator("#inp");
    await inp.focus();
    await inp.evaluate((el: HTMLInputElement) => el.select());
    await inp.dispatchEvent("contextmenu");
    await menu("professional", await inp.inputValue());
    await expect(u.state("error")).toBeVisible();
    await expect(u.error).toContainText("replied instead of rewriting");
    await u.button("Retry").click();
    await expect(u.state("result")).toBeVisible();
  });

  test("model not downloaded yet → clear message with 'Open settings'", async ({ page, menu, script }) => {
    const u = ui(page);
    await script({ availability: "downloadable" });
    const inp = page.locator("#inp");
    await inp.focus();
    await inp.evaluate((el: HTMLInputElement) => el.select());
    await inp.dispatchEvent("contextmenu");
    await menu("proofread", await inp.inputValue());
    await expect(u.error).toContainText("Enable on-device AI");
    await expect(u.button("Open settings")).toBeVisible();
    await expect(u.button("Retry")).toHaveCount(0);
  });

  test("unsupported machine → explicit requirements message", async ({ page, menu, script }) => {
    const u = ui(page);
    await script({ availability: "unavailable" });
    const inp = page.locator("#inp");
    await inp.focus();
    await inp.evaluate((el: HTMLInputElement) => el.select());
    await inp.dispatchEvent("contextmenu");
    await menu("elaborate", await inp.inputValue());
    await expect(u.error).toContainText("isn't available on this machine");
    await expect(u.error).toContainText("22 GB");
  });

  test("Esc closes the panel; clicking outside closes a result panel", async ({ page, menu }) => {
    const u = ui(page);
    const inp = page.locator("#inp");
    await inp.focus();
    await inp.evaluate((el: HTMLInputElement) => el.select());
    await inp.dispatchEvent("contextmenu");
    await menu("proofread", await inp.inputValue());
    await expect(u.state("result")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(u.panel).toBeHidden();
    await menu("proofread", await inp.inputValue());
    await expect(u.state("result")).toBeVisible();
    await page.mouse.click(5, 5);
    await expect(u.panel).toBeHidden();
  });

  test("toolbar can be disabled in settings", async ({ page, sw }) => {
    const u = ui(page);
    await sw.evaluate(() => chrome.storage.sync.set({ showToolbar: false }));
    await page.reload();
    const ta = page.locator("#ta");
    await ta.click();
    await ta.evaluate((el: HTMLTextAreaElement) => el.select());
    await ta.dispatchEvent("mouseup");
    await page.waitForTimeout(400);
    await expect(u.toolbar).toHaveCount(0);
    await sw.evaluate(() => chrome.storage.sync.set({ showToolbar: true }));
  });
});

test.describe("Options page", () => {
  test("shows ready state and runs the quick test", async ({ optionsPage, script }) => {
    await script({ availability: "available" });
    const p = await optionsPage();
    await expect(p.locator("#statusTitle")).toHaveText("On-device AI is ready");
    await p.click("#try");
    await expect(p.locator("#tryResult")).toContainText("Their going to the meeting tomorrow");
  });

  test("downloadable → Enable button downloads with progress and becomes ready", async ({ optionsPage, script }) => {
    await script({ availability: "downloadable" });
    const p = await optionsPage();
    await expect(p.locator("#statusTitle")).toHaveText("One-time setup needed");
    await expect(p.locator("#enable")).toBeVisible();
    await p.click("#enable");
    await expect(p.locator("#statusTitle")).toHaveText("On-device AI is ready");
  });

  test("unsupported → requirements message, no Enable button", async ({ optionsPage, script }) => {
    await script({ availability: "unavailable" });
    const p = await optionsPage();
    await expect(p.locator("#statusTitle")).toHaveText("Not supported on this machine");
    await expect(p.locator("#message")).toContainText("Chrome 138+");
    await expect(p.locator("#enable")).toBeHidden();
  });

  test("settings persist", async ({ optionsPage, sw }) => {
    const p = await optionsPage();
    await p.selectOption("#language", "French");
    await p.fill("#temperature", "0.7");
    await p.click("#save");
    await expect(p.locator("#saveStatus")).toHaveText("Saved ✓");
    const stored = await sw.evaluate(() => chrome.storage.sync.get(["language", "temperature"]));
    expect(stored).toEqual({ language: "French", temperature: 0.7 });
  });
});
