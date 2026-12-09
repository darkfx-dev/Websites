// Section selector captures and measurements.
//   node tools/selector.mjs <iter> desktop|phone
// Overlap: the lens is placed so it covers 0/25/50/75/100 % of an icon's ink (true overlap from
// the mask texture and the lens's rounded-box distance), then the frame is split per pixel into
// blue ink and grey ink by least squares against a render of the same frame with no icons.
import { launch, open, advance, outDir, shot, writeJSON } from './lib.mjs';
const tag = process.argv[2] || 'iter1';
const vp = process.argv[3] || 'desktop';
const browser = await launch();
const page = await open(browser, '/?test=1', vp);
const dir = outDir('selector', tag);
const R = {};
await page.locator('.selector-stage').scrollIntoViewIfNeeded();
await page.waitForFunction(() => window.__glass.stage('selector')?.visible, null, { timeout: 10000 });
await advance(page, 400);
const box = await page.locator('.selector-stage').boundingBox();
const geo = await page.evaluate(() => {
  const p = window.__glass.stage('selector').part;
  return { bar: p.bar, centers: p.centers, lensW: p.lensW, lensH: p.lensH, secW: p.secW };
});
R.geo = geo;
await shot(page, `${dir}/${vp}-rest.jpg`, box);
R.restBar = await page.evaluate(() => window.__glass.measureShape('selector', 0));
R.restLens = await page.evaluate(() => window.__glass.measureShape('selector', 1));
R.palette = await page.evaluate(() => window.__glass.auditStage('selector'));

// Page-side helper: ink split and true overlap for one icon at the current lens position.
await page.evaluate(() => {
  window.__sel = {
    measure(icon) {
      const g = window.__glass;
      const st = g.stage('selector');
      const p = st.part;
      const sc = st.scene;
      st.flush();
      const ico = p.tabs[icon].querySelector('.sel-ico');
      const root = p.el.getBoundingClientRect();
      const r = ico.getBoundingClientRect();
      const rx = r.left - root.left - 4, ry = r.top - root.top - 4, rw = r.width + 8, rh = r.height + 8;
      const lens = { ...sc.shapes[1] };
      const sd = (x, y) => {
        const hw = lens.w / 2, hh = lens.h / 2, rr = Math.min(lens.r, hw, hh);
        const qx = Math.abs(x - lens.x) - hw + rr, qy = Math.abs(y - lens.y) - hh + rr;
        return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rr;
      };
      // True overlap from the mask (alpha) at unrefracted positions.
      const mctx = p.maskCanvas.getContext('2d');
      const dpr = sc.dpr;
      const md = mctx.getImageData(Math.round(rx * dpr), Math.round(ry * dpr), Math.round(rw * dpr), Math.round(rh * dpr));
      let tot = 0, inside = 0;
      for (let j = 0; j < md.height; j++) for (let i = 0; i < md.width; i++) {
        const a = md.data[(j * md.width + i) * 4 + 3] / 255;
        if (a < 0.02) continue;
        const x = rx + (i + 0.5) / dpr, y = ry + (j + 0.5) / dpr;
        tot += a;
        const c = Math.min(1, Math.max(0, 0.5 - sd(x, y) * dpr));
        inside += a * c;
      }
      // Rendered ink: frame with icons minus the same frame with no icons.
      const rect = { x: rx, y: ry, w: rw, h: rh };
      const on = sc.read({ glass: true, rect });
      const blank = document.createElement('canvas');
      blank.width = 1; blank.height = 1;
      sc.setTexture(1, blank);
      const bg = sc.read({ glass: true, rect });
      sc.setTexture(1, p.maskCanvas);
      sc.invalidate();
      const B = [10 / 255, 132 / 255, 255 / 255], W = [245 / 255, 245 / 255, 247 / 255];
      let xs = 0, ys = 0, bluePx = 0, inkPx = 0;
      for (let j = 0; j < on.h; j++) {
        for (let i = 0; i < on.w; i++) {
          const k = (j * on.w + i) * 4;
          const b = [bg.data[k] / 255, bg.data[k + 1] / 255, bg.data[k + 2] / 255];
          const d = [on.data[k] / 255 - b[0], on.data[k + 1] / 255 - b[1], on.data[k + 2] / 255 - b[2]];
          const u = B.map((v, c) => v - b[c]);
          const w = W.map((v, c) => 0.6 * (v - b[c]));
          // Least squares d = x u + y w.
          const uu = u[0] * u[0] + u[1] * u[1] + u[2] * u[2];
          const ww = w[0] * w[0] + w[1] * w[1] + w[2] * w[2];
          const uw = u[0] * w[0] + u[1] * w[1] + u[2] * w[2];
          const du = d[0] * u[0] + d[1] * u[1] + d[2] * u[2];
          const dw = d[0] * w[0] + d[1] * w[1] + d[2] * w[2];
          const det = uu * ww - uw * uw;
          if (Math.abs(det) < 1e-6) continue;
          let x = (du * ww - dw * uw) / det;
          let y = (dw * uu - du * uw) / det;
          x = Math.max(0, x); y = Math.max(0, y);
          if (x + y < 0.08) continue;
          xs += x; ys += y;
          inkPx++;
          if (x > y) bluePx++;
        }
      }
      return {
        trueOverlap: tot ? inside / tot : 0,
        blueShareInk: xs + ys ? xs / (xs + ys) : 0,
        xs, ys,
        blueSharePx: inkPx ? bluePx / inkPx : 0,
        lensRight: lens.x + lens.w / 2,
        icon: { x: rx + 4, w: r.width },
      };
    },
  };
});

