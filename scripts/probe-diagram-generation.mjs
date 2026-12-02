import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const root = process.cwd(), req = createRequire(path.join(root, 'package.json'));
const { chromium } = req('@playwright/test');
const hash = x => createHash('sha256').update(x).digest('hex');
const read = f => fs.readFileSync(path.join(root, f));
const mdx = read('content/en/ideas/agent-loops.mdx').toString().replace(/^---\n[\s\S]*?\n---\n/, '');
const { compile } = await import(pathToFileURL(req.resolve('@mdx-js/mdx')));
const charts = [];
await compile(mdx, { remarkPlugins: [() => tree => { function visit(n) { if (n.type === 'code' && n.lang === 'mermaid')
            charts.push(n.value.trim()); for (const c of n.children || [])
            visit(c); } visit(tree); }] });
if (charts.length !== 5)
    throw Error('Expected five Mermaid fences');
const globals = read('app/globals.css').toString(), fa = read('public/vendor/fontawesome/css/all.min.css').toString();
const configFile = fs.readFileSync(new URL('./fixtures/noto-sans/diagram-theme.js', import.meta.url), 'utf8');
const assets = new Map();
for (const f of fs.readdirSync(path.join(root, 'public/vendor/fontawesome/webfonts')).filter(f => f.endsWith('.woff2'))) {
    const b = read('public/vendor/fontawesome/webfonts/' + f);
    assets.set('/vendor/fontawesome/webfonts/' + f, b);
}
assets.set('/vendor/fontawesome/css/all.min.css', Buffer.from(fa));
assets.set('/renderer.js', read('node_modules/mermaid/dist/mermaid.min.js'));
const html = '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>' + globals + ':root{--font-sans:"Noto Sans",sans-serif}</style><link rel="stylesheet" href="/vendor/fontawesome/css/all.min.css"></head><body><main data-section="ideas"></main></body></html>';
export async function generateDigest(env, capture) {
    const b = await chromium.launch({ env });
    try {
        const entries = [];
        for (const mode of ['light', 'dark']) {
            const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, colorScheme: mode });
            const blocked = [];
            await p.route('**/*', r => { const u = new URL(r.request().url()); if (u.origin === 'http://generator.invalid' && u.pathname === '/')
                return r.fulfill({ contentType: 'text/html', body: html }); if (u.origin === 'http://generator.invalid' && assets.has(u.pathname))
                return r.fulfill({ contentType: u.pathname.endsWith('.js') ? 'text/javascript' : u.pathname.endsWith('.css') ? 'text/css' : u.pathname.endsWith('woff2') ? 'font/woff2' : 'font/ttf', body: assets.get(u.pathname) }); blocked.push(u.href); return r.abort(); });
            await p.goto('http://generator.invalid/');
            await p.evaluate(m => document.documentElement.className = 'theme-' + m, mode);
            await p.addScriptTag({ url: '/renderer.js' });
            await p.addScriptTag({ content: configFile });
            await p.evaluate(() => { for (const w of [400, 700]) {
                const s = document.createElement("span");
                s.id = "font" + w;
                s.style.fontWeight = w;
                s.textContent = "English text";
                document.body.append(s);
            } });
            await p.evaluate(async () => { await document.fonts.ready; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); document.body.getBoundingClientRect(); });
            const c = await p.context().newCDPSession(p);
            await c.send("DOM.enable");
            await c.send("CSS.enable");
            const { root: doc } = await c.send("DOM.getDocument");
            for (const [weight, name] of [[400, "NotoSans-Regular"], [700, "NotoSans-Bold"]]) {
                const { nodeId } = await c.send("DOM.querySelector", { nodeId: doc.nodeId, selector: "#font" + weight });
                const { fonts } = await c.send("CSS.getPlatformFontsForNode", { nodeId });
                if (fonts.length !== 1 || fonts[0].postScriptName !== name || fonts[0].isCustomFont)
                    throw Error("Unexpected platform metrics " + JSON.stringify(fonts));
            }
            await p.evaluate(() => document.querySelectorAll("#font400,#font700").forEach(n => n.remove()));
            for (const [i, source] of charts.entries()) {
                const id = 'pre-' + i + '-' + hash(source).slice(0, 12);
                const result = await p.evaluate(async ({ source, id }) => {
                    await Promise.all(['400 16px "Noto Sans"', '700 16px "Noto Sans"', '900 16px "Font Awesome 6 Free"'].map(async (f) => { if (!(await document.fonts.load(f)).length && f.includes('Awesome'))
                        throw Error('Font unavailable ' + f); }));
                    const palette = {};
                    const css = getComputedStyle(document.querySelector('main'));
                    for (const [k, v] of Object.entries({ background: 'bg-elevated', surface: 'surface-strong', text: 'text', muted: 'text-muted', border: 'border-strong', accent: 'accent', accentSoft: 'accent-soft' }))
                        palette[k] = css.getPropertyValue('--color-' + v).trim().replace(/, /g, ',');
                    mermaid.initialize({ ...window.config(palette), deterministicIds: true, deterministicIDSeed: id });
                    const { svg } = await mermaid.render(id, source);
                    return { palette, svg };
                }, { source, id });
                entries.push({ i, mode, id, sourceKey: hash(source), ...result });
            }
            if (blocked.length)
                throw Error('Unexpected requests ' + blocked);
            await p.close();
        }
        const digest = hash(JSON.stringify(entries));
        capture?.(entries, digest);
        return digest;
    }
    finally {
        await b.close();
    }
}
