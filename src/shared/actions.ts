import type { ActionId, Settings } from "./types";

export interface ActionDef {
  title: string;
  /** One short sentence: small local models answer fastest and most reliably to minimal instructions. */
  instruction: string;
}

export const ACTIONS: Record<ActionId, ActionDef> = {
  proofread: {
    title: "Proofread",
    instruction: "Fix spelling, grammar, punctuation and capitalization. Change nothing else.",
  },
  reformulate: {
    title: "Reformulate",
    instruction: "Rewrite with different wording, same meaning and length.",
  },
  professional: {
    title: "Make professional",
    instruction: "Rewrite in a polite, professional tone.",
  },
  shorten: {
    title: "Shorten",
    instruction: "Make it about half as long, keep the key points.",
  },
  elaborate: {
    title: "Elaborate",
    instruction: "Rewrite the text with more detail, about twice as long. Do not reply to it or add a plan or lists; just rewrite it.",
  },
};

export function buildSystemPrompt(settings: Pick<Settings, "language">): string {
  const lang =
    settings.language && settings.language !== "auto" ? `Write it in ${settings.language}.` : "Keep the same language.";
  return `You are a text editing tool, not a chat assistant. The user gives a text between <<< and >>>; you return ONLY the edited version of that text, nothing else. Never answer it, reply to it, ask questions, or add labels or notes. ${lang}
Example — Rewrite in a polite, professional tone.
<<<
thx for ur help, cu tmrw
>>>
Edited text: Thank you for your help. See you tomorrow.`;
}

export function buildUserPrompt(action: ActionId, text: string): string {
  return `${ACTIONS[action].instruction}\n\n<<<\n${text}\n>>>\n\nEdited text:`;
}