// Place the lens (stopped, no stretch) at x and render.
const place = async (x) => {
  await page.evaluate((x) => {
    const p = window.__glass.stage('selector').part;
    p.pos.set(x); p.pos.v = 0; p.speed.set(0);
  }, x);
  await advance(page, 16);
};
// Find lens x so the true overlap of icon `ic` equals `target`, approaching from the left.
const solve = async (ic, target) => {
  let lo = geo.centers[ic] - geo.lensW - 30, hi = geo.centers[ic];
  for (let n = 0; n < (process.env.OVERLAP_ONLY ? 12 : 18); n++) {
    const mid = (lo + hi) / 2;
    await place(mid);
    const m = await page.evaluate((ic) => window.__sel.measure(ic), ic);
    if (m.trueOverlap < target) lo = mid; else hi = mid;
  }
  await place(hi);
  return page.evaluate((ic) => window.__sel.measure(ic), ic);
};
const IC = 1; // Explore
R.overlap = {};
const raw = {};
for (const t of [0, 0.25, 0.5, 0.75, 1]) {
  const m = t === 0 ? (await place(geo.centers[0]), await page.evaluate((ic) => window.__sel.measure(ic), IC)) : await solve(IC, t === 1 ? 0.999 : t);
  raw[t] = m;
  R.overlap[t] = { ...m, errInk: +((m.blueShareInk - m.trueOverlap) * 100).toFixed(1), errPx: +((m.blueSharePx - m.trueOverlap) * 100).toFixed(1) };
  const ix = box.x + geo.centers[IC];
  await shot(page, `${dir}/${vp}-overlap-${Math.round(t * 100)}.png`, { x: ix - 70, y: box.y + geo.bar.y - 8, width: 140, height: geo.bar.h + 16 });
}

// Normalised share: the lens dims what it shows (tint, fill), so a fully blue icon has less blue
// ink than a fully white icon has white ink. Each colour is divided by its own full amount
// (blue at 100 % cover, white at 0 %) before the share is taken.
{
  const X1 = raw[1].xs, Y0 = raw[0].ys;
  for (const t of [0.25, 0.5, 0.75]) {
    const m = raw[t];
    const share = (m.xs / X1) / (m.xs / X1 + m.ys / Y0);
    R.overlap[t].blueShareNorm = +share.toFixed(4);
    R.overlap[t].errNorm = +((share - m.trueOverlap) * 100).toFixed(1);
  }
  R.inkDim = +(X1 / Y0).toFixed(3);
}
if (process.env.OVERLAP_ONLY) {
  writeJSON(`${dir}/measure-${vp}-overlap.json`, { overlap: R.overlap, inkDim: R.inkDim, palette: R.palette });
  console.log(JSON.stringify(Object.fromEntries(Object.entries(R.overlap).map(([k, v]) => [k, [v.errInk, v.errPx, v.errNorm]]))));
  await browser.close();
  process.exit(0);
}

