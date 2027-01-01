import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import sharp from 'sharp';

export const hash = bytes => createHash('sha256').update(bytes).digest('hex');

// An original tile pattern. Each wide pixel block expands one small pixel 4 × 4.
async function make(scale) {
  const width = 320 * scale, height = 180 * scale;
  const pixels = Buffer.alloc(3 * width * height);
  let i = 0;
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const x = Math.floor(col / scale), y = Math.floor(row / scale);
      const tile = (Math.floor(x / 20) * 7 + Math.floor(y / 20) * 3) % 5;
      const arch = (x % 20 - 10) ** 2 + (y % 20 - 14) ** 2 < 72;
      pixels[i++] = arch ? 240 : 12 + tile * 20;
      pixels[i++] = arch ? 118 + tile * 22 : 56;
      pixels[i++] = arch ? 65 : 93 + tile * 14;
    }
  }
  const body = await sharp(pixels, {raw:{width,height,channels:3}}).png().toBuffer();
  return {body, info:{width,height,bytes:body.length,sha256:hash(body),rgb:hash(pixels)}};
}
const files = {'/small.png':await make(1), '/wide.png':await make(4)};
export const manifest = Object.fromEntries(Object.entries(files).map(([url,f])=>[url,f.info]));

function html(mode, card) {
  const choices = '/small.png 320w, /wide.png 1280w';
  const sizes = '(min-width: 1320px) 1280px, 320px';
  const preload = ['fixed','extra'].includes(mode) ? '<link rel="preload" as="image" href="/wide.png">' :
    mode === 'matched' ? `<link rel="preload" as="image" imagesrcset="${choices}" imagesizes="${sizes}">` : '';
  const restricted = ['picture','extra'].includes(mode);
  const image = restricted
    ? '<picture><source media="(min-width: 1320px)" srcset="/wide.png"><img alt="Rows of amber arches" src="/small.png"></picture>'
    : `<img alt="Rows of amber arches" src="/small.png" srcset="${choices}" sizes="${mode === 'wrong' ? '1280px' : sizes}">`;
  return `<!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Arcades</title>${preload}
    <style>
      body { margin: 20px; font: 17px system-ui; color: #143252; }
      h1 { margin:0 0 16px; line-height:48px; }
      img { display:block; width:320px; height:auto; }
      @media(min-width:1320px) { img { width:1280px; } }
    </style>
    <h1>Arcades</h1>
    ${image}
    <p>${card === 1 ? 'The exhibit' : 'The tile pattern'}</p>
    <a href="/detail">View detail</a></html>`;
}

export async function gallery(mode) {
  const receipts = [];
  const server = createServer((req,res)=>{
    const path = req.url;
    if (path === '/' || path === '/detail') {
      res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'});
      res.end(html(mode, path === '/' ? 1 : 2));
    } else if (Object.hasOwn(files,path)) {
      const {body,info} = files[path];
      res.writeHead(200,{'Content-Type':'image/png','Content-Length':body.length,
        'Cache-Control':'public, max-age=3600'});
      res.once('finish',()=>receipts.push({path,bytes:body.length,sha256:info.sha256,status:res.statusCode}));
      res.end(body);
    } else {
      res.writeHead(path === '/favicon.ico' ? 204 : 404).end();
    }
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return {url:'http://127.0.0.1:'+server.address().port,receipts,close:()=>server.close()};
}
