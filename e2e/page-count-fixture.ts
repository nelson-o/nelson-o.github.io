import { expect, type Page, type Request } from "@playwright/test";
import { privacyFixture, production, settlePrivacyRoutes } from "./privacy-fixture";

export async function drain(page: Page) {
  await page.goto("about:blank");
  await settlePrivacyRoutes(page);
  await page.unrouteAll({ behavior: "wait" });
}

export const key = "nelson-page-count-v1";
export const notice = production + "/en/privacy/";
export const choice = (page: Page) => page.getByRole("checkbox", { name: "Allow page counts in this browser" });

export async function fixture(page: Page, baseURL: string, options: {
  fault?: "blocked" | "rejected" | "empty" | "oversized" | "replay";
  wait?: Promise<void>;
  bot?: boolean;
  difficulty?: number;
} = {}) {
  expect(new URL(baseURL).hostname).toBe("localhost");
  const posts: Request[] = [];
  await privacyFixture(page, baseURL);
  // The fixture serves the local export under the site origin and blocks all other traffic.
  await page.addInitScript((bot) => {
    Object.defineProperties(navigator, {
      webdriver: { value: false },
      userAgent: { value: bot ? "ExampleBot" : "Fixture browser" },
    });
  }, !!options.bot);
  await page.route("**/v1/collect", async (route) => {
    posts.push(route.request());
    const headers = { "access-control-allow-origin": production };
    const fault = options.fault;
    if (fault === "blocked") return route.abort();
    if ("token" in route.request().postDataJSON()) {
      return route.fulfill({ status: fault === "replay" ? 409 : 204, headers });
    }
    if (posts.length === 1) await options.wait;
    const token = fault === "empty" ? "" : fault === "oversized" ? "x".repeat(5000) : "fixture";
    return route.fulfill({ status: fault === "rejected" ? 403 : 200, json: { token, difficulty: options.difficulty ?? 0 }, headers });
  });
  return posts;
}

export async function optIn(page: Page) {
  await page.goto(notice);
  const box = choice(page);
  await expect(box).toBeEnabled();
  await expect(box).not.toBeChecked();
  await box.focus();
  await page.keyboard.press("Space");
  await expect(box).toBeChecked();
  await page.waitForLoadState("networkidle");
}
