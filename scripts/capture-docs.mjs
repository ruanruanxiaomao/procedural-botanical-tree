#!/usr/bin/env node
/**
 * Optional helper: recapture the clean gallery shots in docs/assets from apps/studio/dist
 * with a real GPU through Playwright.
 *
 *   npm run build
 *   npm i -D playwright && npx playwright install chromium    # one-time, not a default dependency
 *   npm run screenshots
 *
 * The committed images under docs/assets were captured from the same build in Tabbit Browser
 * (Chromium, 1440×900, NVIDIA RTX 5060 Laptop). The UI-state shots (export menu, tabs, mobile)
 * were captured by hand with the same tooling; this script reproduces the gallery set:
 *   hero-oak, gallery-oak-golden, detail-canopy, detail-bark, gallery-pine-golden,
 *   gallery-pine-mist, gallery-willow-golden, gallery-snag-moon, triptych
 * Set HEADLESS=0 to watch the capture window (recommended on laptops with a discrete GPU).
 */
import http from 'node:http';
import path from 'node:path';
import { readFile, stat, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'apps/studio/dist');
const outDir = path.join(root, 'docs/assets');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.svg': 'image/svg+xml'
};

function serveStatic(dir) {
  return new Promise((resolve, reject) => {
    const srv = http.createServer(async (req, res) => {
      try {
        const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
        const file = path.join(dir, url === '/' ? 'index.html' : url);
        if (!file.startsWith(dir)) { res.writeHead(403); res.end(); return; }
        const info = await stat(file);
        if (!info.isFile()) { res.writeHead(404); res.end(); return; }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
        res.end(await readFile(file));
      } catch { res.writeHead(404); res.end('not found'); }
    });
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

const SHOTS = [
  // name, species, lighting, cards, camera position, camera target
  { name: 'hero-oak', species: 'oak', lighting: 'golden', cards: 6956, q: 90, cam: [9.5, 4.6, 15.5], tgt: [0, 6.6, 0] },
  { name: 'gallery-oak-golden', species: 'oak', lighting: 'golden', cards: 6956, cam: [12.6, 8.2, 23.2], tgt: [0, 5.4, 0] },
  { name: 'detail-canopy', species: 'oak', lighting: 'golden', cards: 6956, cam: [8.8, 9.2, 13.8], tgt: [0, 6.8, 0] },
  { name: 'detail-bark', species: 'oak', lighting: 'golden', cards: 6956, cam: [2.9, 2.5, 4.8], tgt: [0, 2.5, 0] },
  { name: 'gallery-pine-golden', species: 'pine', lighting: 'golden', cards: 4092, cam: [10.5, 7.6, 22.0], tgt: [0, 6.4, 0] },
  { name: 'gallery-pine-mist', species: 'pine', lighting: 'mist', cards: 4092, cam: [10.5, 7.6, 22.0], tgt: [0, 6.4, 0] },
  { name: 'gallery-willow-golden', species: 'willow', lighting: 'golden', cards: 7050, cam: [11.5, 7.2, 22.5], tgt: [0, 5.6, 0] },
  { name: 'gallery-snag-moon', species: 'snag', lighting: 'moon', cards: 0, cam: [12.5, 7.4, 22.0], tgt: [0, 6.6, 0] }
];

async function main() {
  try { await stat(path.join(dist, 'index.html')); }
  catch { console.error('apps/studio/dist is missing — run `npm run build` first.'); process.exit(1); }

  let chromium;
  try { ({ chromium } = await import('playwright')); }
  catch {
    console.error('Playwright is not installed. Run:  npm i -D playwright && npx playwright install chromium');
    process.exit(1);
  }

  await mkdir(outDir, { recursive: true });
  const srv = await serveStatic(dist);
  const port = srv.address().port;
  const browser = await chromium.launch({
    headless: process.env.HEADLESS !== '0',
    args: ['--ignore-gpu-blocklist', '--enable-webgl', '--use-angle=d3d11']
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  page.on('pageerror', e => console.warn('[pageerror]', e.message));

  const states = new Map();
  const want = (s, lighting) => {
    const key = `${s}|${lighting}`;
    if (states.get(key)) return states.get(key);
    states.set(key, new Promise((resolve, reject) => {
      const t0 = Date.now();
      const timer = setInterval(async () => {
        try {
          const ok = await page.evaluate(([sp, lt, cards]) => {
            const S = window.__studio;
            if (!S) return false;
            const i = S.inspect();
            return i.species === sp && i.lighting === lt && i.textureRes === '1024' && i.stats && i.stats.cards === cards;
          }, [s.species, lighting, s.cards]);
          if (ok) { clearInterval(timer); resolve(); }
          else if (Date.now() - t0 > 45000) { clearInterval(timer); reject(new Error(`timeout waiting for ${key}`)); }
        } catch { /* page still booting */ }
      }, 300);
    }));
    return states.get(key);
  };

  try {
    await page.goto(`http://127.0.0.1:${port}/?quality=high&debug`, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.treeReady, null, { timeout: 90000 });
    await want(SHOTS[0], 'golden');
    await page.evaluate(() => { if (!document.body.classList.contains('clean')) document.getElementById('btn-clean').click(); });
    await page.waitForTimeout(500);

    for (const s of SHOTS) {
      await page.evaluate(({ species, lighting, cam, tgt }) => {
        const S = window.__studio;
        if (S.inspect().species !== species) S.selectSpecies(species);
        if (S.inspect().lighting !== lighting) S.selectLightingPreset(lighting);
        S.camera.position.set(...cam);
        S.controls.target.set(...tgt);
        S.controls.update();
      }, s);
      await want(s, s.lighting);
      await page.waitForTimeout(2600);
      const png = await page.screenshot({ type: 'png' });
      const info = await sharp(png).webp({ quality: s.q ?? 86, effort: 6, smartSubsample: true }).toFile(path.join(outDir, `${s.name}.webp`));
      console.log(`${s.name}.webp: ${info.width}x${info.height}, ${(info.size / 1024).toFixed(0)} KB`);
    }

    // 1440x300 three-panel banner: pine golden | willow golden | snag moon
    const PW = 478, PH = 300, GAP = 3;
    const layers = [];
    for (const [i, name] of ['gallery-pine-golden', 'gallery-willow-golden', 'gallery-snag-moon'].entries()) {
      const input = await sharp(path.join(outDir, `${name}.webp`)).resize(PW, PH, { fit: 'cover', position: 'centre' }).toBuffer();
      layers.push({ input, left: i * (PW + GAP), top: 0 });
    }
    const tri = await sharp({ create: { width: PW * 3 + GAP * 2, height: PH, channels: 3, background: '#0b0e0c' } })
      .composite(layers).webp({ quality: 84, effort: 6 }).toFile(path.join(outDir, 'triptych.webp'));
    console.log(`triptych.webp: ${tri.width}x${tri.height}, ${(tri.size / 1024).toFixed(0)} KB`);
  } finally {
    await browser.close();
    srv.close();
  }
}

main().catch(err => { console.error(err); process.exit(1); });
