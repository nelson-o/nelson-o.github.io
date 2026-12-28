import React from "react";
import type { Locale } from "@/lib/i18n";
import { getLandingTabsCopy } from "@/lib/i18n-landing-tabs";
import type { ContentEntry } from "@/lib/mdx/content";
import { series, tags } from "@/lib/taxonomy";
import { ArchiveReturnFocus } from "@/components/ui/archive-return-focus";
import styles from "./archive-page.module.css";

const labels = {
  en: ["Filter posts", "Section", "Topic", "Series", "Year", "All", "Clear filters", "No matching posts"],
  "zh-tw": ["篩選文章", "分類", "主題", "系列", "年份", "全部", "清除篩選", "沒有符合條件的文章"],
  "zh-cn": ["筛选文章", "分类", "主题", "系列", "年份", "全部", "清除筛选", "没有符合条件的文章"],
  ja: ["記事を絞り込む", "カテゴリー", "トピック", "シリーズ", "年", "すべて", "条件をクリア", "条件に合う記事はありません"],
} satisfies Record<Locale, string[]>;

// Server-only. Build even the option lists from this locale's published rows.
export function ArchiveFilters({ entries, locale }: { entries: ContentEntry[]; locale: Locale }) {
  const [filter, section, topic, collection, year, all, reset, empty] = labels[locale];
  function field<T extends string>(name: string, title: string, ids: T[], label: (id: T) => string) {
    const counts = new Map<T, number>();
    for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
    return <label>{title}
      <select name={name} autoComplete="off">
        <option value="">{all}</option>
        {[...counts].map(([id, count]) => (
          <option key={id} value={id}>{label(id)} ({count})</option>
        ))}
      </select>
    </label>;
  }
  return (
    <details className={styles.filters} data-archive-filters="">
      <summary>{filter} <output><span data-match-count="">{entries.length}</span> / {entries.length}</output>
        <span className={styles.selection} data-selection="" />
      </summary>
      <ArchiveReturnFocus />
      <div className={styles.fields}>
        {field("section", section, entries.map(e => e.section), id => getLandingTabsCopy(locale)[id])}
        {field("topic", topic, entries.flatMap(e => e.tags ?? []), id => tags[id][locale])}
        {field("series", collection, entries.flatMap(e => e.series ?? []), id => series[id][locale])}
        {field("year", year, entries.map(e => e.date.slice(0, 4)), id => id)}
      </div>
      <div className={styles.actions}>
        <span hidden data-no-matches="" role="status">{empty}</span>
        <button type="button">{reset}</button>
      </div>
    </details>
  );
}
