import { expect, test, type Page } from "@playwright/test";

const rows = "main a[data-entry-row]";
const current = (page: Page) => page.locator(rows).nth(1);

async function enter(page: Page) {
  const row = current(page);
  await row.focus();
  const href = await row.evaluate((link: HTMLAnchorElement) => link.href);
  const y = await page.evaluate(() => scrollY);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(href);
  await expect(page.locator("article h1")).toBeVisible();
  return { href, y };
}

for (const locale of ["en", "zh-tw", "ja", "zh-cn"]) {
  for (const suffix of ["", "?theme=dark#main-content"]) {
    test(`${locale}/${suffix} resumes at the exact landing row`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`/${locale}/${suffix}`);
      const source = page.url();
      const origin = await page.evaluate(() => performance.timeOrigin);
      const next = page.locator(rows).nth(2);
      const following = await next.evaluate((a: HTMLAnchorElement) => a.href);
      const { href, y } = await enter(page);
      expect(y).toBeGreaterThan(0);
      await page.goBack();
      await expect(page).toHaveURL(source);
      await expect(current(page)).toBeFocused();
      await expect.poll(() => page.evaluate(() => scrollY)).toBe(y);
      expect(await page.evaluate(() => performance.timeOrigin)).toBe(origin);
      await page.keyboard.press("Tab");
      await expect(next).toBeFocused();
      expect(await next.evaluate((a: HTMLAnchorElement) => a.href)).toBe(following);
      await page.goForward();
      await expect(page).toHaveURL(href);
      await expect(page.locator("article h1")).toBeVisible();
    });
  }
}

async function expectNoRowFocus(page: Page) {
  await current(page).waitFor();
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await expect(page.locator(`${rows}:focus`)).toHaveCount(0);
}

for (const stale of ["document", "url", "href"] as const) {
  test(`Back rejects stale ${stale} even when another valid row exists`, async ({ page }) => {
    await page.goto("/en/?theme=dark#main-content");
    await page.waitForLoadState("networkidle");
    const home = page.url();
    // Corrupt the entry at the link, after document capture and before Next navigation.
    const invalid = await current(page).evaluate((row, { stale, rows }) => {
      const other = document.querySelector<HTMLAnchorElement>(rows)!.href;
      const value = { document: performance.timeOrigin - 1, url: location.origin + location.pathname, href: other }[stale];
      row.addEventListener("click", () => {
        const saved = history.state.landingReturn;
        history.replaceState({ ...history.state, landingReturn: { ...saved, [stale]: value } }, "");
      }, { capture: true, once: true });
      return value;
    }, { stale, rows });
    const { href } = await enter(page);
    await page.goBack();
    await expect(page).toHaveURL(home);
    const entry = await page.evaluate(() => ({
      saved: history.state.landingReturn,
      document: performance.timeOrigin,
    }));
    expect(entry.saved).toMatchObject({ document: entry.document, url: home, href, [stale]: invalid });
    await expectNoRowFocus(page);
  });
}

test("pointer return clears a prior keyboard target and reload does not replay it", async ({ page }) => {
  await page.goto("/en/");
  const home = page.url();
  await enter(page);
  await page.goBack();
  await expect(current(page)).toBeFocused();
  await page.locator(rows).first().click();
  await expect(page.locator("article h1")).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(home);
  await expectNoRowFocus(page);
  expect(await page.evaluate(() => history.state.landingReturn)).toBeFalsy();
  await enter(page);
  await page.goBack();
  await expect(current(page)).toBeFocused();
  await page.reload();
  await expectNoRowFocus(page);
});

test("modified activation opens a separate tab without arming a return", async ({ page }) => {
  await page.goto("/en/");
  const home = page.url();
  const row = current(page);
  await row.focus();
  const href = await row.evaluate((a: HTMLAnchorElement) => a.href);
  const popup = page.context().waitForEvent("page");
  await row.click({ modifiers: ["ControlOrMeta"] });
  const other = await popup;
  await expect(other).toHaveURL(href);
  await other.close();
  await expect(page).toHaveURL(home);
  expect(await page.evaluate(() => history.state.landingReturn)).toBeFalsy();
});

test("landing rows remain native links without JavaScript", async ({ browser, baseURL }) => {
  const page = await browser.newPage({ javaScriptEnabled: false, baseURL });
  try {
    await page.goto("/zh-tw/");
    const home = page.url();
    await enter(page);
    await page.goBack();
    await expect(page).toHaveURL(home);
    await expect(current(page)).toBeVisible();
  } finally {
    await page.close();
  }
});

test("scripted click on a focused row is not a keyboard return", async ({ page }) => {
  await page.goto("/en/");
  const home = page.url();
  const row = current(page);
  await row.focus();
  await row.evaluate((link: HTMLAnchorElement) => link.click());
  await expect(page.locator("article h1")).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(home);
  await expectNoRowFocus(page);
});
