import { expect, test } from "@playwright/test";
import { commands, production } from "./privacy-fixture";
import { choice, drain, fixture, key, notice } from "./page-count-fixture";

test.skip(process.env.E2E_PRIVACY_CONFIGURED !== "1", "Local fixture export only.");
test.afterEach(async ({ page }) => drain(page));

for (const allow of [true, false]) {
  test(`the bottom prompt remembers ${allow ? "acceptance" : "decline"} without an initial count`, async ({ page, baseURL }) => {
    const posts = await fixture(page, baseURL!);
    const googleRequests: string[] = [];
    page.on("request", request => {
      if (/(^|\.)(google-analytics|googletagmanager)\.com$/.test(new URL(request.url()).hostname)) {
        googleRequests.push(request.url());
      }
    });
    await page.setViewportSize({ width: 320, height: 780 });
    await page.goto(production + "/en/");
    const prompt = page.locator("[data-count-prompt]");
    await expect(prompt).toBeInViewport();
    await expect(page.locator("main h1").first()).toBeVisible();
    const controls = prompt.locator("button, a");
    await expect(controls).toHaveText(["Accept", "Decline", "Privacy settings"]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const button = controls.nth(allow ? 0 : 1);
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(prompt).toHaveCount(0);
    await page.waitForLoadState("networkidle");
    expect(posts).toHaveLength(0);
    expect(await page.evaluate(name => localStorage.getItem(name), key)).toMatch(allow ? /^on:/ : /^off:/);
    await page.reload();
    if (allow) await expect.poll(() => posts.length).toBe(2);
    await page.waitForLoadState("networkidle");
    await expect(prompt).toHaveCount(0);
    expect(posts).toHaveLength(allow ? 2 : 0);
    await page.locator('[data-privacy-controls] a[href="/en/privacy/"]').click();
    await expect(choice(page)).toBeChecked({ checked: allow });
    await page.waitForLoadState("networkidle");
    expect(googleRequests).toEqual([]);
    expect(await commands(page)).toEqual([]);
  });
}

test("settings explains the choice before an opt-in", async ({ page, baseURL }) => {
  const posts = await fixture(page, baseURL!);
  await page.goto(production + "/en/ideas/agent-loops/");
  await page.locator("[data-count-prompt] a").click();
  await expect(page).toHaveURL(notice + "#page-counts");
  await expect(choice(page)).toBeEnabled();
  await expect(choice(page)).not.toBeChecked();
  expect(posts).toHaveLength(0);
});
