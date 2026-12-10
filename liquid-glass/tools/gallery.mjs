// Gallery captures: per tile, rest and mid-interaction shots, next-frame response (pixels that
// change one frame after input), palette audit and console errors.
//   node tools/gallery.mjs <iter> [desktop|phone]
import { launch, advance, outDir, shot, writeJSON, BASE, VIEWPORTS } from './lib.mjs';

const iter = process.argv[2] || 'iter1';
const vp = process.argv[3] || 'desktop1x';
const dir = outDir('gallery', iter);
const browser = await launch();
const ctx = await browser.newContext(VIEWPORTS[vp]);
const page = await ctx.newPage();
const logs = [];
page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
page.on('console', (m) => m.type() === 'error' && logs.push(m.text()));
await page.goto(BASE + '/gallery.html?test=1');
await page.waitForFunction(() => window.__glass && window.__glass.stages.length > 10, null, { timeout: 240000 });

// Interaction per tile, in stage coordinates (fractions of the stage box).
const ACT = {
  switch: { kind: 'drag', from: [0.43, 0.5], to: [0.58, 0.5], hold: true },
  dots: { kind: 'click', at: [0.5 + 2.5 * 40 / 560, 0.47] },
  passcode: { kind: 'keys', keys: '1111' },
  loupe: { kind: 'drag', from: [0.3, 0.45], to: [0.62, 0.55], hold: true },
  dock: { kind: 'hover', at: [0.5, 0.62] },
  slide: { kind: 'drag', from: [0.27, 0.47], to: [0.55, 0.47], hold: true },
  badge: { kind: 'drag', from: 'badge', by: [70, -30], hold: true },
  scrub: { kind: 'drag', from: [0.3, 0.47], to: [0.6, 0.47], hold: true },
  reorder: { kind: 'drag', from: [0.5, 0.41], to: [0.5, 0.68], hold: true },
  level: { kind: 'hover', at: [0.92, 0.5] },
  fold: { kind: 'drag', from: [0.5, 0.55], to: [0.5, 0.15], hold: true },
};

const R = {};
for (const [id, act] of Object.entries(ACT).filter(([k]) => !process.env.ONLY || process.env.ONLY.split(',').includes(k))) {
  const sid = `g-${id}`;
  const loc = page.locator(`[data-stage="${sid}"]`);
  await loc.scrollIntoViewIfNeeded();
  await page.waitForFunction((sid) => window.__glass.stage(sid)?.visible, sid, { timeout: 20000 });
  await advance(page, 400);
  const box = await loc.boundingBox();
  await shot(page, `${dir}/${vp}-${id}-rest.jpg`, box);
  const before = await page.evaluate((sid) => { const s = window.__glass.stage(sid); s.flush(); const r = s.scene.read({ glass: true }); return Array.from(r.data.filter((_, i) => i % 16 === 0)); }, sid);
  const P = (f) => ({ x: box.x + f[0] * box.width, y: box.y + f[1] * box.height });
  let a = null;
  if (act.kind === 'drag' || act.kind === 'hover' || act.kind === 'click') {
    a = act.from === 'badge'
      ? await page.evaluate((sid) => { const b = window.__glass.stage(sid).el.querySelector('.badge-hit').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }, sid)
      : P(act.from || act.at);
    await page.mouse.move(a.x, a.y);
    if (act.kind !== 'hover') await page.mouse.down();
    if (act.kind === 'click') await page.mouse.up();
  } else if (act.kind === 'keys') {
    await page.locator(`[data-stage="${sid}"] .pc-key`).first().focus();
    await page.keyboard.press(act.keys[0]);
  }
  await advance(page, 16);
  const after = await page.evaluate((sid) => { const s = window.__glass.stage(sid); s.flush(); const r = s.scene.read({ glass: true }); return Array.from(r.data.filter((_, i) => i % 16 === 0)); }, sid);
  let changed = 0;
  for (let i = 0; i < before.length; i += 1) if (Math.abs(before[i] - after[i]) > 6) changed++;
  // Carry the interaction through.
  if (act.kind === 'drag') {
    const b = act.by ? { x: a.x + act.by[0], y: a.y + act.by[1] } : P(act.to);
    for (let k = 1; k <= 8; k++) { await page.mouse.move(a.x + ((b.x - a.x) * k) / 8, a.y + ((b.y - a.y) * k) / 8); await advance(page, 16); }
    if (id === 'badge') { for (let k = 1; k <= 6; k++) { await page.mouse.move(b.x + k * 14, b.y - k * 6); await advance(page, 16); } }
  }
  if (act.kind === 'keys') for (const k of act.keys.slice(1)) { await page.keyboard.press(k); await advance(page, 40); }
  if (act.kind === 'hover' && id === 'dock') for (let k = 1; k <= 6; k++) { await page.mouse.move(a.x + k * 12, a.y); await advance(page, 16); }
  await advance(page, act.kind === 'keys' ? 120 : 140);
  await shot(page, `${dir}/${vp}-${id}-mid.jpg`, box);
  const palette = await page.evaluate((sid) => window.__glass.auditStage(sid), sid);
  if (act.kind === 'drag') await page.mouse.up();
  if (act.kind === 'hover') await page.mouse.move(box.x + box.width / 2, box.y - 40);
  await advance(page, 900);
  await shot(page, `${dir}/${vp}-${id}-after.jpg`, box);
  R[id] = { nextFrameChangedSamples: changed, palette: { bad: palette.bad, total: palette.total } };
}
R.logs = logs;
writeJSON(`${dir}/measure-${vp}.json`, R);
console.log(JSON.stringify(R));
await browser.close();
