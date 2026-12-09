// Volume control captures and measurements.
//   node tools/volume.mjs <iter> desktop|phone
import { launch, open, advance, outDir, shot, writeJSON } from './lib.mjs';
const tag = process.argv[2] || 'iter1';
const vp = process.argv[3] || 'desktop';
const browser = await launch();
const page = await open(browser, '/?test=1', vp);
const dir = outDir('volume', tag);
const R = {};
await page.locator('.volume-stage').scrollIntoViewIfNeeded();
await page.waitForFunction(() => window.__glass.stage('volume')?.visible, null, { timeout: 10000 });
await advance(page, 400);
const box = await page.locator('.volume-stage').boundingBox();
const S = () => page.evaluate(() => {
  const p = window.__glass.stage('volume').part;
  const g = p.geom();
  return { value: p.value, pos: +p.pos.x.toFixed(2), lift: +p.lift.x.toFixed(3), squeeze: +p.squeeze.x.toFixed(2), len: +(g.x1 - g.x0).toFixed(2), thick: +g.thick.toFixed(3), tw: +g.tw.toFixed(2), th: +g.th.toFixed(2), bubble: +p.bubble.x.toFixed(3), arcs: p.arcs.map((a) => +a.x.toFixed(2)), slash: +p.slash.x.toFixed(2), pulse: +p.pulse.x.toFixed(3), aria: p.trackEl.getAttribute('aria-valuenow') };
});
const geo = await page.evaluate(() => { const p = window.__glass.stage('volume').part; return { rail: p.rail, min: p.min, max: p.max, thumbIdx: p.keys.length }; });
R.geo = geo;
const cy = geo.rail.y + geo.rail.h / 2;
const at = (v) => ({ x: box.x + geo.min + (geo.max - geo.min) * v, y: box.y + cy });
await shot(page, `${dir}/${vp}-rest.jpg`, box);
R.restThumb = await page.evaluate((i) => window.__glass.measureShape('volume', i), geo.thumbIdx);
R.palette = await page.evaluate(() => window.__glass.auditStage('volume'));

// Bending: where the fill's top edge is sampled from, along the edge, inside and outside the thumb.
const edgeScan = async () => page.evaluate(() => {
  const st = window.__glass.stage('volume');
  const p = st.part;
  const g = p.geom();
  const y = g.cy - g.thick / 2 + 0.75;
  const out = [];
  for (let dx = -60; dx <= 0; dx += 2) {
    const x = p.pos.x + dx;
    const s = window.__glass.sampledAt('volume', x, y);
    out.push({ dx, dy: s.dy == null ? null : +s.dy.toFixed(2), dxs: s.dx == null ? null : +s.dx.toFixed(2) });
  }
  return { y, tw: g.tw, out };
});
{
  const e = await edgeScan();
  const inside = e.out.filter((q) => Math.abs(q.dx) < e.tw / 2 - 1 && q.dy != null);
  const outside = e.out.filter((q) => Math.abs(q.dx) > e.tw / 2 + 2 && q.dy != null);
  R.bend = {
    insideMaxDy: Math.max(0, ...inside.map((q) => Math.abs(q.dy))),
    outsideMaxDy: Math.max(0, ...outside.map((q) => Math.abs(q.dy))),
    scan: e.out,
  };
  const t = at(0.5);
  await shot(page, `${dir}/${vp}-thumb-zoom.png`, { x: t.x - 60, y: t.y - 40, width: 120, height: 80 });
}

