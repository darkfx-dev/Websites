import { launch, open, advance, outDir, shot, writeJSON } from './lib.mjs';
const tag = process.argv[2] || 'iter1';
const vp = process.argv[3] || 'desktop';
const browser = await launch();
const page = await open(browser, '/?test=1', vp);
const dir = outDir('hero', tag);
const box = await page.locator('.hero').boundingBox();
const R = {};
await advance(page, 400);
await shot(page, `${dir}/${vp}-rest.jpg`, box);
R.rest = await page.evaluate(() => window.__glass.measureShape('hero', 0));
R.palette = await page.evaluate(() => window.__glass.auditStage('hero'));
// Pointer follow: move to a point, capture time series
const target = { x: box.x + box.width * 0.3, y: box.y + box.height * 0.45 };
if (vp.startsWith('desktop')) {
  await page.mouse.move(target.x, target.y);
  let tPrev = 0;
  for (const t of [0, 16, 50, 100, 200, 400]) {
    await advance(page, t - tPrev); tPrev = t;
    const s = await page.evaluate(() => { const st = window.__glass.stage('hero'); const p = st.part; return { x: p.pos.x.x, y: p.pos.y.x, lean: p.lean.x, stretch: p.stretch.x }; });
    R[`follow_${t}`] = s;
    if (t === 100 || t === 400) await shot(page, `${dir}/${vp}-follow-${t}ms.jpg`, box);
  }
  await advance(page, 1200);
  // Press series
  const press = {};
  let prev = 0;
  await page.mouse.down();
  for (const t of [0, 16, 50, 100, 200, 400]) {
    await advance(page, t - prev); prev = t;
    press[t] = await page.evaluate(() => { const p = window.__glass.stage('hero').part; return { press: +p.press.x.toFixed(4) }; });
  }
  R.press = press;
  R.pressed = await page.evaluate(() => window.__glass.measureShape('hero', 0));
  await shot(page, `${dir}/${vp}-pressed.jpg`, box);
  const rel = {}; prev = 0;
  await page.mouse.up();
  for (const t of [0, 16, 50, 80, 100, 150, 200, 300, 400, 700]) {
    await advance(page, t - prev); prev = t;
    rel[t] = await page.evaluate(() => { const p = window.__glass.stage('hero').part; return [+p.press.x.toFixed(4), +p.wob.x.toFixed(4)]; });
    if (t === 80) await shot(page, `${dir}/${vp}-release-80ms.jpg`, box);
  }
  R.release = rel;
}
if (vp === 'phone' || vp === 'tablet') {
  // Touch drag on the prism through CDP, stepping the frozen clock between moves.
  const cdp = await page.context().newCDPSession(page);
  const p0 = await page.evaluate(() => { const p = window.__glass.stage('hero').part; return { x: p.pos.x.x, y: p.pos.y.x }; });
  const sx = box.x + p0.x, sy = box.y + p0.y;
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  await touch('touchStart', sx, sy);
  await advance(page, 16);
  R.touchPress16 = await page.evaluate(() => +window.__glass.stage('hero').part.press.x.toFixed(4));
  const path = [];
  for (let k = 1; k <= 20; k++) {
    await touch('touchMove', sx - k * 6, sy + k * 9);
    await advance(page, 16);
    const q = await page.evaluate(() => { const p = window.__glass.stage('hero').part; return [Math.round(p.pos.x.x), Math.round(p.pos.y.x), p.mode]; });
    path.push(q);
  }
  R.touchPath = path;
  R.touchExpectedEnd = [Math.round(p0.x - 120), Math.round(p0.y + 180)];
  R.scrollY = await page.evaluate(() => scrollY);
  await shot(page, `${dir}/${vp}-dragging.jpg`, box);
  await touch('touchEnd', 0, 0);
  await advance(page, 80);
  await shot(page, `${dir}/${vp}-release-80ms.jpg`, box);
  await advance(page, 600);
}
// Zoom crops of the prism rim over text
const sh = await page.evaluate(() => { const s = window.__glass.stage('hero').scene.shapes[0]; return { x: s.x, y: s.y, w: s.w, h: s.h }; });
await shot(page, `${dir}/${vp}-prism.png`, { x: box.x + sh.x - sh.w / 2 - 30, y: box.y + sh.y - sh.h / 2 - 30, width: sh.w + 60, height: sh.h + 60 });
// Satellite merge moment: advance clock to the visit phase
await page.mouse.move(box.x + 5, box.y + box.height - 5);
await page.evaluate(() => { const g = window.__glass; g.clock.t = Math.ceil(g.clock.t / 8000) * 8000 + 8000 * 0.42 - 2600; g.stage('hero').part.mode = 'idle'; });
for (const t of [0, 1300, 2400, 2800, 3200, 4200, 4600, 4700, 4800, 4900, 5100, 5700]) {
  await advance(page, t === 0 ? 0 : (t - (R._lastSat || 0))); R._lastSat = t;
  const s2 = await page.evaluate(() => { const st = window.__glass.stage('hero'); return { merges: st.scene.merges.map(m => m.map(v => +v.toFixed(1))), shapes: st.scene.shapes.map(s => [Math.round(s.x), Math.round(s.y), Math.round(s.w)]) }; });
  R[`sat_${t}`] = s2;
  const p = s2.shapes[0];
  await shot(page, `${dir}/${vp}-sat-${t}.jpg`, { x: box.x + Math.max(0, p[0] - 330), y: box.y + Math.max(0, p[1] - 330), width: 660, height: 660 });
}
// Reduced motion: no drift, no satellites, presses become short fades.
{
  const rm = await open(browser, '/?test=1&motion=reduce', vp);
  await advance(rm, 400);
  const a = await rm.evaluate(() => { const p = window.__glass.stage('hero').part; return [p.pos.x.x, p.pos.y.x, window.__glass.stage('hero').scene.shapes.length]; });
  await advance(rm, 3000);
  const b2 = await rm.evaluate(() => { const p = window.__glass.stage('hero').part; return [p.pos.x.x, p.pos.y.x]; });
  R.reduced = { drift: Math.hypot(b2[0] - a[0], b2[1] - a[1]), shapes: a[2] };
  await shot(rm, `${dir}/${vp}-reduced.jpg`, await rm.locator('.hero').boundingBox());
}
writeJSON(`${dir}/measure-${vp}.json`, R);
console.log(JSON.stringify({ palette: R.palette, reduced: R.reduced, rest: R.rest, pressed: R.pressed?.bending, press: R.press, release: R.release, follow: [R.follow_0, R.follow_100, R.follow_400] }));
if (page.logs.filter(l => !l.includes('GPU stall')).length) console.log('LOGS', page.logs.join('\n'));
await browser.close();
