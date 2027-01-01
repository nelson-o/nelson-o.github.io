import { expect, test } from "@playwright/test";
import { createHash } from "node:crypto";
import { production } from "./privacy-fixture";
import { choice, drain, fixture, key, notice, optIn } from "./page-count-fixture";

test.skip(process.env.E2E_PRIVACY_CONFIGURED !== "1", "Local fixture export only.");
test.afterEach(async ({ page }) => drain(page));

test("opt-in counts subsequent public views once and follows history", async ({ page, baseURL }) => {
  const posts = await fixture(page, baseURL!);
  await optIn(page);
  expect(posts).toHaveLength(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${production}/en/systems/platform-surfaces/?email=private#secret`, {
    referer: "https://www.google.com/search?q=private",
  });
  await expect.poll(() => posts.length).toBe(2);
  await page.evaluate(() => history.replaceState(history.state, "", "?theme=dark#new"));
  await page.setViewportSize({ width: 768, height: 900 });
  await page.locator('[data-privacy-controls] a[href="/en/privacy/"]').click();
  await expect.poll(() => posts.length).toBe(4);
  await page.goBack();
  await expect.poll(() => posts.length).toBe(6);
  await page.goForward();
  await expect.poll(() => posts.length).toBe(8);
  const article = "/en/systems/platform-surfaces";
  const views = [
    { version: 1, path: article, source: "search", device: "small" },
    { version: 1, path: "/en/privacy", source: "internal", device: "medium" },
    { version: 1, path: article, source: "internal", device: "medium" },
    { version: 1, path: "/en/privacy", source: "internal", device: "medium" },
  ];
  expect(posts.map((r) => r.postDataJSON())).toEqual(views.flatMap(view => [view, { ...view, token: "fixture", proof: 0 }]));
  for (const r of posts) {
    expect(r.method()).toBe("POST");
    expect(r.headers()["content-type"]).toBe("application/json");
    expect(await r.headerValue("referer")).toBeNull();
    expect(await r.headerValue("cookie")).toBeNull();
  }
  await choice(page).uncheck();
  expect(await page.evaluate((name) => localStorage.getItem(name), key)).toMatch(/^off:/);
  await page.goBack();
  await page.waitForLoadState("networkidle");
  expect(posts).toHaveLength(8);
});

for (const fault of ["blocked", "rejected", "empty", "oversized", "replay"] as const) {
  test(`no fallback or retry after ${fault}`, async ({ page, baseURL }) => {
    const posts = await fixture(page, baseURL!, { fault });
    await optIn(page);
    await page.goto(`${production}/ko/profile/2026/?id=1`);
    await expect(page.locator("main h1").first()).toBeVisible();
    // A static heading and network idle can both precede hydration.
    await expect.poll(() => posts.length).toBe(fault === "replay" ? 2 : 1);
    await page.waitForLoadState("networkidle");
    const view = { version: 1, path: "/ko/profile", source: "direct", device: "large" };
    expect(posts.map((r) => r.postDataJSON())).toEqual(fault === "replay"
      ? [view, { ...view, token: "fixture", proof: 0 }] : [view]);
  });
}

for (const condition of ["gpc", "dnt", "bot", "expired", "future", "old version", "blocked storage"] as const) {
  test(`skip counts for ${condition}`, async ({ page, baseURL }) => {
    const posts = await fixture(page, baseURL!, { bot: condition === "bot" });
    await page.addInitScript(({ name, condition }) => {
      const now = Date.now();
      const at = condition === "expired" ? now - 180 * 86400000 : condition === "future" ? now + 60000 : now;
      localStorage.setItem(condition === "old version" ? name + "-old" : name, `on:${at}`);
      if (condition === "gpc") Object.defineProperty(navigator, "globalPrivacyControl", { value: true });
      if (condition === "dnt") Object.defineProperty(navigator, "doNotTrack", { value: "1" });
      if (condition === "blocked storage") {
        const get = Storage.prototype.getItem;
        Storage.prototype.getItem = function (k) {
          if (k === name) throw new Error("unavailable");
          return get.call(this, k);
        };
      }
    }, { name: key, condition });
    await page.goto(notice);
    if (condition === "bot") expect(await page.evaluate(() => navigator.userAgent)).toBe("ExampleBot");
    await page.waitForLoadState("networkidle");
    expect(posts).toHaveLength(0);
  });
}

