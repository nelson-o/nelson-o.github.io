import { createServer } from 'node:http';
import { once } from 'node:events';
import { test, expect } from '@playwright/test';

function exhibit(mode) {
  const document = `<!doctype html><title>Gallery</title>
    <button disabled>Open guide</button><output></output>
    <script>
      const button = document.querySelector('button')
      button.onclick = e => {
        if (e.isTrusted) document.querySelector('output').textContent = 'Gallery 14'
      }
      fetch('/guide').then(async response => {
        await response.text()
        if (response.ok && ${mode !== 'locked'}) {
          if (${mode === 'slow'}) setTimeout(() => button.disabled = false, 180)
          else button.disabled = false
        }
        if (${mode === 'cover'}) {
          const sheet = document.createElement('div')
          sheet.style = 'position:fixed;inset:0'
          document.body.append(sheet)
        }
        document.body.dataset.loaded = 'yes'
      })
    </script>`;
  return createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.url === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html' }).end(document);
    } else if (req.url === '/guide') {
      res.writeHead(mode === 'busy' ? 503 : 200).end('Gallery 14');
    } else res.writeHead(404).end();
  });
}

const modes = ['plain', 'busy', 'slow', 'locked', 'cover'];
for (let round = 0; round < 3; ++round) {
  for (let i = 0; i < modes.length; ++i) {
    const mode = modes[(i + 2 * round) % modes.length];
    test(`${round}-${mode}`, async ({ page, browser }, info) => {
      const server = exhibit(info.retry ? 'plain' : mode);
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      const base = 'http://127.0.0.1:' + server.address().port;
      const log = { browser: browser.version(), events: [], errors: [] };
      page.on('pageerror', e => log.errors.push(e.name));
      for (const event of ['request', 'response', 'requestfinished', 'requestfailed']) {
        page.on(event, x => {
          if (x.url() === base + '/guide')
            log.events.push(event === 'response' ? x.status() : event);
        });
      }
      const open = page.getByRole('button', { name: 'Open guide', exact: true });
      const sample = () => open.evaluate(button => {
        const r = button.getBoundingClientRect();
        return {
          disabled: button.disabled,
          center: document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.tagName,
          text: document.querySelector('output').innerText,
        };
      });
      try {
        await page.goto(base);
        await page.locator('body[data-loaded=yes]').waitFor();
        log.before = await sample();
        try {
          await open.click({ timeout: 1000 });
          log.click = 'returned';
        } catch (error) {
          log.click = error.message.split('\n')[0];
          throw error;
        } finally {
          log.after = await sample();
        }
        await expect(page.locator('output')).toHaveText('Gallery 14');
      } finally {
        server.close();
        server.closeAllConnections();
        await info.attach('observed', { body: JSON.stringify(log), contentType: 'application/json' });
      }
    });
  }
}
