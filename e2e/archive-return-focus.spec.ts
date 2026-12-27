import { expect, test } from "@playwright/test";

for (const locale of ["en", "zh-tw"]) {
  test(`${locale}: Back resumes keyboard reading at the activated Archive row`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 650 });
    const archive = `/${locale}/posts/`;
    await page.goto(archive);
    const rows = page.locator("[data-entry-row]");
    const prior = rows.nth(-2);
    const next = rows.last();
    await expect(prior).not.toBeFocused();
    await prior.focus();
    const destination = await prior.evaluate((row: HTMLAnchorElement) => row.href);
    const scroll = await page.evaluate(() => scrollY);
    expect(scroll).toBeGreaterThan(650);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(destination);
    await page.goBack();
    await expect(page).toHaveURL(url => url.pathname === archive);
    await expect(prior).toBeFocused();
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(scroll);
    await page.keyboard.press("Tab");
    await expect(next).toBeFocused();
    await page.goForward();
    await expect(page).toHaveURL(destination);
    await expect(page.locator("article h1")).toBeVisible();
    await page.goto(archive);
    await expect(prior).not.toBeFocused();
    expect(await page.evaluate(() => scrollY)).toBe(0);
  });
}

test("returning after a pointer activation does not restore an old keyboard target", async ({ page }) => {
  await page.goto("/en/posts/");
  const rows = page.locator("[data-entry-row]");
  await rows.nth(1).focus();
  await page.keyboard.press("Enter");
  await expect(page).not.toHaveURL(/\/posts\/$/);
  await page.goBack();
  await expect(rows.nth(1)).toBeFocused();
  await rows.first().click();
  await expect(page).not.toHaveURL(/\/posts\/$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/en\/posts\/$/);
  await expect(rows.first()).toBeVisible();
  await expect(rows.nth(1)).not.toBeFocused();
  await expect(rows.first()).not.toBeFocused();
});

for (const [locale, nativeJump] of [["en", false], ["zh-tw", false], ["en", true]] as const) {
  test(`${locale}: Back from an article resumes after the Archive year jump${nativeJump ? " (native history)" : ""}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 650 });
    await page.goto(`/${locale}/posts/?theme=dark`);
    const jump = page.locator("[data-archive-years]").getByRole("link", { name: "2026" });
    if (nativeJump) {
      // Model the interval before the router wraps pushState, only for the year fragment.
      await page.waitForFunction(() => history.state !== null);
      await page.evaluate(() => {
        const push = history.pushState;
        history.pushState = function (data, unused, url) {
          if (url !== "#archive-year-2026") return push.call(this, data, unused, url);
          history.pushState = push;
          History.prototype.pushState.call(this, data, unused, url);
        };
      });
    }
    await jump.focus();
    await page.keyboard.press("Enter");
    const archive = new URL(`/${locale}/posts/?theme=dark#archive-year-2026`, page.url()).href;
    await expect(page).toHaveURL(archive);
    await expect(page.locator("#archive-year-2026")).toBeFocused();
    const rows = page.locator('[aria-labelledby="archive-year-2026"] [data-entry-row]');
    for (let step = 0; step < 5; step++) await page.keyboard.press("Tab");
    const row = rows.nth(4);
    await expect(row).toBeFocused();
    const next = rows.nth(5);
    const y = await page.evaluate(() => scrollY);
    await page.keyboard.press("Enter");
    await expect(page.locator("article")).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(archive);
    await expect(row).toBeFocused();
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(y);
    await page.keyboard.press("Tab");
    await expect(next).toBeFocused();
  });
}
