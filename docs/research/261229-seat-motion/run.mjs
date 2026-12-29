import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {chromium} from 'playwright';

const versions = {node:process.version, playwright:createRequire(import.meta.url)('playwright/package.json').version};
const variants = ['still','seat','wrapper','tint','script','late','cached'];
const cases = variants.flatMap(mode => ['startup','switch'].map(path => ({mode,path})));
cases.push({mode:'still',path:'normal'});
const browser = await chromium.launch();
const settings = {viewport:{width:390,height:640},deviceScaleFactor:1,locale:'en-US',serviceWorkers:'block'};
console.log(JSON.stringify({...versions,chromium:browser.version(),settings,columns:['ms','top','animationName','documentAnimations']}));
try {
  for (let round=0; round<5; round++) {
    for (let i=0; i<cases.length; i++) {
      const {mode,path} = cases[(i*7+round*4)%cases.length];
      const page = await browser.newPage({...settings,reducedMotion:path==='startup'?'reduce':'no-preference'});
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.goto(new URL('seats.html#'+mode,import.meta.url).href);
      const pref = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
      const initial = await page.evaluate(pref);
      if (path==='switch') {
        await page.emulateMedia({reducedMotion:'reduce'});
        await page.waitForFunction(pref);
      }
      await page.evaluate(async () => {
        await document.fonts.ready;
        const seat = document.querySelector('#seat');
        const status = document.querySelector('output');
        window.record = new Promise(resolve => {
          document.addEventListener('click', event => {
            const start = performance.now();
            const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
            const before = seat.getBoundingClientRect().top;
            const frames = [];
            function sample() {
              const ms = Math.round((performance.now()-start)*10)/10;
              frames.push([ms,+seat.getBoundingClientRect().top.toFixed(3),
                getComputedStyle(seat).animationName,document.getAnimations().length]);
              if (ms<900) return requestAnimationFrame(sample);
              const s = getComputedStyle(seat);
              resolve({trusted:event.isTrusted,reduce,before,frames,status:status.innerText,
                marked:[...document.querySelectorAll('b')].filter(el=>getComputedStyle(el).outlineStyle==='solid')
                  .map(el=>el.innerText),color:s.backgroundColor});
            }
            requestAnimationFrame(sample);
          },{once:true,capture:true});
        });
      });
      await page.getByRole('button',{name:'Find my seat'}).click();
      await page.waitForFunction(()=>document.querySelector('output').value!=='Ready');
      const result = await page.evaluate(() => Promise.race([window.record,
        new Promise((_,reject)=>setTimeout(()=>reject(Error('missing trace')),4000))]));
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify({round,mode,path,initial,...result}));
      await page.close();
    }
  }
} finally { await browser.close(); }