test("a missing page stays private after opt-in", async ({ page, baseURL }) => {
  const posts = await fixture(page, baseURL!);
  await optIn(page);
  const response = await page.goto(production + "/en/ideas/unpublished/?id=private");
  expect(response?.status()).toBe(404);
  await page.waitForLoadState("networkidle");
  expect(posts).toHaveLength(0);
});

test("another tab reflects withdrawal and a reload stays private", async ({ page, baseURL }) => {
  await fixture(page, baseURL!);
  await optIn(page);
  const other = await page.context().newPage();
  try {
    const posts = await fixture(other, baseURL!);
    await other.goto(notice);
    await expect(choice(other)).toBeChecked();
    await expect.poll(() => posts.length).toBe(2);
    await choice(page).uncheck();
    await expect(choice(other)).not.toBeChecked();
    await other.reload();
    await other.waitForLoadState("networkidle");
    expect(posts).toHaveLength(2);
  } finally {
    await drain(other);
    await other.close();
  }
});

test("a preview origin stays off even with a saved choice", async ({ page, baseURL }) => {
  const posts = await fixture(page, baseURL!);
  await page.route(baseURL! + "/**", route => route.continue());
  await page.addInitScript(name => localStorage.setItem(name, `on:${Date.now()}`), key);
  await page.goto(baseURL! + "/en/privacy/");
  await page.waitForLoadState("networkidle");
  await expect(choice(page)).toBeDisabled();
  expect(posts).toHaveLength(0);
});

for (const reason of ["withdrawal", "navigation", "blocked storage", "hidden"] as const) {
  test(`discard a late response after ${reason}`, async ({ page, baseURL }) => {
    let release!: () => void;
    const wait = new Promise<void>(resolve => { release = resolve; });
    const posts = await fixture(page, baseURL!, { wait });
    try {
      await optIn(page);
      await page.reload();
      await expect.poll(() => posts.length).toBe(1);
      if (reason === "withdrawal") await choice(page).uncheck();
      if (reason === "navigation") {
        await page.locator('main a[href="/en/profile/"]').click();
        await expect(page).toHaveURL(production + "/en/profile/");
        await expect.poll(() => posts.length).toBe(3);
      }
      if (reason === "hidden") await page.evaluate(() => {
        Object.defineProperty(document, "visibilityState", { value: "hidden" });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      if (reason === "blocked storage") await page.evaluate(() => {
        Object.defineProperty(window, "localStorage", { get() { throw new Error("blocked"); } });
      });
    } finally { release(); }
    await page.waitForLoadState("networkidle");
    const completions = posts.map(r => r.postDataJSON()).filter(data => data.token);
    expect(completions.map(data => data.path)).toEqual(reason === "navigation" ? ["/en/profile"] : []);
  });
}

for (const difficulty of [6, -1, 1.5, 15]) {
  test(`validate difficulty ${difficulty} before completion`, async ({ page, baseURL }) => {
    const posts = await fixture(page, baseURL!, { difficulty });
    await optIn(page);
    await page.goto(production + "/en/");
    await expect.poll(() => posts.length).toBe(difficulty === 6 ? 2 : 1);
    if (difficulty === 6) {
      const { token, proof, ...view } = posts[1].postDataJSON();
      expect(view).toEqual(posts[0].postDataJSON());
      expect(token).toBe("fixture");
      expect(Number.isInteger(proof) && proof >= 0 && proof <= 131071).toBe(true);
      const digest = createHash("sha256").update(`${token}:${proof}`).digest();
      expect(digest[0] >>> (8 - difficulty)).toBe(0);
    }
    await page.waitForLoadState("networkidle");
    expect(posts).toHaveLength(difficulty === 6 ? 2 : 1);
  });
}