if (vp.startsWith('desktop')) {
  // Press the thumb: lift to ~1.15x, track to ~1.35x thick; release settles with overshoot.
  const t = at(0.5);
  await page.mouse.move(t.x, t.y);
  await page.mouse.down();
  const press = {};
  let prev = 0;
  for (const ms of [16, 100, 250]) { await advance(page, ms - prev); prev = ms; press[ms] = await S(); }
  R.press = press;
  R.pressedThumb = await page.evaluate((i) => window.__glass.measureShape('volume', i), geo.thumbIdx);
  await shot(page, `${dir}/${vp}-pressed.png`, { x: t.x - 70, y: t.y - 90, width: 140, height: 130 });
  // Drag right through 2/3: digits roll, the icon pulses at the crossing.
  const roll = [];
  for (let i = 1; i <= 10; i++) {
    const x = at(0.5 + 0.03 * i).x;
    await page.mouse.move(x, t.y);
    await advance(page, 16);
    roll.push(await page.evaluate(() => { const p = window.__glass.stage('volume').part; return { v: Math.round(p.value * 100), slots: p.slots.map((s) => +s.y.x.toFixed(2)), pulse: +p.pulse.x.toFixed(3), arcs: p.arcs.map((a) => +a.x.toFixed(2)) }; }));
  }
  R.roll = roll;
  await shot(page, `${dir}/${vp}-drag-bubble.png`, { x: at(0.8).x - 80, y: t.y - 100, width: 160, height: 140 });
  R.bendPressed = await edgeScan().then((e) => ({ insideMaxDy: Math.max(0, ...e.out.filter((q) => Math.abs(q.dx) < e.tw / 2 - 1 && q.dy != null).map((q) => Math.abs(q.dy))) }));
  // Past the maximum: rubber band and squeeze.
  const over = [];
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(at(0.8).x + i * 20, t.y);
    await advance(page, 16);
    over.push(await S());
  }
  R.over = over.map((s) => ({ pos: s.pos, past: +(s.pos - geo.max).toFixed(2), squeeze: s.squeeze, len: s.len, value: s.value }));
  await shot(page, `${dir}/${vp}-overdrag.png`, { x: box.x + geo.rail.x - 20, y: t.y - 60, width: geo.rail.w + 140, height: 100 });
  await page.mouse.up();
  const rel = [];
  for (let ms = 16; ms <= 600; ms += 16) { await advance(page, 16); rel.push(await S()); }
  R.release = rel.map((s, i) => ({ t: (i + 1) * 16, lift: s.lift, len: s.len, pos: s.pos, bubble: s.bubble }));
  R.releaseLiftMin = Math.min(...rel.map((s) => s.lift));
  R.releaseLenMax = Math.max(...rel.map((s) => s.len));
  R.restLen = geo.rail.w;

  // Icon states at 0, 20, 50, 90 %.
  R.icon = {};
  for (const v of [0, 0.2, 0.5, 0.9]) {
    await page.evaluate((v) => window.__glass.stage('volume').part.setValue(v), v);
    await advance(page, 600);
    const s = await S();
    R.icon[v] = { arcs: s.arcs, slash: s.slash, aria: s.aria, visibleArcs: s.arcs.filter((a) => a > 0.5).length, slashOn: s.slash > 0.5 };
    const sp = await page.locator('.spk').boundingBox();
    await shot(page, `${dir}/${vp}-icon-${Math.round(v * 100)}.png`, { x: sp.x - 8, y: sp.y - 8, width: sp.width + 16, height: sp.height + 16 });
  }
  // Pulse on crossing 1/3 from below.
  await page.evaluate(() => window.__glass.stage('volume').part.setValue(0.3));
  await advance(page, 600);
  await page.evaluate(() => window.__glass.stage('volume').part.setValue(0.36));
  const pulse = [];
  for (let ms = 8; ms <= 200; ms += 8) { await advance(page, 8); pulse.push(+(await page.evaluate(() => window.__glass.stage('volume').part.pulse.x)).toFixed(3)); }
  R.pulse = pulse;

  // Tap the track at 25 %: thumb glides there on the snappy spring.
  await advance(page, 400);
  const tp = at(0.25);
  await page.mouse.click(tp.x, tp.y);
  const glide = [];
  for (let ms = 16; ms <= 500; ms += 16) { await advance(page, 16); glide.push((await S()).pos); }
  R.tap = { target: +(geo.min + (geo.max - geo.min) * 0.25).toFixed(2), value: (await S()).value, glide };

  // Keys: one press steps 6.25 %; holding repeats, accelerating.
  await page.evaluate(() => window.__glass.stage('volume').part.setValue(0.25, { snap: true }));
  await advance(page, 300);
  const plus = await page.locator('.vkey[data-dir="1"]').boundingBox();
  await page.mouse.move(plus.x + plus.width / 2, plus.y + plus.height / 2);
  await page.mouse.down();
  await advance(page, 60);
  R.keyPress60 = await S();
  R.keyShape = await page.evaluate(() => { const k = window.__glass.stage('volume').part.keys[1]; return { press: +k.press.x.toFixed(3), w: +k.shape.w.toFixed(2), h: +k.shape.h.toFixed(2), rim: +k.shape.rim.toFixed(2), depth: +k.shape.depth.toFixed(2) }; });
  await shot(page, `${dir}/${vp}-key-press.png`, { x: plus.x - 20, y: plus.y - 20, width: plus.width + 40, height: plus.height + 40 });
  const steps = [];
  let last = await page.evaluate(() => window.__glass.stage('volume').part.value);
  for (let ms = 70; ms <= 1700; ms += 10) {
    await advance(page, 10);
    const v = await page.evaluate(() => window.__glass.stage('volume').part.value);
    if (v !== last) { steps.push(ms); last = v; }
  }
  await page.mouse.up();
  R.holdSteps = steps;
  R.holdGaps = steps.slice(1).map((s, i) => s - steps[i]);
  R.afterHold = last;

  // Keyboard.
  await page.evaluate(() => window.__glass.stage('volume').part.setValue(0.5, { snap: true }));
  await page.locator('.vtrack').focus();
  const kb = [];
  for (const k of ['ArrowRight', 'PageUp', 'ArrowLeft', 'PageDown', 'Home', 'End']) {
    await page.keyboard.press(k);
    await advance(page, 300);
    kb.push([k, await page.evaluate(() => window.__glass.stage('volume').part.trackEl.getAttribute('aria-valuenow'))]);
  }
  R.keyboard = kb;
  await shot(page, `${dir}/${vp}-focus.jpg`, box);
}

