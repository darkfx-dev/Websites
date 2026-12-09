import { launch, open, advance, outDir, shot, writeJSON } from './lib.mjs';
const tag = process.argv[2] || 'scratch';
const vp = process.argv[3] || 'desktop';
const browser = await launch();
const page = await open(browser, '/glass.html?test=1', vp);
await advance(page, 50);
await page.evaluate(() => window.__glass.flush());
const dir = outDir('glass', tag);
const box = await page.locator('.bench-stage').boundingBox();
await shot(page, `${dir}/bench-${vp}.png`, box);
const m = await page.evaluate(() => window.__bench.measure());
const q = await page.evaluate(() => ({ q: window.__glass.quality, logs: [] }));
writeJSON(`${dir}/measure-${vp}.json`, m);
console.log(JSON.stringify(m), '\nquality', JSON.stringify(q.q.history), '\nlogs', page.logs.join('\n'));
// zoom crop on the glass's left rim
const sh = await page.evaluate(() => { const s = window.__bench.part.shape; return { x: s.x, y: s.y, w: s.w, h: s.h }; });
await shot(page, `${dir}/rim-zoom-${vp}.png`, { x: box.x + sh.x - sh.w / 2 - 20, y: box.y + sh.y - sh.h / 2 - 20, width: 140, height: 140 });
await browser.close();
