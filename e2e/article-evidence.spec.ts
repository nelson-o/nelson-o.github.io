import { expect, test } from "@playwright/test";
import { locales } from "../lib/i18n";
import { getArticleTableLabel } from "../lib/i18n-article-table";
import { getCodeBlockCopy } from "../lib/i18n-code-block";

for (const locale of locales) {
  test(`${locale}: keyboard reaches the last code token and last table cell at double text size`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await page.goto(`/${locale}/ideas/agent-loops/`);
    const block = page.locator("[data-code-block]").nth(1);
    const code = block.getByRole("group", { name: getCodeBlockCopy(locale).plain, exact: true });
    const table = page.getByRole("region", { name: getArticleTableLabel(locale) }).first();
    const cell = table.getByRole("cell", { name: "File movement", exact: true });
    await expect(code).toHaveText("Human -> Governance -> Continuous Agent Runtime");
    await expect(cell).toBeVisible();
    await expect(code).toHaveCSS("font-size", "14px");
    const copy = block.getByRole("button");
    await expect(copy).toBeVisible();
    // Reproduce the server-rendered toolbar before the copy control is enabled.
    const shift = await copy.evaluate((button) => {
      const pre = button.closest("[data-code-block]")!.querySelector("pre")!;
      const ready = pre.offsetTop;
      button.setAttribute("hidden", "");
      const initial = pre.offsetTop;
      button.removeAttribute("hidden");
      return ready - initial;
    });
    expect(shift).toBe(0);
    await page.addStyleTag({ content: "[data-article-prose] { --font-size-md: 28px; }" });
    await page.evaluate(() => document.fonts.ready);
    for (const region of [code, table]) {
      await region.focus();
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Tab");
      await expect(region).toBeFocused();
      await expect(region).toHaveCSS("outline-style", "solid");
      const limit = await region.evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(limit).toBeGreaterThan(0);
      for (let i = 0; i < Math.ceil(limit / 40) + 3; i++) await page.keyboard.press("ArrowRight");
      await expect.poll(() => region.evaluate((el) => el.scrollWidth - el.clientWidth - el.scrollLeft)).toBeLessThanOrEqual(1);
      const end = region === code ? code.locator("code") : cell;
      const last = await end.evaluate((el) => {
        const text = el.firstChild!;
        const range = document.createRange();
        const value = text.textContent!.trimEnd();
        range.setStart(text, el.tagName === "CODE" ? value.lastIndexOf("Runtime") : 0);
        range.setEnd(text, value.length);
        const { left, right } = range.getBoundingClientRect();
        return { left, right, text: range.toString() };
      });
      expect(last.text).toBe(region === code ? "Runtime" : "File movement");
      const box = (await region.boundingBox())!;
      expect(last.left).toBeGreaterThanOrEqual(box.x - 1);
      expect(last.right).toBeLessThanOrEqual(box.x + box.width + 1);
      await page.keyboard.press("Tab");
      await expect(region).not.toBeFocused();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.addStyleTag({ content: "[data-article-prose] { --font-size-md: 14px; }" });
    for (const region of [code, table]) {
      expect(await region.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    }
  });
}