// Anticipation: the rim approaches the icon's left ink edge.
{
  const m0 = await page.evaluate((ic) => window.__sel.measure(ic), IC);
  const iconLeft = m0.icon.x;
  // Ink starts a little inside the 24 px box; find first contact by overlap > 0.
  const contact = await solve(IC, 0.002);
  const xContact = contact.lensRight - geo.lensW / 2;
  R.anticip = [];
  for (const d of [20, 14, 12, 9, 6, 3, 1, 0, -1, -3]) {
    await place(xContact - d);
    const m = await page.evaluate((ic) => window.__sel.measure(ic), IC);
    R.anticip.push({ gap: d, blue: +(m.blueShareInk * 100).toFixed(1), overlap: +(m.trueOverlap * 100).toFixed(1) });
    if (d === 6) await shot(page, `${dir}/${vp}-anticipation-6px.png`, { x: box.x + geo.centers[IC] - 70, y: box.y + geo.bar.y - 8, width: 140, height: geo.bar.h + 16 });
  }
  R.iconLeft = iconLeft;
}

// Tap travel: Home -> Contact. Stretch at peak speed, re-compress and overshoot on arrival.
await place(geo.centers[0]);
await page.evaluate(() => window.__glass.stage('selector').part.select(0, { announce: false }));
await advance(page, 300);
{
  const bx = box.x + geo.centers[3], by = box.y + geo.bar.y + geo.bar.h / 2;
  await page.mouse.click(bx, by);
  const tr = [];
  let peak = { k: 0 };
  for (let t = 16; t <= 700; t += 16) {
    await advance(page, 16);
    const s = await page.evaluate(() => {
      const p = window.__glass.stage('selector').part;
      const l = window.__glass.stage('selector').scene.shapes[1];
      return { x: +p.pos.x.toFixed(2), v: +p.pos.v.toFixed(1), w: +l.w.toFixed(2), h: +l.h.toFixed(2), pr: +p.progress().toFixed(3) };
    });
    s.t = t;
    s.wPct = +((s.w / geo.lensW - 1) * 100).toFixed(2);
    s.hPct = +((s.h / geo.lensH - 1) * 100).toFixed(2);
    tr.push(s);
    if (s.wPct > peak.k) { peak = { k: s.wPct, t, h: s.hPct }; if (t > 60 && t < 300) await shot(page, `${dir}/${vp}-travel-peak.png`, { x: box.x + geo.bar.x - 10, y: box.y + geo.bar.y - 10, width: geo.bar.w + 20, height: geo.bar.h + 20 }); }
  }
  R.travel = tr;
  R.travelPeak = peak;
  R.travelOvershootPx = +Math.max(0, ...tr.map((s) => s.x - geo.centers[3])).toFixed(2);
  R.indexAfterTap = await page.evaluate(() => window.__glass.stage('selector').part.index);
}

