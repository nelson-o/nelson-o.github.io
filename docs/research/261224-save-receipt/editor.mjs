import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { once } from 'node:events'

// Test-only, on a new loopback origin per trial. Login mints a synthetic session.
const editor = local => `<!doctype html><title>Reader preferences</title>
<label>Digest <select disabled><option>daily</option><option>weekly</option></select></label>
<button disabled>Save</button><output></output>
<script type="module">
const menu = document.querySelector('select'), button = document.querySelector('button')
const data = await (await fetch('/preferences')).json()
menu.value = localStorage.digest || data.digest
menu.disabled = button.disabled = false
button.onclick = async () => {
  const digest = menu.value
  let status = 0
  if (!${local}) {
    status = (await fetch('/save', {method:'POST', body:digest})).status
  }
  if (${local} || status === 200) localStorage.digest = digest
  document.querySelector('output').textContent =
    status === 202 ? 'Queued' : status === 503 ? 'Try again' : 'Saved'
}
</script>`

export async function start(file, mode) {
  const db = new DatabaseSync(file)
  db.exec(`CREATE TABLE prefs(account TEXT PRIMARY KEY, digest TEXT, alerts TEXT);
    INSERT INTO prefs VALUES ('A','daily','daily'), ('B','daily','daily');`)
  const sessions = new Map(), commits = [], timers = []
  let epoch, saves = 0
  const elapsed = () => Math.round(performance.now() - epoch)
  function write(account, key, value) {
    db.prepare('UPDATE prefs SET '+key+'=? WHERE account=?').run(value, account)
    commits.push([elapsed(), account, key, value])
  }
  function save(account, value) {
    const apply = () => write(account, 'digest', value)
    switch (mode) {
      case 'noop': return 200
      case 'wrong-user': write('B', 'digest', value); return 200
      case 'wrong-key': write(account, 'alerts', value); return 200
      case 'revert': apply(); timers.push(setTimeout(() => write(account, 'digest', 'daily'), 600)); return 200
      case 'spill': apply(); write('B', 'digest', value); return 200
      case 'delayed': timers.push(setTimeout(apply, 600)); return 202
      case 'late': timers.push(setTimeout(apply, 1900)); return 202
      case 'dropped': return 202
      case 'error-after-write': apply(); return 503
      case 'immediate': apply(); return 200
      default: throw Error(mode)
    }
  }
  const server = createServer(async (req, res) => {
    const send = (code, text = '', type = 'text/plain') =>
      res.writeHead(code, {'Content-Type':type, 'Cache-Control':'no-store'}).end(text)
    if (req.method === 'POST' && /^\/login\/[AB]$/.test(req.url)) {
      const id = randomUUID()
      sessions.set('sid='+id, req.url.at(-1))
      res.setHeader('Set-Cookie', 'sid='+id+'; Path=/; HttpOnly; SameSite=Strict')
      return send(204)
    }
    const account = sessions.get(req.headers.cookie)
    if (!account) return send(401)
    if (req.url === '/') return send(200, editor(mode === 'local'), 'text/html')
    if (req.url === '/preferences') {
      const row = db.prepare('SELECT * FROM prefs WHERE account=?').get(account)
      return send(200, JSON.stringify(row), 'application/json')
    }
    if (req.url === '/save' && req.method === 'POST') {
      let body = ''
      for await (const part of req) body += part
      if (body !== 'weekly' || ++saves !== 1) return send(400)
      return send(save(account, body))
    }
    send(404)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return {
    url:'http://127.0.0.1:'+server.address().port, commits, elapsed,
    begin() { epoch = performance.now() },
    close() {
      timers.forEach(clearTimeout)
      server.close()
      server.closeAllConnections()
      db.close()
    }
  }
}
