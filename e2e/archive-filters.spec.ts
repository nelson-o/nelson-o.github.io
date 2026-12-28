import { expect, test, type Page } from "@playwright/test";
import { locales } from "../lib/i18n";
import { getArchive } from "../lib/archives";
import { searchEntries, type SearchEntry } from "../lib/site-search";
import { getSiteSearchCopy } from "../lib/i18n-site-search";

const facets = { section: "ideas", topic: "agents", series: "agentic-delivery", year: "2026" };
const query = new URLSearchParams(facets);
const panel = "[data-archive-filters]";
const visibleRows = (page: Page) => page.locator("[data-archive-content] [data-entry-row]:visible");
const hrefs = (page: Page) => visibleRows(page).evaluateAll(rows => rows.map(row => row.getAttribute("href")));

for (const locale of locales) {
  const path = `/${locale}/posts/`;
  const posts = getArchive(locale, "posts")!.entries;
  const expected = (year = "") => posts.filter(entry =>
    entry.section === "ideas" && entry.tags?.includes("agents") &&
    entry.series === "agentic-delivery" && entry.date.startsWith(year)
  ).map(entry => `/${locale}/${entry.section}/${entry.slug}/`);

  test(`${locale}: combine, traverse and clear without loading search until requested`, async ({ page }) => {
    const indexes: string[] = [];
    page.on("request", req => { if (req.url().includes("search-index.json")) indexes.push(new URL(req.url()).pathname); });
    await page.setViewportSize({ width: 390, height: 700 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(path + "?theme=dark");
    const filters = page.locator(panel);
    const year = filters.locator("select[name=year]");
    const count = filters.locator("[data-match-count]");
    await expect(count).toHaveText(String(posts.length));
    await filters.locator("summary").press("Enter");
    for (const [name, value] of Object.entries(facets)) {
      const field = filters.locator(`select[name=${name}]`);
      await expect(field).toHaveAccessibleName(/.+/);
      await field.focus();
      await field.selectOption(value);
    }
    expect(expected("2026").length).toBeGreaterThan(1);
    await expect(page).toHaveURL(path + "?theme=dark&" + query);
    await expect.poll(() => hrefs(page)).toEqual(expected("2026"));
    await expect(count).toHaveText(String(expected("2026").length));
    await expect(page.locator("[data-archive-years] a:visible")).toHaveText(["2026"]);
    const scroll = await page.evaluate(() => scrollY);
    await page.goBack();
    await expect(year).toHaveValue("");
    await expect(year).toBeFocused();
    await expect.poll(() => hrefs(page)).toEqual(expected());
    await page.goForward();
    await expect(year).toHaveValue("2026");
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(scroll);
    await expect.poll(() => hrefs(page)).toEqual(expected("2026"));
    await year.selectOption("2016");
    await expect(filters.locator("[data-no-matches]")).toBeVisible();
    await expect(page.locator("[data-archive-years]")).toBeHidden();
    expect(await hrefs(page)).toEqual([]);
    await filters.getByRole("button").press("Enter");
    await expect(page).toHaveURL(path + "?theme=dark");
    await expect(visibleRows(page)).toHaveCount(posts.length);
    expect(indexes).toEqual([]);

    const response = page.waitForResponse(r => r.url().endsWith("/search-index.json"));
    await page.getByRole("button", { name: getSiteSearchCopy(locale).title, exact: true }).click();
    const data: SearchEntry[] = await (await response).json();
    expect(indexes).toEqual([`/${locale}/search-index.json`]);
    const result = searchEntries(data, "agent").slice(0, 20).map(entry => entry.url);
    expect(result.length).toBeGreaterThan(0);
    await page.getByRole("searchbox").fill("agent");
    const links = page.getByRole("dialog").getByRole("link");
    await expect.poll(() => links.evaluateAll(rows => rows.map(row => row.getAttribute("href")))).toEqual(result);
  });

  test(`${locale}: cold filters, year jump, exact keyboard return and Forward`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(path + "?" + query);
    const rows = expected("2026");
    await expect.poll(() => hrefs(page)).toEqual(rows);
    const jump = page.locator("[data-archive-years] a:visible");
    await jump.press("Enter");
    const url = path + "?" + query + "#archive-year-2026";
    await expect(page).toHaveURL(url);
    await expect(page.locator("#archive-year-2026")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(visibleRows(page).first()).toBeFocused();
    const y = await page.evaluate(() => scrollY);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(rows[0]);
    await page.goBack();
    await expect(page).toHaveURL(url);
    await expect(page.locator(`[data-entry-row][href="${rows[0]}"]`)).toBeFocused();
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(y);
    await page.keyboard.press("Tab");
    await expect(page.locator(`[data-entry-row][href="${rows[1]}"]`)).toBeFocused();
    await page.goForward();
    await expect(page).toHaveURL(rows[0]);
  });
}

test("invalid and repeated IDs are ignored, and a filtered-out return target falls back visibly", async ({ page }) => {
  await page.goto("/en/posts/?topic=agents&topic=delivery&section=unknown&series=&year=2026");
  const filters = page.locator(panel);
  await expect(filters.locator("select[name=year]")).toHaveValue("2026");
  for (const key of ["topic", "section", "series"]) await expect(filters.locator(`select[name=${key}]`)).toHaveValue("");
  await visibleRows(page).first().focus();
  // Simulate a saved row no longer in the results, preserving the router and document identity.
  await page.evaluate(() => {
    const missing = document.querySelector<HTMLAnchorElement>("[aria-labelledby=archive-year-2016] a[data-entry-row]")!;
    document.addEventListener("click", () => {
      const state = history.state;
      history.replaceState({ ...state, archiveReturnFocus: { ...state.archiveReturnFocus, href: missing.href } }, "");
    }, { capture: true, once: true });
  });
  await page.keyboard.press("Enter");
  await expect(page.locator("article h1")).toBeVisible();
  await page.goBack();
  await expect(filters.locator("summary")).toBeFocused();
  await expect(filters.locator("summary")).toBeInViewport();
});

test("pointer year jump keeps the active query and history focuses the visible destination", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await page.goto("/en/posts/?theme=dark");
  await page.locator(panel + " summary").click();
  await page.locator(panel + " select[name=topic]").selectOption("agents");
  const jump = page.locator("[data-archive-years] a:visible").last();
  const fragment = await jump.getAttribute("href");
  const heading = page.locator(fragment!);
  await jump.click();
  await expect(page).toHaveURL("/en/posts/?theme=dark&topic=agents" + fragment);
  await expect(heading).toBeInViewport();
  await expect(heading).toBeFocused();
  await page.goBack();
  await expect(jump).toBeFocused();
  await expect(jump).toBeInViewport();
  await page.goForward();
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
});

test("pointer return preserves a collapsed filter panel without stealing row focus", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 650 });
  await page.goto("/en/posts/?section=ideas");
  const filters = page.locator(panel);
  await expect(filters).toHaveAttribute("open", "");
  await filters.locator("summary").click();
  const row = visibleRows(page).nth(1);
  await row.scrollIntoViewIfNeeded();
  const y = await page.evaluate(() => scrollY);
  await row.click();
  await expect(page.locator("article h1")).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL("/en/posts/?section=ideas");
  await expect(filters).not.toHaveAttribute("open", "");
  await expect(row).toBeInViewport();
  await expect(row).not.toBeFocused();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(y);
});
