import { chromium } from "@playwright/test";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readFile, readlink } from "node:fs/promises";

const baseline = {
  browserVersion: "147.0.7727.15",
  browserDigest: "22d72b589f908111fa29ff4e61ead8a0601e925177f59c70e2e851c22e9b1886",
  fonts: [
    { weight: 400, name: "NotoSans-Regular", digest: "89c3c497f618fdaa0b2d1e98fef93582f28c71debd2c4a8cdf41f190ced2909d" },
    { weight: 700, name: "NotoSans-Bold", digest: "e83493c945848ecd4a9ad0f6d19164541a0d3e23a9c952304a00a46e00272ac5" },
  ],
};

async function digest(file) {
  return createHash("sha256").update(await readFile(file)).digest("hex");
}

const fixture = new URL("./fixtures/noto-sans/", import.meta.url);
for (const font of baseline.fonts) {
  if (await digest(new URL(font.name + ".ttf", fixture)) !== font.digest) {
    throw new Error("Native font fixture failed integrity check: " + font.name);
  }
}
const env = { ...process.env, FONTCONFIG_FILE: fileURLToPath(new URL("fonts.conf", fixture)) };
const server = await chromium.launchServer({ env });
try {
  const browser = await chromium.connect(server.wsEndpoint());
  const executable = await readlink(`/proc/${server.process().pid}/exe`);
  const version = browser.version();
  const browserDigest = await digest(executable);
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true });
  await page.setContent('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font:16px "Noto Sans",sans-serif}</style><span id="w400">Agent loop runtime</span><b id="w700">Agent loop runtime</b>');
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  const fonts = [];
  for (const expected of baseline.fonts) {
    const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: `#w${expected.weight}` });
    const { fonts: selected } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
    const actual = [];
    for (const font of selected) {
      const candidates = execFileSync("fc-list", ["-f", "%{postscriptname}\t%{file}\n"], { encoding: "utf8", env })
        .trimEnd().split("\n").map(line => line.split("\t")).filter(([name]) => name === font.postScriptName);
      const files = [...new Set(candidates.map(([, file]) => file))];
      const fileDigest = files.length === 1 ? await digest(files[0]) : null;
      actual.push({ ...font, files, fileDigest });
    }
    const matches = actual.length === 1 && !actual[0].isCustomFont && actual[0].glyphCount > 0 &&
      actual[0].postScriptName === expected.name && actual[0].fileDigest === expected.digest;
    fonts.push({ expected, actual, matches });
  }
  const matches = version === baseline.browserVersion && browserDigest === baseline.browserDigest && fonts.every(font => font.matches);
  console.log(JSON.stringify({ version, executable, browserDigest, expectedBrowserVersion: baseline.browserVersion, expectedBrowserDigest: baseline.browserDigest, fonts, matches }, null, 2));
  if (process.env.GITHUB_ACTIONS === "true") {
    const summary = {
      version, browserDigest, matches,
      fonts: fonts.map(({ expected, actual, matches }) => ({
        weight: expected.weight, matches,
        selected: actual.map(({ postScriptName, glyphCount, isCustomFont, fileDigest }) =>
          ({ postScriptName, glyphCount, isCustomFont, fileDigest })),
      })),
    };
    const message = JSON.stringify(summary).replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");
    console.log(`::notice file=scripts/probe-diagram-fonts.mjs,line=1,title=Diagram rendering inputs::${message}`);
  }
  if (matches) {
    const { generateDigest } = await import("./probe-diagram-generation.mjs");
    const first = await generateDigest(env);
    const second = await generateDigest(env);
    const expected = "35e26001dd3f33782b5afffce2db1641757fb2831f78eb8234c22fe79d7177f4";
    const result = JSON.stringify({ first, second, expected, matches: first === expected && second === expected });
    console.log(`::notice title=Diagram generation::${result}`);
  }
  // A mismatch is a diagnostic result. Only a probe execution error should fail preview CI.
} finally {
  await server.close();
}
