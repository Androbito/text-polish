/** Shared bootstrap for extension pages (offscreen + options): installs the fake model in E2E builds only. */
declare const __TP_FAKE_LM__: boolean;

export async function bootstrapLanguageModel(): Promise<void> {
  if (typeof __TP_FAKE_LM__ !== "undefined" && __TP_FAKE_LM__) {
    const { installFakeLanguageModel } = await import("./fake-language-model");
    installFakeLanguageModel();
  }
}
