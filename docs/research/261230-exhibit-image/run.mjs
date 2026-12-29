import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import sharp from 'sharp';
import {gallery,hash,manifest} from './gallery.mjs';

const cases = [
  ['plain',390], ['matched',390], ['wrong',390], ['fixed',390],
  ['picture',390], ['extra',390], ['picture',1360], ['extra',1360]
];
const browser = await chromium.launch();
const options = {deviceScaleFactor:1,locale:'en-US',serviceWorkers:'block'};
console.log(JSON.stringify({node:process.version,chromium:browser.version(),
  playwright:createRequire(import.meta.url)('playwright/package.json').version,
  sharp:sharp.versions.sharp,options,manifest}));

async function visit(round, [mode,width]) {
  const site = await gallery(mode);
  const page = await browser.newPage({...options,viewport:{width,height:900}});
  const responses = [], errors = [], visits = [];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('requestfailed',r=>errors.push(r.url()));
  page.on('response',r=>{
    if (r.request().resourceType() === 'image') {
      responses.push({path:new URL(r.url()).pathname,status:r.status(),bytes:Number(r.headers()['content-length'])});
    }
  });
  try {
    for (const phase of ['cold','warm']) {
      if (phase === 'cold') await page.goto(site.url+'/');
      else {
        await page.getByRole('link',{name:'View detail'}).click();
        await page.waitForURL(site.url+'/detail',{waitUntil:'load'});
      }
      assert.equal(await page.locator('p').innerText(),phase === 'cold'?'The exhibit':'The tile pattern');
      const img = page.getByRole('img',{name:'Rows of amber arches'});
      await img.evaluate(el=>el.decode());
      await page.waitForTimeout(250);
      const {data:rgb,info} = await sharp(await img.screenshot()).removeAlpha().raw()
        .toBuffer({resolveWithObject:true});
      const facts = await img.evaluate(el=>{
        const box=el.getBoundingClientRect();
        return {current:new URL(el.currentSrc).pathname,box:[box.width,box.height],dpr:devicePixelRatio,
          entries:performance.getEntriesByType('resource').filter(e=>new URL(e.name).pathname.endsWith('.png'))
            .map(e=>({path:new URL(e.name).pathname,initiator:e.initiatorType,encoded:e.encodedBodySize,
              transfer:e.transferSize,delivery:e.deliveryType}))};
      });
      assert.deepEqual([info.width,info.height],facts.box);
      visits.push({phase,...facts,rgb:hash(rgb),responses:responses.splice(0),sent:site.receipts.splice(0)});
    }
    await page.close();
    assert.deepEqual([errors,responses,site.receipts],[[],[],[]]);
    console.log(JSON.stringify({round,mode,width,visits}));
  } finally { site.close(); }
}

try {
  for (let r=0;r<8;r++) {
    for (let n=0;n<cases.length;n++) await visit(r,cases[(n+r)%cases.length]);
  }
} finally { await browser.close(); }
