import { chromium } from 'playwright';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { shop } from './shop.mjs';

const modes = ['plain','offers','price','reordered','sku','priceCurrency','availability',
  'repair','regress','missing','malformed'];
const cases = modes.flatMap(mode=>['small','large'].map(size=>({mode,size})));
const options = {viewport:{width:390,height:700},deviceScaleFactor:1,locale:'en-US',serviceWorkers:'block'};
const seen = new Set();
function save(body) {
  const sha256 = createHash('sha256').update(body).digest('hex');
  if (!seen.has(sha256)) {
    console.log(JSON.stringify({sha256,body}));
    seen.add(sha256);
  }
  return sha256;
}

const browser = await chromium.launch();
const site = await shop();
console.log(JSON.stringify({node:process.version,chromium:browser.version(),
  playwright:createRequire(import.meta.url)('playwright/package.json').version,options,origin:site.origin}));
try {
  for (let round=0;round<5;round++) {
    for (let n=0;n<cases.length;n++) {
      const {mode,size} = cases[(n*7+round*5)%cases.length];
      const path = '/lantern?size='+size;
      site.setMode(mode);
      const page = await browser.newPage(options);
      const errors = [], requests = [];
      page.on('pageerror',e=>errors.push(e.message));
      page.on('requestfailed',r=>errors.push(r.url()));
      page.on('request',r=>requests.push(r.url()));
      const response = await page.goto(site.origin+path);
      assert.equal(response.status(),200);
      assert.equal(response.url(),site.origin+path);
      const html = save(await response.text());
      await page.waitForSelector('body[data-ready=yes]', {timeout:5000});
      const current = page.locator('nav a[aria-current=page]');
      const rows = page.locator('main p');
      assert.equal(await rows.count(),3);
      for (const el of [page.locator('h1'),current,...await rows.all()]) {
        assert(await el.isVisible());
        const box = await el.boundingBox();
        assert(box.x>=0 && box.y>=0 && box.x+box.width<=390 && box.y+box.height<=700);
      }
      const ui = {title:await page.locator('h1').innerText(),size:await current.innerText(),
        href:await current.getAttribute('href'),lines:await rows.allInnerTexts()};
      const dom = (await page.locator('script[type="application/ld+json"]').allTextContents()).map(save);
      assert.equal(page.url(),response.url());
      await page.close();
      assert.deepEqual(errors,[]);
      assert.deepEqual(requests,[site.origin+path,site.origin+'/data?size='+size]);
      console.log(JSON.stringify({round,mode,path,html,ui,dom}));
    }
  }
} finally {
  site.close();
  await browser.close();
}
