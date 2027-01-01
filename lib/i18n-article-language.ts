import type { Locale } from "@/lib/i18n-types";

// The suggestion runs in the browser. Keep its four translations independent
// of the full page dictionaries used during static generation.
export const articleLanguageCopy = {
  en: {
    localeLabel: "English",
    label: "Language suggestion",
    message: "This article is also available in {locale}.",
    action: "Read in {locale}",
    dismiss: "Dismiss",
  },
  "zh-tw": {
    localeLabel: "繁體中文",
    label: "語言建議",
    message: "這篇文章也提供{locale}版本。",
    action: "閱讀{locale}",
    dismiss: "關閉",
  },
  "zh-cn": {
    localeLabel: "简体中文",
    label: "语言建议",
    message: "这篇文章也提供{locale}版本。",
    action: "阅读{locale}",
    dismiss: "关闭",
  },
  ja: {
    localeLabel: "日本語",
    label: "言語の提案",
    message: "この記事は{locale}でもお読みいただけます。",
    action: "{locale}で読む",
    dismiss: "閉じる",
  },
} satisfies Record<Locale, {
  localeLabel: string; message: string; label: string; action: string; dismiss: string;
}>;
