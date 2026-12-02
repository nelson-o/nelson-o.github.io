import { chromium } from "@playwright/test";
import { createHash } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import path from "node:path";
import { generateDigest } from "./probe-diagram-generation.mjs";

process.on("uncaughtException", error => {
  console.error("::error title=Candidate PDF capture::" + String(error.stack || error).replaceAll("%","%25").replaceAll("\n","%0A").slice(0,3500));
  process.exit(1);
});
const evidence = process.env.PRINT_EVIDENCE;
const scratch = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || "/tmp", "diagram-export-"));
const env = { ...process.env, FONTCONFIG_FILE: path.resolve("scripts/fixtures/noto-sans/fonts.conf") };
const hash = data => createHash("sha256").update(data).digest("hex");
const route = "/en/ideas/agent-loops/";
const head = process.env.GITHUB_SHA || execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const report = { head, pullRequestHead: process.env.PR_HEAD, route, viewport: [390,844], exports: {}, prints: {} };
fs.mkdirSync(evidence, { recursive: true });

function inventory(dir) {
  const files = fs.readdirSync(dir, {recursive:true}).sort().filter(f => fs.statSync(path.join(dir,f)).isFile());
  return Object.fromEntries(files.map(f => [f,hash(fs.readFileSync(path.join(dir,f)))]));
}

let artifact;
report.entries = await generateDigest(env, (entries, digest) => {
  if (digest !== "35e26001dd3f33782b5afffce2db1641757fb2831f78eb8234c22fe79d7177f4") throw Error("Generator mismatch: " + digest);
  const artifacts = {};
  report.svgHashes = {};
  for (const {svg, sourceKey, mode} of entries) {
    let scoped = svg;
    for (const id of [...svg.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]).sort((a,b)=>b.length-a.length)) {
      scoped = scoped.replaceAll('id="'+id+'"','id="INSTANCE-'+id+'"');
      scoped = scoped.replace(new RegExp("#"+id.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"(?![\\w-])","g"),"#INSTANCE-"+id);
    }
    (artifacts[sourceKey] ??= {})[mode] = {svg: scoped};
    (report.svgHashes[sourceKey] ??= {})[mode] = hash(svg);
  }
  artifact = JSON.stringify({artifacts});
});
// Verify all ten generated SVGs in the browser's actual navigation response.
function verifyInlineCharts(html) {
  const figures = [...html.matchAll(/<figure[^>]* data-static-chart="([a-f0-9]+)"[^>]*>([\s\S]*?)<\/figure>/g)];
  const {artifacts} = JSON.parse(artifact);
  if (figures.length !== Object.keys(artifacts).length) throw Error("Incomplete inline chart manifest");
  for (const [, key, figure] of figures) {
    for (const mode of ["light", "dark"]) {
      const start = figure.indexOf('data-diagram-mode="'+mode+'"><svg');
      const prefix = figure.slice(start).match(/<svg id="(static-[^"]+?-(?:light|dark)-)pre-/)?.[1];
      if (start < 0 || !prefix || !figure.slice(start).startsWith('data-diagram-mode="'+mode+'">'+artifacts[key][mode].svg.replaceAll("INSTANCE-",prefix))) {
        throw Error("Inline SVG differs from the generated artifact: "+key+" "+mode);
      }
    }
  }
}
report.manifest = hash(artifact);
// Actions checkout can materialize a source archive in a container without Git.
const excluded = new Set([".git", ".next", "node_modules", "out", "test-results", "playwright-report"]);
for (const name of fs.readdirSync(".")) {
  if (!excluded.has(name)) fs.cpSync(name, path.join(scratch,name), {recursive:true});
}
fs.symlinkSync(path.resolve("node_modules"),path.join(scratch,"node_modules"),"dir");
fs.writeFileSync(path.join(scratch,"lib/mdx/chart-probe.json"),artifact);
for (const file of ["lib/mdx/render.tsx", "components/ui/mermaid-block.module.css"]) {
  const target = path.join(scratch,file);
  const { original, edits } = JSON.parse(fs.readFileSync("scripts/fixtures/diagram-print/edits.json"))[file];
  let source = fs.readFileSync(target,"utf8");
  if (hash(source) !== original) throw Error("Unexpected candidate input: " + file);
  for (const [before, after] of edits) {
    if (source.split(before).length !== 2) throw Error("Ambiguous candidate edit: " + file);
    source = source.replace(before, () => after);
  }
  fs.writeFileSync(target,source);
}
execFileSync("bun",["run","build"],{cwd:scratch,stdio:"inherit"});
for (const [kind,dir,port] of [["ordinary",path.resolve("out"),4741],["candidate",path.join(scratch,"out"),4742]]) {
  const files = inventory(dir);
  fs.writeFileSync(path.join(evidence,kind+"-files.json"),JSON.stringify(files));
  const routeHash = files[route.slice(1)+"index.html"];
  report.exports[kind] = { inventory: hash(JSON.stringify(files)), routeHash };
  const server = spawn("bun",["scripts/preview-export.ts"],{env:{...process.env,EXPORT_DIR:dir,PORT:String(port)},stdio:["ignore","pipe","inherit"]});
  try {
    await Promise.race([once(server.stdout,"data"),once(server,"exit").then(()=>{throw Error("Preview exited");})]);
    for (const theme of ["light", "dark"]) {
      for (const readiness of kind==="ordinary"?["immediate","ready"]:["immediate"]) {
        const browser = await chromium.launch({env});
        try {
          const page = await browser.newPage({ viewport:{width:390,height:844}, deviceScaleFactor:1,isMobile:true,hasTouch:true,colorScheme:theme });
          await page.addInitScript(()=>addEventListener("beforeprint",()=>{window.printOrigin=scrollY;
            window.printCharts = [...document.querySelectorAll("[data-static-chart]")].map(figure => ({
              key: figure.dataset.staticChart,
              modes: [...figure.querySelectorAll("[data-diagram-mode]")].filter(el => el.getBoundingClientRect().height > 0 && el.querySelector("svg")).map(el => el.dataset.diagramMode)
            }));},{once:true}));
          const response = await page.goto("http://localhost:"+port+route+"?theme="+theme,{waitUntil:"load"});
          if (readiness==="ready") {
            await page.waitForFunction(()=>document.querySelectorAll("[data-mermaid-chart] svg").length===5);
            await page.evaluate(()=>document.fonts.ready);
          }
          const name = theme+"-"+kind+"-"+readiness;
          await page.pdf({path:path.join(evidence,name+".pdf"),format:"A4",printBackground:true,margin:{top:"12mm",bottom:"12mm",left:"12mm",right:"12mm"}});
          const body = await response.body();
          if (kind === "candidate") verifyInlineCharts(body.toString("utf8"));
          const scrollY = await page.evaluate(()=>window.printOrigin);
          if(hash(body)!==routeHash || scrollY!==0 || body.includes('data-static-chart')!==(kind==="candidate")) throw Error("Unexpected served export or print origin");
          const charts = await page.evaluate(()=>window.printCharts);
          const expected = kind === "candidate" ? Object.keys(report.svgHashes).map(key => ({key,modes:[theme]})) : [];
          if (JSON.stringify(charts)!==JSON.stringify(expected)) throw Error("Unexpected chart assets at print: "+name+" "+JSON.stringify(charts));
          report.prints[name]={served:hash(body),scrollY,charts,chrome:browser.version()};
        } finally { await browser.close(); }
      }
    }
  } finally {server.kill();}
}
fs.writeFileSync(path.join(evidence,"report.json"),JSON.stringify(report,null,2));
console.log("::notice title=Captured PDF provenance::" + JSON.stringify(report));
