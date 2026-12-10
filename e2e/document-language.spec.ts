import { expect, test } from "@playwright/test";
import { settingsButton } from "./fixtures";

const cases = [
  ["en", "zh-tw", "en", "zh-TW"],
  ["zh-tw", "zh-cn", "zh-TW", "zh-CN"],
  ["zh-cn", "ja", "zh-CN", "ja"],
  ["ja", "en", "ja", "en"],
  ["ko", "th", "ko", "th"],
  ["th", "vi", "th", "vi"],
  ["vi", "de", "vi", "de"],
  ["de", "ko", "de", "ko"],
];

for (const [from, to, fromLang, toLang] of cases) {
  test(`document language follows Settings and history: ${from} to ${to}`, async ({ page }) => {
    const path = ["ko", "th", "vi", "de"].includes(from) ? "/profile/2026/" : "/series/agentic-delivery/";
    let documents = 0;
    page.on("request", (request) => {
      if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documents++;
    });
    const html = page.locator("html");
    await page.goto(`/${from}${path}`);
    await expect(html).toHaveAttribute("lang", fromLang);
    await settingsButton(page).click();
    await page.getByRole("combobox").selectOption(to);
    await expect(page).toHaveURL((url) => url.pathname === `/${to}${path}`);
    await expect(html).toHaveAttribute("lang", toLang);
    await page.goBack();
    await expect(html).toHaveAttribute("lang", fromLang);
    await page.goForward();
    await expect(html).toHaveAttribute("lang", toLang);
    expect(documents).toBe(1);
    await page.reload();
    await expect(html).toHaveAttribute("lang", toLang);
  });
}
