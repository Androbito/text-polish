import { describe, expect, it } from "vitest";
import { cleanOutput, looksLikeNonRewrite } from "../../src/shared/clean";

describe("cleanOutput", () => {
  const orig = "hey john, i hope ur doing good";
  it.each([
    ["plain", "Hey John, I hope you're doing well.", "Hey John, I hope you're doing well."],
    ["label", "Edited text: Hey John.", "Hey John."],
    ["bold label + quotes", "**Edited text:**\n\n\"Hey John.\"", "Hey John."],
    ["delimiters echoed", "<<<\nHey John.\n>>>", "Hey John."],
    ["think block", "<think>let me see</think>Hey John.", "Hey John."],
    ["fence", "```\nHey John.\n```", "Hey John."],
    ["preamble single newline", "I'll rewrite this message.\n\"Hey John.\"", "Hey John."],
    ["preamble paragraph", "Sure! Here it is:\n\nHey John.", "Hey John."],
    ["here is prefix", "Here is the corrected text: Hey John.", "Hey John."],
    ["keeps internal newlines", "Line one.\nLine two.", "Line one.\nLine two."],
  ])("%s", (_name, raw, expected) => {
    expect(cleanOutput(raw, orig)).toBe(expected);
  });

  it("keeps quotes when the original was quoted", () => {
    expect(cleanOutput('"Hello."', '"hello"')).toBe('"Hello."');
  });

  it("throws on empty output", () => {
    expect(() => cleanOutput("   ", orig)).toThrow(/empty/);
    expect(() => cleanOutput("Edited text:", orig)).toThrow(/empty/);
  });
});

describe("looksLikeNonRewrite", () => {
  const orig = "cant make it today, sick. will catch up tmrw";
  it.each([
    "I'm sorry, but I can't help with that request.",
    "I can help rewrite this, but I need to be clear about the context first.",
    "Could you let me know who the recipient is?",
    "Sorry, I cannot assist with that.",
  ])("flags: %s", (s) => expect(looksLikeNonRewrite(s, orig)).toBe(true));

  it.each([
    "I won't be able to make it today as I'm unwell. I'll catch up tomorrow.",
    "Can you help me? I don't understand this error.", // original had a question → fine
  ])("accepts: %s", (s) => expect(looksLikeNonRewrite(s, s.includes("?") ? "can you help me? i dont understand" : orig)).toBe(false));
});
