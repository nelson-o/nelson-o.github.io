import React from "react";
import Link from "next/link";
import { OgHeroImage } from "@/components/ui/og-hero-image";
import { getEntryCover } from "@/lib/entry-cover";
import { getHrefWithLocale, type Locale } from "@/lib/i18n";
import { getLandingTabsCopy } from "@/lib/i18n-landing-tabs";
import type { ContentEntry } from "@/lib/mdx/content";
import { tags } from "@/lib/taxonomy";
import styles from "./entry-row.module.css";

type EntryRowProps = { entry: ContentEntry; locale: Locale; priority?: boolean; showTags?: boolean; archive?: boolean; isDraft?: boolean };

export function EntryRow({ entry, locale, priority = false, showTags = true, archive = false, isDraft = false }: EntryRowProps) {
  const cover = getEntryCover(entry);
  return (
    <Link href={getHrefWithLocale(locale, `/${entry.section}/${entry.slug}`)}
      className={styles.row} aria-label={isDraft ? `${entry.title} (Draft)` : entry.title} data-entry-row=""
      data-topics={archive ? entry.tags?.join(" ") : undefined}
      data-series={archive ? entry.series : undefined}>
      <div className={styles.content}>
        <h3>{entry.title}</h3>
        {isDraft && <span className={styles.draftBadge}>Draft</span>}
        {entry.summary?.trim() && <p>{entry.summary}</p>}
      </div>
      <div className={styles.details}>
        <div className={styles.metadata}>
          <span>{getLandingTabsCopy(locale)[entry.section]}</span>
          <time dateTime={entry.date}>{entry.date}</time>
        </div>
        {showTags && entry.tags?.length ? <div className={styles.tags}>
          {entry.tags.slice(0, 3).map((tag) => <span key={tag}>#{tags[tag][locale]}</span>)}
        </div> : null}
      </div>
      <span className={styles.thumbnail}>
        <OgHeroImage src={`${cover.light}-1200.webp`} cover={cover} alt=""
          sizes="(min-width: 640px) 160px, 80px" loading={priority ? "eager" : "lazy"} />
      </span>
    </Link>
  );
}
