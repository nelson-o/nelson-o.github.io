import { expect, test } from "@playwright/test";
import { locales, sections } from "../lib/i18n";
import { getLandingTabsCopy } from "../lib/i18n-landing-tabs";
import { getAllEntriesForSection, type ContentEntry } from "../lib/mdx/content";
import { series, tags } from "../lib/taxonomy";
import type { SearchEntry } from "../lib/site-search";

// Check the shipped HTML before any browser filtering can conceal a leaked row.
test.use({ javaScriptEnabled: false });
for (const locale of locales) {
  test(`${locale}: the exported archive, filters and lazy index agree on published identities`, async ({ page, request }) => {
    const all = sections.flatMap(section => getAllEntriesForSection(locale, section));
    const published = all.filter(entry => entry.published);
    const href = (entry: ContentEntry) => `/${locale}/${entry.section}/${entry.slug}/`;
    const expected = published.map(href).sort();
    expect(expected.length).toBeGreaterThan(0);

    const archive = await page.goto(`/${locale}/posts/?year=invalid`);
    const rows = page.locator("[data-archive-content] [data-entry-row]");
    await expect(rows).toHaveCount(expected.length);
    await expect(page.locator("[data-archive-filters]")).toBeHidden();
    const actual = await rows.evaluateAll(nodes => nodes.map(row => ({
      href: row.getAttribute("href"), topics: row.getAttribute("data-topics"), series: row.getAttribute("data-series"),
    })));
    expect(actual.sort((a, b) => a.href!.localeCompare(b.href!))).toEqual(published.map(entry => ({
      href: href(entry), topics: entry.tags?.join(" ") ?? null, series: entry.series ?? null,
    })).sort((a, b) => a.href.localeCompare(b.href)));

    const filters = page.locator("[data-archive-filters]");
    await expect(filters.locator("[data-match-count]")).toHaveText(String(expected.length));
    async function options<T extends string>(name: string, values: T[], label: (id: T) => string) {
      const actual = await filters.locator(`select[name="${name}"] option:not([value=""])`)
        .evaluateAll(nodes => nodes.map(node => [node.getAttribute("value"), node.textContent]));
      expect(actual.sort()).toEqual([...new Set(values)].map(id => [
        id, `${label(id)} (${values.filter(value => value === id).length})`,
      ]).sort());
    }
    await options("section", published.map(e => e.section), id => getLandingTabsCopy(locale)[id]);
    await options("topic", published.flatMap(e => e.tags ?? []), id => tags[id][locale]);
    await options("series", published.flatMap(e => e.series ?? []), id => series[id][locale]);
    await options("year", published.map(e => e.date.slice(0, 4)), id => id);

    const index = await request.get(`/${locale}/search-index.json`);
    const data: SearchEntry[] = await index.json();
    expect(data.map(entry => entry.url).sort()).toEqual(expected);
    const flight = await request.get(`/${locale}/posts/index.txt`);
    expect(flight.ok()).toBe(true);
    const payload = await flight.text();
    expect(payload.match(/"data-entry-row"/g)).toHaveLength(expected.length);
    for (const url of expected) expect(payload).toContain(JSON.stringify(url.slice(0, -1)));
    const shipped = [await archive!.text(), payload, await index.text()].join("\n");
    for (const draft of all.filter(entry => !entry.published)) {
      expect(shipped).not.toContain(href(draft).slice(0, -1));
    }
  });
}
