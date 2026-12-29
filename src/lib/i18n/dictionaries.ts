import { translator } from "@solid-primitives/i18n";
import zhCN from "./zh-CN.ts";
import enUS from "./en-US.ts";
import jaJP from "./ja-JP.ts";

export const dict = {
  "zh-CN": zhCN,
  "en-US": enUS,
  "ja-JP": jaJP,
};
export type Language = keyof typeof dict;

// 出版和验证工具不依赖浏览器的界面语言或本地存储。
export function publicationTranslator(language: Language) {
  return translator(() => dict[language].publishing);
}
