import { build, context } from "esbuild";
import { cpSync, mkdirSync, rmSync } from "node:fs";

const watch = process.argv.includes("--watch");
// `--e2e` builds into dist-e2e with a deterministic fake LanguageModel compiled in (Chromium has no Gemini Nano).
const e2e = process.argv.includes("--e2e");
const outdir = e2e ? "dist-e2e" : "dist";

rmSync(outdir, { recursive: true, force: true });
mkdirSync(outdir, { recursive: true });
cpSync("public", outdir, { recursive: true });

/** @type {import("esbuild").BuildOptions} */
const opts = {
  entryPoints: {
    background: "src/background.ts",
    content: "src/content/index.ts",
    options: "src/options.ts",
    offscreen: "src/offscreen.ts",
  },
  outdir,
  bundle: true,
  format: "iife", // content scripts + classic SW + plain <script>: no module syntax at runtime
  target: "chrome138",
  sourcemap: watch ? "inline" : false,
  minify: false,
  logLevel: "info",
  define: { __TP_FAKE_LM__: e2e ? "true" : "false" },
};

if (watch) {
  const ctx = await context(opts);
  await ctx.watch();
} else {
  await build(opts);
}
