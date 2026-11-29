/** Normalise raw model output into the bare rewritten text. */
export function cleanOutput(out: unknown, original: string): string {
  let s = String(out ?? "");
  // <think>…</think> blocks some local models emit
  s = s.replace(/<think>[\s\S]*?<\/think>/gi, "");
  // "Edited text:" labels and our <<< >>> delimiters if echoed
  s = s
    .replace(/^\s*\**\s*edited\s+text\s*:?\s*\**\s*/gim, "")
    .replace(/^\s*<<<\s*/, "")
    .replace(/\s*>>>\s*$/, "")
    .trim();
  // wrapping markdown fence
  const fence = s.match(/^```[a-z]*\n([\s\S]*?)\n```$/i);
  if (fence?.[1] !== undefined) s = fence[1].trim();
  // leading preamble lines/paragraphs ("I'll rewrite this…", "Here is…:", "Sure!") when real content follows
  const isPreamble = (line: string): boolean =>
    /^(?:i['’]ll|i will|here(?:'s| is)|sure|certainly|below|of course|okay|ok)\b/i.test(line.trim()) ||
    /:\s*\**\s*$/.test(line.trim());
  const lines = s.split("\n");
  while (lines.length > 1 && (isPreamble(lines[0] ?? "") || !(lines[0] ?? "").trim())) lines.shift();
  s = lines.join("\n").trim();
  const paras = s.split(/\n\s*\n/);
  while (paras.length > 1 && isPreamble(paras[0] ?? "")) paras.shift();
  s = paras.join("\n\n").trim();
  // wrapping quotes the original lacked
  if (s.length > 2 && /^["“«']/.test(s) && /["”»']$/.test(s) && !/^["“«']/.test(original.trim())) {
    s = s.slice(1, -1).trim();
  }
  // common label prefixes
  s = s.replace(/^(?:here(?:'s| is)[^:\n]*:|(?:corrected|revised|rewritten|output)\s*(?:text)?\s*:)\s*/i, "");
  if (!s) throw new Error("The model returned an empty response.");
  return s;
}

/** Heuristic: did the model chat/refuse instead of rewriting? */
export function looksLikeNonRewrite(out: string, original: string): boolean {
  const o = out.trim();
  if (
    /^(?:i['’]m sorry|sorry,|i can(?:'|’|no)?t (?:help|assist|do that)|i cannot (?:help|assist)|as an ai|i can help (?:you )?(?:re)?writ|i need (?:more|to be clear)|could you (?:please )?(?:let me know|clarify|provide|tell me)|please (?:provide|clarify|let me know))/i.test(
      o,
    )
  )
    return true;
  // turned a statement into a short question aimed at us
  if (original.trim().length > 20 && /\?\s*$/.test(o) && !/\?/.test(original) && o.length < 160) return true;
  return false;
}
