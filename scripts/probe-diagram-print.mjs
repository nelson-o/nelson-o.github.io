import { chromium } from "@playwright/test";
import { createHash } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import path from "node:path";
import { generateDigest } from "./probe-diagram-generation.mjs";

const root = process.cwd();
const evidence = process.env.PRINT_EVIDENCE;
const scratch = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || "/tmp", "diagram-export-"));
const env = { ...process.env, FONTCONFIG_FILE: path.resolve("scripts/fixtures/noto-sans/fonts.conf") };
const hash = data => createHash("sha256").update(data).digest("hex");
const route = "/en/ideas/agent-loops/";
const head = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const report = { head, pullRequestHead: process.env.PR_HEAD, route, viewport: [390,844], exports: {}, prints: {} };
fs.mkdirSync(evidence, { recursive: true });

function inventory(dir) {
  const files = fs.readdirSync(dir, {recursive:true}).sort().filter(f => fs.statSync(path.join(dir,f)).isFile());
  return Object.fromEntries(files.map(f => [f,hash(fs.readFileSync(path.join(dir,f)))]));
}

let artifact;
report.entries = await generateDigest(env, (entries, digest) => {
  if (digest !== "35e26001dd3f33782b5afffce2db1641757fb2831f78eb8234c22fe79d7177f4") throw Error("Generator mismatch: " + digest);
  const {svg, sourceKey} = entries[0];
  report.firstSvg = hash(svg);
  let scoped = svg;
  for (const id of [...svg.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]).sort((a,b)=>b.length-a.length)) {
    scoped = scoped.replaceAll('id="'+id+'"','id="INSTANCE-'+id+'"');
    scoped = scoped.replace(new RegExp("#"+id.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"(?![\\w-])","g"),"#INSTANCE-"+id);
  }
  artifact = JSON.stringify({artifacts:{[sourceKey]:{svg:scoped}}});
});
report.manifest = hash(artifact);
execFileSync("git",["checkout-index","--all","--prefix="+scratch+"/"]);
fs.symlinkSync(path.resolve("node_modules"),path.join(scratch,"node_modules"),"dir");
fs.writeFileSync(path.join(scratch,"lib/mdx/chart-probe.json"),artifact);
execFileSync("git",["apply","--unidiff-zero","--no-index",path.resolve("scripts/fixtures/diagram-print/first-chart.patch")],{cwd:scratch});
execFileSync("bun",["run","build"],{cwd:scratch,stdio:"inherit"});
for (const [kind,dir,port] of [["ordinary",path.resolve("out"),4741],["candidate",path.join(scratch,"out"),4742]]) {
  const files = inventory(dir);
  fs.writeFileSync(path.join(evidence,kind+"-files.json"),JSON.stringify(files));
  const routeHash = files[route.slice(1)+"index.html"];
  report.exports[kind] = { inventory: hash(JSON.stringify(files)), routeHash };
  const server = spawn("bun",["scripts/preview-export.ts"],{env:{...process.env,EXPORT_DIR:dir,PORT:String(port)},stdio:["ignore","pipe","inherit"]});
  try {
    await Promise.race([once(server.stdout,"data"),once(server,"exit").then(()=>{throw Error("Preview exited");})]);
    for (const readiness of kind==="ordinary"?["immediate","ready"]:["immediate"]) {
      const browser = await chromium.launch({env});
      try {
        const page = await browser.newPage({ viewport:{width:390,height:844}, deviceScaleFactor:1,isMobile:true,hasTouch:true,colorScheme:"light" });
        await page.addInitScript(()=>addEventListener("beforeprint",()=>{window.printOrigin=scrollY;},{once:true}));
        const response = await page.goto("http://localhost:"+port+route+"?theme=light",{waitUntil:"load"});
        if (readiness==="ready") {
          await page.waitForFunction(()=>document.querySelectorAll("[data-mermaid-chart] svg").length===5);
          await page.evaluate(()=>document.fonts.ready);
        }
        const name = kind+"-"+readiness;
        await page.pdf({path:path.join(evidence,name+".pdf"),format:"A4",printBackground:true,margin:{top:"12mm",bottom:"12mm",left:"12mm",right:"12mm"}});
        const body = await response.body();
        const scrollY = await page.evaluate(()=>window.printOrigin);
        if(hash(body)!==routeHash || scrollY!==0 || body.includes('data-static-chart')!==(kind==="candidate")) throw Error("Unexpected served export or print origin");
        report.prints[name]={served:hash(body),scrollY,chrome:browser.version()};
      } finally { await browser.close(); }
    }
  } finally {server.kill();}
}
fs.writeFileSync(path.join(evidence,"report.json"),JSON.stringify(report,null,2));
console.log(JSON.stringify(report));
