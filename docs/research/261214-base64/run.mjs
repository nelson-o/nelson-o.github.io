import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { platform, arch, release } from "node:os";
import { pilot } from "./fixture.mjs";

const read = (path) => readFileSync(path, "utf8").trim();
const sha = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");
const host = {
  dateUTC: new Date().toISOString(),
  platform: platform(), arch: arch(), kernel: release(),
  os: read("/etc/os-release").match(/PRETTY_NAME="([^"]+)"/)?.[1],
  cpu: read("/proc/cpuinfo").match(/model name\s+: (.*)/)?.[1],
  cpuMax: read("/sys/fs/cgroup/cpu.max"),
  fixtureSHA256: sha(new URL("./fixture.mjs", import.meta.url)),
};
const support = {
  from: typeof Uint8Array.fromBase64, set: typeof Uint8Array.prototype.setFromBase64,
  atob: typeof globalThis.atob,
};

async function measure() {
  if (globalThis.Bun) {
    if (Bun.version !== "1.3.2") throw Error("Expected Bun 1.3.2");
    const runtime = { bun: Bun.version, revision: Bun.revision, webkit: process.versions.webkit,
      executableSHA256: sha(process.execPath), support };
    return { runtime, ...pilot() };
  }
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true });
  try {
    const context = await browser.newContext({ offline: true, serviceWorkers: "block" });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    const { product, jsVersion, revision } = await cdp.send("Browser.getVersion");
    const playwright = createRequire(import.meta.url)("playwright/package.json").version;
    if (product !== "Chrome/151.0.7922.173" || playwright !== "1.59.1" ||
        process.version !== "v24.19.0") throw Error("Check pinned browser and driver");
    const runtime = { product, jsVersion, revision, executableSHA256: sha("/usr/lib/chromium/chromium"),
      playwright, driver: process.version, driverSupport: support,
      crossOriginIsolated: await page.evaluate(() => globalThis.crossOriginIsolated) };
    return { runtime, ...await page.evaluate(pilot) };
  } finally {
    await browser.close();
  }
}

const result = await measure();
console.log(JSON.stringify({ host, ...result }));
