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
