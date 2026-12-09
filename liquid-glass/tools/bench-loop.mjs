// Glass-system loop capture: several scenarios on the bench, zoomed crops + measurements.
import { launch, open, advance, outDir, shot, writeJSON } from './lib.mjs';
const tag = process.argv[2] || 'scratch';
const vp = process.argv[3] || 'desktop';
const overrides = JSON.parse(process.argv[4] || '{}');
const browser = await launch();
const page = await open(browser, '/glass.html?test=1', vp);
const dir = outDir('glass', tag);
const box = await page.locator('.bench-stage').boundingBox();
for (const [k, v] of Object.entries(overrides)) await page.evaluate(([k, v]) => window.__bench.set(k, v), [k, v]);
const results = {};
async function place(x, y) {
  await page.evaluate(([x, y]) => { window.__bench.part.pos.set(x, y); window.__glass.flush(); }, [x, y]);
}
async function crop(name, cx, cy, size = 120) {
  await shot(page, `${dir}/${name}.png`, { x: box.x + cx - size / 2, y: box.y + cy - size / 2, width: size, height: size });
}
// Scenario A: over the big text
await place(box.width * 0.42, box.height * 0.36);
await advance(page, 20);
results.text = await page.evaluate(() => window.__bench.measure());
await shot(page, `${dir}/A-text.png`, box);
let s = await page.evaluate(() => ({ ...window.__bench.part.shape }));
await crop('A-rim-left', s.x - s.w / 2 + 10, s.y + 20, 90);
await crop('A-corner', s.x - s.w / 2 + 30, s.y - s.h / 2 + 30, 90);
// Scenario B: half over the bars (fringe)
const bars = await page.locator('.bars').boundingBox();
await place(bars.x - box.x + 40, bars.y - box.y + 90);
await advance(page, 20);
results.bars = await page.evaluate(() => window.__bench.measure());
s = await page.evaluate(() => ({ ...window.__bench.part.shape }));
await crop('B-bars-left', s.x - s.w / 2 + 70, s.y, 140);
await crop('B-bars-right', s.x + s.w / 2 - 20, s.y - 40, 90);
await shot(page, `${dir}/B-bars.png`, { x: box.x + s.x - s.w / 2 - 30, y: box.y + s.y - s.h / 2 - 30, width: s.w + 60, height: s.h + 60 });
// Scenario C: isolated edge (probe block) under the left rim, then under the middle.
const probe = await page.locator('.probe').boundingBox();
s = await page.evaluate(() => ({ ...window.__bench.part.shape }));
const px = probe.x - box.x, py = probe.y - box.y;
const rimW = Math.min(s.rim, s.r);
results.edgeRim = { p90: 0 };
for (const f of [0.9, 1.1, 1.3, 1.5, 1.8, 2.2]) {
  await place(px + s.w / 2 - rimW * f, py + probe.height / 2);
  const s2 = await page.evaluate(() => ({ ...window.__bench.part.shape }));
  const r = await page.evaluate(([a, b, c, d]) => window.__bench.edgeFringe(a, b, c, d), [s2.x - s2.w / 2 + 1.5, s2.x - s2.w / 2 + rimW, s2.y - 40, s2.y + 40]);
  r.depthFactor = f;
  if (r.rows > 40 && !(r.p90 <= results.edgeRim.p90)) { results.edgeRim = r; await crop('C-edge-rim', s2.x - s2.w / 2 + rimW / 2, s2.y, 60); }
}
await place(px + 4, py + probe.height / 2);
s = await page.evaluate(() => ({ ...window.__bench.part.shape }));
results.edgeMiddle = await page.evaluate(([a, b, c, d]) => window.__bench.edgeFringe(a, b, c, d), [s.x - 30, s.x + 30, s.y - 40, s.y + 40]);
writeJSON(`${dir}/measure-${vp}.json`, results);
console.log(JSON.stringify(results));
if (page.logs.filter(l => !l.includes('GPU stall')).length) console.log('LOGS', page.logs.join('\n'));
await browser.close();
