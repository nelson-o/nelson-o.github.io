import { createServer } from 'node:http';

const book = [
  { size:'Small', sku:'LN-S', price:'38.00', currency:'USD', stock:'InStock', label:'In stock' },
  { size:'Large', sku:'LN-L', price:'67.50', currency:'CAD', stock:'OutOfStock', label:'Out of stock' }
];
const route = item => '/lantern?size=' + item.size.toLowerCase();

function markup(origin, fault) {
  if (fault === 'missing') return null;
  if (fault === 'malformed') return '{"@context":"https://schema.org",';
  const variants = book.map(item => ({
    '@type':'Product', name:'Dune Lantern — '+item.size, sku:item.sku, size:item.size,
    offers:{'@type':'Offer', url:origin + route(item), price:item.price,
      priceCurrency:item.currency, availability:'https://schema.org/'+item.stock}
  }));
  function swap([a,b], field) {
    [a[field], b[field]] = [b[field], a[field]];
  }
  if (fault === 'reordered') {
    variants.reverse();
    for (const v of variants) v.offers.price = Number(v.offers.price);
  }
  if (fault === 'sku' || fault === 'offers') swap(variants, fault);
  if (['price','priceCurrency','availability'].includes(fault)) {
    swap(variants.map(v=>v.offers),fault);
  }
  return JSON.stringify({'@context':'https://schema.org','@type':'ProductGroup',
    name:'Dune Lantern', productGroupID:'DUNE', variesBy:'https://schema.org/size',
    hasVariant:variants});
}

function html(origin, item, mode) {
  const raw = markup(origin, mode === 'repair' ? 'offers' : mode);
  return `<!doctype html><html lang="en"><meta charset="utf-8">
  <title>Dune Lantern</title>
  ${raw === null ? '' : '<script type="application/ld+json">'+raw+'</script>'}
  <h1>Dune Lantern</h1>
  <nav>${book.map(entry=>`<a href="${route(entry)}"${entry===item?' aria-current="page"':''}>${entry.size}</a>`).join(' ')}</nav>
  <main><p>${item.sku}</p><p>${item.currency} ${item.price}</p><p>${item.label}</p></main>
  <script>
    async function start() {
      const response = await fetch('/data'+location.search);
      const {item, graph} = await response.json();
      const fields = [item.sku, item.currency+' '+item.price, item.label];
      document.querySelectorAll('main p').forEach((p,i)=>p.textContent=fields[i]);
      if (graph !== null) document.querySelector('script[type="application/ld+json"]').textContent = graph;
      document.body.dataset.ready = 'yes';
    }
    start();
  </script></html>`;
}

export async function shop() {
  let mode = 'plain';
  const server = createServer((req,res)=>{
    const path = req.url.replace(/^\/data\?/, '/lantern?');
    const item = book.find(entry=>route(entry)===path);
    if (!item) return res.writeHead(req.url === '/favicon.ico' ? 204 : 404).end();
    const data = req.url !== path;
    res.writeHead(200,{'Cache-Control':'no-store',
      'Content-Type':(data?'application/json':'text/html')+'; charset=utf-8'});
    if (data) {
      const graph = mode === 'repair' ? markup(origin,'plain') :
        mode === 'regress' ? markup(origin,'offers') : null;
      res.end(JSON.stringify({item,graph}));
    } else res.end(html(origin,item,mode));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin = 'http://127.0.0.1:'+server.address().port;
  return {origin, setMode(value) {mode = value;}, close() {server.close();}};
}
