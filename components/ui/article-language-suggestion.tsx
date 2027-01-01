"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";

import styles from "@/components/layout/article-page.module.css";
import {
  getSuggestedArticleLocale,
  languageSuggestionStorageKey,
} from "@/lib/article-locale-suggestion";
import { articleLanguageCopy } from "@/lib/i18n-article-language";
import { getHrefWithLocale, getLocaleHrefLang, type Locale, type Section } from "@/lib/i18n";

type ArticleLanguageSuggestionProps = {
  currentLocale: Locale;
  availableLocales: readonly Locale[];
  section: Section;
  slug: string;
};

type ArticleLanguageSuggestionContentProps = {
  suggestedLocale: Locale;
  section: Section;
  slug: string;
  onDismiss: (event: React.MouseEvent<HTMLButtonElement>) => void;
};

export function ArticleLanguageSuggestionContent({
  suggestedLocale,
  section,
  slug,
  onDismiss,
}: ArticleLanguageSuggestionContentProps) {
  const copy = articleLanguageCopy[suggestedLocale];
  const href = getHrefWithLocale(suggestedLocale, `/${section}/${slug}` as `/${string}`);

  return (
    <aside
      className={styles.languageSuggestion}
      lang={getLocaleHrefLang(suggestedLocale)}
      aria-label={copy.label}
    >
      <span>
        {copy.message.replace("{locale}", copy.localeLabel)}
      </span>
      <Link className={styles.languageSuggestionLink} href={href}>
        {copy.action.replace("{locale}", copy.localeLabel)}
      </Link>
      <button
        type="button"
        className={styles.languageSuggestionDismiss}
        onClick={onDismiss}
        aria-label={copy.dismiss}
      >
        {copy.dismiss}
      </button>
    </aside>
  );
}

export function ArticleLanguageSuggestion({
  currentLocale,
  availableLocales,
  section,
  slug,
}: ArticleLanguageSuggestionProps) {
  const [suggestedLocale, setSuggestedLocale] = useState<Locale | null>(null);

  useEffect(() => {
    const browserLanguages =
      navigator.languages && navigator.languages.length > 0
        ? navigator.languages
        : [navigator.language];
    const preferredLocale = getSuggestedArticleLocale({
      currentLocale,
      availableLocales,
      browserLanguages,
      dismissed: false,
    });

    if (!preferredLocale) {
      setSuggestedLocale(null);
      return;
    }

    try {
      if (localStorage.getItem(languageSuggestionStorageKey(currentLocale, preferredLocale)) === "dismissed") {
        setSuggestedLocale(null);
        return;
      }
    } catch {
      // Ignore storage failures and show the one-time prompt for this page load.
    }

    setSuggestedLocale(preferredLocale);
  }, [availableLocales, currentLocale]);

  if (!suggestedLocale) {
    return null;
  }

  function handleDismiss(event: React.MouseEvent<HTMLButtonElement>) {
    if (!suggestedLocale) {
      return;
    }

    try {
      localStorage.setItem(languageSuggestionStorageKey(currentLocale, suggestedLocale), "dismissed");
    } catch {
      // Ignore storage failures and dismiss in memory.
    }

    if (document.activeElement === event.currentTarget) {
      event.currentTarget.closest("article")?.querySelector("h1")?.focus({ preventScroll: true });
    }

    setSuggestedLocale(null);
  }

  return (
    <ArticleLanguageSuggestionContent
      suggestedLocale={suggestedLocale}
      section={section}
      slug={slug}
      onDismiss={handleDismiss}
    />
  );
}
