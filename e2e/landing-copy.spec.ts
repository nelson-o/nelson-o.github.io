import { expect, test } from "@playwright/test";
import { getDictionary, locales, type Dictionary } from "../lib/i18n";

// Check both ways a dictionary can cross the client boundary. A shared import
// puts it in JS, and an oversized Settings prop puts it in the route payload.
test.use({ javaScriptEnabled: false });
for (const locale of locales) {
  test(`${locale}: landing ships settings labels without the full dictionaries`, async ({ page, request }) => {
    const response = await page.goto(`/${locale}/`);
    const urls = await page.locator("script[src]").evaluateAll(nodes =>
      nodes.map(node => (node as HTMLScriptElement).src).filter(url => new URL(url).origin === location.origin),
    );
    expect(urls.length).toBeGreaterThan(0);
    const scripts = await Promise.all([...new Set(urls)].map(async url => {
      const script = await request.get(url);
      expect(script.ok()).toBe(true);
      return script.text();
    }));
    const flight = await request.get(`/${locale}/index.txt`);
    expect(flight.ok()).toBe(true);
    const labels = getDictionary(locale).settingsPanel;
    await expect(page.locator("button.theme-toggle")).toHaveAccessibleName(labels.buttonLabel);
    const payload = await flight.text();
    expect(payload).toContain(labels.languageLabel);
    const unrelated: keyof Dictionary["profilePage"] = "priorExperienceDescription";
    const surfaces = { scripts: scripts.join("\n"), html: await response!.text(), payload };
    for (const [name, body] of Object.entries(surfaces)) {
      expect.soft(body.includes(unrelated), `Unexpected profile dictionary in ${name}`).toBe(false);
    }
  });
}
