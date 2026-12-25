import { createServer } from 'node:http'
import { once } from 'node:events'

// Each trial has its own loopback origin. No worker is registered on the actual site.
const shell = build => `<!doctype html><title>Calendar</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<h1>Appointments · ${build}</h1>
<button id="install" disabled>Update and reopen</button>
<button id="show">Show appointments</button><ol></ol>
<script type="module">
const sw = navigator.serviceWorker, install = document.querySelector('#install')
const record = event => sessionStorage.steps = JSON.stringify([
  ...JSON.parse(sessionStorage.steps || '[]'), [event, Date.now()]
])
record('opened-${build}')
sw.addEventListener('controllerchange', () => record('controllerchange'))
const reg = await sw.register('/worker.js', {updateViaCache:'none'})
await sw.ready
record('ready')
window.registration = reg
window.check = async () => {
  await reg.update()
  if (!reg.waiting) {
    const next = reg.installing
    if (!next) throw Error('No new install')
    await new Promise(resolve => {
      const done = () => { if (reg.waiting) resolve() }
      next.addEventListener('statechange', done)
      done()
    })
  }
  record('waiting')
  install.disabled = false
}
install.onclick = async () => {
  install.disabled = true
  record('accepted')
  const changed = new Promise(resolve =>
    sw.addEventListener('controllerchange', resolve, {once:true}))
  const channel = new MessageChannel()
  const ack = new Promise(resolve => channel.port1.onmessage = e => resolve(e.data))
  reg.waiting.postMessage('apply', [channel.port2])
  const disposition = await ack
  record(disposition)
  if (disposition === 'activating') await changed
  record('reopen')
  location.reload()
}
document.querySelector('#show').onclick = async () => {
  const module = await import('/slots.js')
  record('module-'+module.release)
  for (const id of module.list()) {
    const row = document.createElement('li')
    row.textContent = id
    document.querySelector('ol').append(row)
  }
  document.querySelector('ol').dataset.complete = 'yes'
}
</script>`

const worker = (build, fault) => `
const version = '${build}', fault = '${fault}', bucket = 'calendar-'+version
self.addEventListener('install', e => e.waitUntil(
  caches.open(bucket).then(cache => cache.addAll(['/calendar','/slots.js']))
))
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))
self.addEventListener('message', e => {
  if (e.data === 'version') e.ports[0].postMessage(version)
  if (e.data === 'apply') {
    if (fault === 'early') {
      e.ports[0].postMessage('still-waiting')
    } else {
      e.ports[0].postMessage('activating')
      e.waitUntil(self.skipWaiting())
    }
  }
})
self.addEventListener('fetch', e => {
  const path = new URL(e.request.url).pathname
  if (path !== '/calendar' && path !== '/slots.js') return
  const stale = (fault === 'shell' && path === '/calendar') ||
                (fault === 'chunk' && path === '/slots.js')
  e.respondWith(caches.open(stale ? 'calendar-A' : bucket).then(c => c.match(e.request)))
})
`

function slots(version, mode) {
  const ids = version === 'A' ? ['09:00','11:00'] : ['09:00','14:00']
  const list = mode === 'reverse' ? 'ids.slice().reverse()' :
    mode === 'wrong-id' ? "[ids[0],'15:00']" : 'ids'
  return `export const release = '${version}'
const ids = ${JSON.stringify(ids)}
export function list() {return ${list}}`
}

export async function openCalendar(mode) {
  let version = 'A'
  const requests = []
  const server = createServer((req,res) => {
    const fault = version === 'A' ? 'healthy' : mode
    const pages = {
      '/calendar':['text/html; charset=utf-8',shell(version)],
      '/worker.js':['text/javascript',worker(version, fault)],
      '/slots.js':['text/javascript',slots(version, fault)]
    }
    const entry = pages[req.url]
    if (!Array.isArray(entry)) return res.writeHead(404).end()
    requests.push([version,req.url,req.headers['x-probe']?'probe':'browser'])
    res.writeHead(200,{'Content-Type':entry[0],'Cache-Control':'no-store'}).end(entry[1])
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  return {url:'http://127.0.0.1:'+server.address().port, requests,
    deploy:()=>{version='B'}, close:()=>{server.close(); server.closeAllConnections()}}
}