if (vp === 'phone') {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const t = at(0.5);
  await touch('touchStart', t.x, t.y);
  await advance(page, 16);
  R.touchLift16 = (await S()).lift;
  const err = [];
  for (let k = 1; k <= 10; k++) {
    await touch('touchMove', t.x - k * 9, t.y);
    await advance(page, 16);
    err.push(+((await S()).pos - (geo.min + (geo.max - geo.min) * 0.5 - k * 9)).toFixed(2));
  }
  R.touchFollowErr = err;
  R.touchScrollY0 = await page.evaluate(() => window.scrollY);
  await touch('touchEnd', 0, 0);
  await advance(page, 600);
}
await shot(page, `${dir}/${vp}-final.jpg`, box);

// Reduced motion.
{
  const rm = await open(browser, '/?test=1&motion=reduce', vp);
  await rm.locator('.volume-stage').scrollIntoViewIfNeeded();
  await rm.waitForFunction(() => window.__glass.stage('volume')?.visible, null, { timeout: 10000 });
  await advance(rm, 300);
  await rm.evaluate(() => window.__glass.stage('volume').part.setValue(0.9));
  const s = [];
  for (const ms of [60, 120, 200]) { await advance(rm, ms === 60 ? 60 : ms === 120 ? 60 : 80); s.push(await rm.evaluate(() => { const p = window.__glass.stage('volume').part; return [+p.pos.x.toFixed(1), +p.pulse.x.toFixed(3)]; })); }
  R.reduced = s;
  R.reducedTarget = +(geo.min + (geo.max - geo.min) * 0.9).toFixed(1);
}
writeJSON(`${dir}/measure-${vp}.json`, R);
const { release, roll, bend, tap, ...brief } = R;
console.log(JSON.stringify({ ...brief, bend: { insideMaxDy: bend.insideMaxDy, outsideMaxDy: bend.outsideMaxDy }, tapValue: tap?.value, tapEnd: tap?.glide?.slice(-1)[0], tapTarget: tap?.target }));
if (page.logs.filter((l) => !l.includes('GPU stall')).length) console.log('LOGS', page.logs.join('\n'));
await browser.close();