// Drag: grab the lens at Contact and pull it toward Explore, then past the left end.
if (vp.startsWith('desktop')) {
  const by = box.y + geo.bar.y + geo.bar.h / 2;
  const x0 = box.x + geo.centers[3];
  await page.mouse.move(x0, by);
  await page.mouse.down();
  await advance(page, 120);
  R.dragLift120 = await page.evaluate(() => +window.__glass.stage('selector').part.lift.x.toFixed(3));
  R.dragLensScale = await page.evaluate(() => { const p = window.__glass.stage('selector').part; const l = window.__glass.stage('selector').scene.shapes[1]; return +(l.h / p.lensH).toFixed(3); });
  const follow = [];
  const target = box.x + (geo.centers[1] + geo.centers[2]) / 2;
  for (let i = 1; i <= 10; i++) {
    const x = x0 + (target - x0) * (i / 10);
    await page.mouse.move(x, by);
    await advance(page, 16);
    const s = await page.evaluate(() => { const p = window.__glass.stage('selector').part; return [p.pos.x, p.progress()]; });
    follow.push({ finger: +(x - box.x).toFixed(1), lens: +s[0].toFixed(1), err: +(s[0] - (x - box.x)).toFixed(2), progress: +s[1].toFixed(3) });
  }
  R.dragFollow = follow;
  R.panelsMid = await page.evaluate(() => [...document.querySelectorAll('.selector .panel')].map((p) => +(+p.style.opacity).toFixed(3)));
  await shot(page, `${dir}/${vp}-drag-mid.jpg`, box);
  R.dragDisp = await page.evaluate(() => +window.__glass.stage('selector').scene.shapes[1].disp.toFixed(3));
  // Past the left end: rubber band.
  for (let i = 1; i <= 8; i++) {
    const x = target - ((target - box.x - geo.centers[0] + 120) * i) / 8;
    await page.mouse.move(x, by);
    await advance(page, 16);
  }
  R.rubber = await page.evaluate(() => { const p = window.__glass.stage('selector').part; return { lens: +p.pos.x.toFixed(1), min: p.centers[0], finger: null }; });
  R.rubber.finger = +(target - box.x - (target - box.x - geo.centers[0] + 120)).toFixed(1);
  await page.mouse.up();
  const back = [];
  for (let t = 16; t <= 500; t += 16) { await advance(page, 16); back.push(+(await page.evaluate(() => window.__glass.stage('selector').part.pos.x)).toFixed(1)); }
  R.rubberBack = back;
  R.indexAfterRubber = await page.evaluate(() => window.__glass.stage('selector').part.index);

  // Flick: grab at Home, short fast throw to the right; the projection decides the landing.
  const xs = box.x + geo.centers[0];
  await page.mouse.move(xs, by);
  await page.mouse.down();
  await advance(page, 60);
  // 56 px in 64 ms ends nearer Home; only the projected throw reaches Explore.
  for (let i = 1; i <= 4; i++) { await page.mouse.move(xs + i * 14, by); await advance(page, 16); }
  await page.mouse.up();
  R.flickFingerEnd = 56;
  await advance(page, 700);
  R.indexAfterFlick = await page.evaluate(() => window.__glass.stage('selector').part.index);

  // Keyboard.
  await page.evaluate(() => window.__glass.stage('selector').part.tabs[window.__glass.stage('selector').part.index].focus());
  const kb = [];
  for (const k of ['ArrowRight', 'ArrowRight', 'Home', 'End', 'ArrowLeft']) {
    await page.keyboard.press(k);
    await advance(page, 500);
    kb.push([k, await page.evaluate(() => [window.__glass.stage('selector').part.index, document.activeElement.id, document.activeElement.getAttribute('aria-selected')])]);
  }
  R.keyboard = kb;
  await shot(page, `${dir}/${vp}-focus.png`, { x: box.x + geo.bar.x - 10, y: box.y + geo.bar.y - 10, width: geo.bar.w + 20, height: geo.bar.h + 20 });
}

if (vp === 'phone') {
  R.barBottomGap = +(box.y + box.height - (box.y + geo.bar.y + geo.bar.h)).toFixed(1);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const by = box.y + geo.bar.y + geo.bar.h / 2;
  const cur = await page.evaluate(() => window.__glass.stage('selector').part.pos.x);
  const sx = box.x + cur;
  await touch('touchStart', sx, by);
  await advance(page, 60);
  const path = [];
  for (let k = 1; k <= 10; k++) {
    await touch('touchMove', sx - k * 12, by);
    await advance(page, 16);
    path.push(+((await page.evaluate(() => window.__glass.stage('selector').part.pos.x)) - (cur - k * 12)).toFixed(2));
  }
  R.touchFollowErr = path;
  R.touchScrollY = await page.evaluate(() => window.scrollY);
  await touch('touchEnd', 0, 0);
  await advance(page, 700);
  R.touchIndex = await page.evaluate(() => window.__glass.stage('selector').part.index);
}
await shot(page, `${dir}/${vp}-final.jpg`, box);

// Reduced motion: the lens fades/jumps, no stretch.
{
  const rm = await open(browser, '/?test=1&motion=reduce', vp);
  await rm.locator('.selector-stage').scrollIntoViewIfNeeded();
  await rm.waitForFunction(() => window.__glass.stage('selector')?.visible, null, { timeout: 10000 });
  await advance(rm, 300);
  await rm.evaluate(() => window.__glass.stage('selector').part.select(3, { announce: false }));
  const s = [];
  for (const t of [60, 120, 200]) {
    await advance(rm, t - (s.length ? [60, 120, 200][s.length - 1] : 0));
    s.push(await rm.evaluate(() => { const p = window.__glass.stage('selector').part; const l = window.__glass.stage('selector').scene.shapes[1]; return [+p.pos.x.toFixed(1), +(l.w / p.lensW).toFixed(3)]; }));
  }
  R.reduced = s;
  R.reducedTarget = geo.centers[3];
}
writeJSON(`${dir}/measure-${vp}.json`, R);
const { travel, dragFollow, rubberBack, ...brief } = R;
console.log(JSON.stringify(brief));
console.log('dragFollow', JSON.stringify(dragFollow));
if (page.logs.filter((l) => !l.includes('GPU stall')).length) console.log('LOGS', page.logs.join('\n'));
await browser.close();
