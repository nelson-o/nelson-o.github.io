import { expect, test } from "@playwright/test";
import { getDictionary, getLocaleHrefLang, locales } from "../lib/i18n";
import { settingsButton } from "./fixtures";

const manifest = 'head link[rel="manifest"]';
const touchIcon = 'head link[rel="apple-touch-icon"]';

for (const locale of locales) {
  test(`${locale}: reading shortcuts use one identity and published destinations`, async ({ page, request, browserName }) => {
    const { archives, site } = getDictionary(locale);
    const path = `/${locale}/manifest.json`;
    await page.goto(`/${locale}/ideas/agent-loops/?theme=dark#one`);
    await expect(page.locator(manifest)).toHaveAttribute("href", path);
    await expect(page.locator(touchIcon)).toHaveAttribute("href", "/app-icons/nelson-180.png");
    if (browserName === "chromium") {
      const session = await page.context().newCDPSession(page);
      const parsed = await session.send("Page.getAppManifest");
      const root = new URL("/", page.url()).href;
      expect(parsed.errors).toEqual([]);
      expect(parsed.manifest).toMatchObject({ id: root, scope: root, startUrl: `${root}${locale}/` });
      await session.detach();
    }
    const response = await request.get(path);
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("application/json");
    const app = await response.json();
    expect(app).toMatchObject({
      id: "/", scope: "/", start_url: `/${locale}/`, display: "standalone",
      lang: getLocaleHrefLang(locale), name: site.title, short_name: site.displayTitle,
    });
    expect(app.shortcuts).toEqual([
      { name: archives.posts, url: `/${locale}/posts/` },
      { name: archives.topics, url: `/${locale}/topics/` },
      { name: archives.series, url: `/${locale}/series/` },
    ]);
    expect(app.icons).toEqual([192, 512].map(size => ({
      src: `/app-icons/nelson-${size}.png`, sizes: `${size}x${size}`, type: "image/png",
    })));
    for (const url of [app.start_url, ...app.shortcuts.map((shortcut: { url: string }) => shortcut.url)]) {
      const target = await page.goto(url);
      expect(target?.status()).toBe(200);
      expect(new URL(page.url()).pathname).toBe(url);
      await expect(page.locator("main h1")).toBeVisible();
      await expect(page.locator(manifest)).toHaveAttribute("href", path);
    }
  });
}

test("install icons decode at their declared dimensions", async ({ page }) => {
  await page.goto("/en/");
  for (const size of [180, 192, 512]) {
    const dimensions = await page.evaluate(async px => {
      const image = new Image();
      image.src = `/app-icons/nelson-${px}.png`;
      await image.decode();
      return [image.naturalWidth, image.naturalHeight];
    }, size);
    expect(dimensions).toEqual([size, size]);
  }
});

test("Settings and Back replace the manifest without leaving stale links", async ({ page }) => {
  await page.goto("/en/series/agentic-delivery/");
  const link = page.locator(manifest);
  await expect(link).toHaveAttribute("href", "/en/manifest.json");
  await settingsButton(page).click();
  await page.getByRole("combobox").selectOption("ja");
  await expect(link).toHaveAttribute("href", "/ja/manifest.json");
  await page.goBack();
  await expect(link).toHaveAttribute("href", "/en/manifest.json");
});

test("profile, privacy and missing pages do not advertise a reader install", async ({ page, request }) => {
  for (const path of ["/en/profile/", "/ko/profile/2026/", "/ja/privacy/", "/not-a-reader/"]) {
    expect((await page.goto(path))?.status()).toBe(path === "/not-a-reader/" ? 404 : 200);
    await expect(page.locator(`${manifest}, ${touchIcon}`)).toHaveCount(0);
  }
  expect((await request.get("/ko/manifest.json")).status()).toBe(404);
});
