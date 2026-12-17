import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { cpus } from "node:os";
import { createRequire } from "node:module";
import { benchmark } from "./fixture.mjs";

const [mode, executablePath, arg] = process.argv.slice(2);
const seed = Number(arg);
if (!executablePath || !Number.isSafeInteger(seed)) throw new Error("browser|shell /path/to/binary seed");
const hash = path => createHash("sha256").update(readFileSync(path)).digest("hex");
const env = {
  mode, node: process.version, platform: process.platform, arch: process.arch,
  cpu: cpus()[0].model, binary: hash(executablePath), fixture: hash(new URL("./fixture.mjs", import.meta.url))
};
let data;
if (mode === "browser") {
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    env.playwright = createRequire(import.meta.url)("playwright/package.json").version;
    env.version = browser.version();
    env.v8 = (await (await browser.newBrowserCDPSession()).send("Browser.getVersion")).jsVersion;
    const page = await browser.newPage({ offline: true });
    data = await page.evaluate(benchmark, seed);
  } finally {
    await browser.close();
  }
} else if (mode === "shell") {
  env.version = execFileSync(executablePath, ["--version"], { encoding: "utf8" }).trim();
  data = JSON.parse(execFileSync(executablePath, ["-e",
    'print(JSON.stringify((' + benchmark.toString() + ')(' + seed + ')))'
  ], { encoding: "utf8" }));
} else throw new Error(mode);
console.log(JSON.stringify({ env, ...data }, null, 2));
