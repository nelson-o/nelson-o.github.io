import { expect, test, type Page, type Request } from "@playwright/test";
import { consent, privacyFixture, production, settlePrivacyRoutes } from "./privacy-fixture";

test.skip(process.env.E2E_PRIVACY_CONFIGURED !== "1", "Local fixture export only.");
test.afterEach(async ({ page }) => {
  await page.goto("about:blank");
  await settlePrivacyRoutes(page);
  await page.unrouteAll({ behavior: "wait" });
});

async function fixture(page: Page, baseURL: string, block = false) {
  const posts: Request[] = [];
  await privacyFixture(page, baseURL);
  // The fixture serves the local export under the site origin and blocks all other traffic.
  await page.addInitScript(() => {
    Object.defineProperties(navigator, {
      webdriver: { value: false },
      userAgent: { value: "Fixture browser", configurable: true },
    });
  });
  await page.route("**/v1/collect", (route) => {
    posts.push(route.request());
    if (block) return route.abort();
    return route.fulfill({ status: 204, headers: { "access-control-allow-origin": production } });
  });
  return posts;
}

test("statistics opt-in counts a public page once and follows history", async ({ page, baseURL }) => {
  const posts = await fixture(page, baseURL!);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${production}/en/systems/platform-surfaces/?email=private#secret`, {
    referer: "https://www.google.com/search?q=private",
  });
  await consent(page, false, true);
  await page.waitForLoadState("networkidle");
  expect(posts).toHaveLength(0);
  await consent(page, true);
  await expect.poll(() => posts.length).toBe(1);
  await consent(page, true);
  await page.evaluate(() => history.replaceState(history.state, "", "?theme=dark#new"));
  await page.setViewportSize({ width: 768, height: 900 });
  await page.locator("[data-privacy-controls] a").click();
  await expect.poll(() => posts.length).toBe(2);
  await page.goBack();
  await expect.poll(() => posts.length).toBe(3);
  await page.goForward();
  await expect.poll(() => posts.length).toBe(4);
  const article = "/en/systems/platform-surfaces";
  expect(posts.map((r) => r.postDataJSON())).toEqual([
    { version: 1, path: article, source: "search", device: "small" },
    { version: 1, path: "/en/privacy", source: "internal", device: "medium" },
    { version: 1, path: article, source: "internal", device: "medium" },
    { version: 1, path: "/en/privacy", source: "internal", device: "medium" },
  ]);
  for (const r of posts) {
    expect(r.method()).toBe("POST");
    expect(r.headers()["content-type"]).toBe("application/json");
    expect(await r.headerValue("referer")).toBeNull();
    expect(await r.headerValue("cookie")).toBeNull();
  }
  const initial = await page.evaluate(() => performance.timeOrigin);
  await consent(page, false);
  await page.waitForFunction((time) => performance.timeOrigin !== time, initial);
  await page.waitForLoadState("networkidle");
  expect(posts).toHaveLength(4);
});

test("a blocked count neither retries nor prevents reading", async ({ page, baseURL }) => {
  const posts = await fixture(page, baseURL!, true);
  await page.goto(`${production}/ko/profile/2026/?id=1`);
  await consent(page, true);
  await expect.poll(() => posts.length).toBe(1);
  await expect(page.locator("main h1").first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(posts.map((r) => r.postDataJSON())).toEqual([
    { version: 1, path: "/ko/profile", source: "direct", device: "large" },
  ]);
});

for (const condition of ["gpc", "dnt", "bot", "unknown path"] as const) {
  test(`skip counts for ${condition}`, async ({ page, baseURL }) => {
    const posts = await fixture(page, baseURL!);
    await page.goto(production + "/en/privacy/");
    await page.waitForFunction(() => !!window.Cookiebot);
    await page.evaluate((key) => {
      if (key === "unknown path") history.replaceState(history.state, "", "/en/ideas/unpublished/");
      if (key === "gpc") Object.defineProperty(navigator, "globalPrivacyControl", { value: true });
      if (key === "dnt") Object.defineProperty(navigator, "doNotTrack", { value: "1" });
      if (key === "bot") Object.defineProperty(navigator, "userAgent", { value: "ExampleBot" });
    }, condition);
    await consent(page, true);
    await page.waitForLoadState("networkidle");
    expect(posts).toHaveLength(0);
  });
}

test("a reload counts once under a current receipt", async ({ page, baseURL }) => {
  const posts = await fixture(page, baseURL!);
  await page.goto(production + "/en/privacy/");
  await consent(page, true);
  await expect.poll(() => posts.length).toBe(1);
  await page.waitForLoadState("networkidle");
  await page.reload();
  await page.waitForLoadState("networkidle");
  expect(posts).toHaveLength(2);
});

test("a missing page stays private after opt-in", async ({ page, baseURL }) => {
  const posts = await fixture(page, baseURL!);
  await page.goto(production + "/en/privacy/");
  await consent(page, true);
  await expect.poll(() => posts.length).toBe(1);
  await page.waitForLoadState("networkidle");
  const response = await page.goto(production + "/en/ideas/unpublished/?id=private");
  expect(response?.status()).toBe(404);
  await page.waitForLoadState("networkidle");
  expect(posts).toHaveLength(1);
});
