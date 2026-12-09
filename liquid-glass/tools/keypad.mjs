import { launch, open, advance, outDir, shot, writeJSON } from './lib.mjs';
const tag = process.argv[2] || 'iter1';
const vp = process.argv[3] || 'desktop';
const browser = await launch();
const page = await open(browser, '/?test=1', vp);
const dir = outDir('keypad', tag);
const R = {};
await page.locator('.keypad-stage').scrollIntoViewIfNeeded();
await advance(page, 300);
const box = await page.locator('.keypad-stage').boundingBox();
const keys = await page.evaluate(() => window.__glass.stage('keypad').part.keys.map((k) => ({ k: k.k, x: k.cx, y: k.cy, r: k.r })));
const K = Object.fromEntries(keys.map((k) => [k.k, k]));
const at = (k) => ({ x: box.x + K[k].x, y: box.y + K[k].y });
const st = () => page.evaluate(() => {
  const p = window.__glass.stage('keypad').part;
  return { keys: p.keys.map((k) => [k.k, +k.lift.x.toFixed(3), +k.glow.x.toFixed(3)]).filter((q) => q[1] !== 0 || q[2] !== 0), number: p.number, merge: window.__glass.stage('keypad').scene.merges[0].map((v) => +v.toFixed(1)) };
});
const lumaKey = async (k) => page.evaluate(({ x, y, r }) => {
  const g = window.__glass; const img = g.read('keypad');
  return +g.lumaAt(img, x + r * 0.6, y - r * 0.35, 2).toFixed(1);
}, K[k]);
await shot(page, `${dir}/${vp}-rest.jpg`, box);
R.rest = await page.evaluate(() => window.__glass.measureShape('keypad', 4));
R.palette = await page.evaluate(() => window.__glass.auditStage('keypad'));
R.restLuma5 = await lumaKey('5');

if (vp.startsWith('desktop')) {
  // Press and hold 5.
  await page.mouse.move(at('5').x, at('5').y);
  await page.mouse.down();
  const press = {};
  let prev = 0;
  for (const t of [0, 16, 50, 100, 200]) {
    await advance(page, t - prev); prev = t;
    press[t] = await st();
  }
  R.press = press;
  R.pressedLuma5 = await lumaKey('5');
  R.pressed = await page.evaluate(() => window.__glass.measureShape('keypad', 4));
  await shot(page, `${dir}/${vp}-pressed-5.png`, { x: at('5').x - 70, y: at('5').y - 70, width: 140, height: 140 });
  // Release: the light lingers.
  await page.mouse.up();
  const rel = {}; prev = 0;
  for (const t of [0, 16, 100, 200, 300, 400, 600]) {
    await advance(page, t - prev); prev = t;
    const s = await st();
    rel[t] = { s, luma: await lumaKey('5') };
    if (t === 100) await shot(page, `${dir}/${vp}-release-100ms.png`, { x: at('5').x - 70, y: at('5').y - 70, width: 140, height: 140 });
  }
  R.release = rel;
  await advance(page, 400);

  // Drag 5 -> 6 -> 9: the light hands off through a liquid bridge, no extra digits.
  await page.mouse.move(at('5').x, at('5').y);
  await page.mouse.down();
  await advance(page, 120);
  const drag = [];
  const n = 8;
  let best = { k: 0 };
  for (let i = 1; i <= n; i++) {
    const x = at('5').x + (at('6').x - at('5').x) * (i / n);
    await page.mouse.move(x, at('5').y);
    for (let f = 0; f < 3; f++) {
      await advance(page, 16);
      const s = await st();
      drag.push({ i, f, ...s });
      if (s.merge[2] > best.k) {
        best = { k: s.merge[2], i, f };
        const mid = { x: (K['5'].x + K['6'].x) / 2, y: K['5'].y };
        R.bridgeSample = await page.evaluate(({ x, y }) => window.__glass.sampledAt('keypad', x, y), mid);
        await shot(page, `${dir}/${vp}-bridge.png`, { x: at('5').x - 60, y: at('5').y - 70, width: at('6').x - at('5').x + 120, height: 140 });
      }
    }
  }
  R.drag = drag;
  R.bridgeBest = best;
  const midRest = { x: (K['5'].x + K['6'].x) / 2, y: K['5'].y };
  await page.mouse.up();
  await advance(page, 800);
  R.gapSampleAtRest = await page.evaluate(({ x, y }) => window.__glass.sampledAt('keypad', x, y), midRest);
  R.afterDrag = await st();
}

// Keyboard entry and the display.
await page.evaluate(() => document.activeElement && document.activeElement.blur());
const typed = '4155550';
const disp = {};
for (const ch of typed) {
  await page.keyboard.down(ch);
  await advance(page, 16);
  await page.keyboard.up(ch);
  await advance(page, 40);
}
const dg = () => page.evaluate(() => window.__glass.stage('keypad').part.digits.map((d) => [d.ch, +d.x.x.toFixed(1), +d.s.x.toFixed(3), +d.o.x.toFixed(3)]));
disp.enter0 = await dg();
const dbox = await page.locator('.display').boundingBox();
const dshot = { x: dbox.x - 40, y: dbox.y - 6, width: dbox.width + 80, height: dbox.height + 12 };
await shot(page, `${dir}/${vp}-display-entering.png`, dshot);
await advance(page, 120);
disp.enter180 = await dg();
await advance(page, 400);
await shot(page, `${dir}/${vp}-display-settled.png`, dshot);
await page.keyboard.down('Backspace');
await advance(page, 60);
disp.delete60 = await dg();
await shot(page, `${dir}/${vp}-display-deleting.png`, dshot);
await page.keyboard.up('Backspace');
await advance(page, 400);
disp.afterDelete = await dg();
R.display = disp;
R.numberAfterTyping = await page.evaluate(() => window.__glass.stage('keypad').part.number);

// Hold 0 for plus.
await page.keyboard.down('Backspace'); await advance(page, 30); await page.keyboard.up('Backspace');
for (let i = 0; i < 8; i++) { await page.keyboard.press('Backspace'); await advance(page, 30); }
await advance(page, 400);
const zero = at('0');
await page.mouse.move(zero.x, zero.y);
await page.mouse.down();
await advance(page, 380);
R.zero380 = await page.evaluate(() => window.__glass.stage('keypad').part.number);
await advance(page, 40);
R.zero420 = await page.evaluate(() => window.__glass.stage('keypad').part.number);
await advance(page, 60);
await shot(page, `${dir}/${vp}-zero-plus.jpg`, box);
await page.mouse.up();
await advance(page, 500);

// Call morph.
const cb = await page.locator('.call').boundingBox();
await page.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2);
await page.mouse.down();
await advance(page, 60);
R.callPressed = await page.evaluate(() => { const c = window.__glass.stage('keypad').part.call; return { press: +c.press.x.toFixed(3) }; });
await shot(page, `${dir}/${vp}-call-press.png`, { x: cb.x - 70, y: cb.y - 30, width: cb.width + 140, height: cb.height + 60 });
await page.mouse.up();
const call = {}; let prev2 = 0;
for (const t of [0, 100, 250, 400, 1500, 1700, 2000]) {
  await advance(page, t - prev2); prev2 = t;
  call[t] = await page.evaluate(() => { const c = window.__glass.stage('keypad').part.call; return { amt: +c.amt.x.toFixed(3), w: +window.__glass.stage('keypad').scene.shapes[12].w.toFixed(1) }; });
  if (t === 400) await shot(page, `${dir}/${vp}-calling.png`, { x: cb.x - 90, y: cb.y - 30, width: cb.width + 180, height: cb.height + 60 });
}
R.call = call;

if (vp === 'phone') {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const before = await page.evaluate(() => window.__glass.stage('keypad').part.number.length);
  await touch('touchStart', at('2').x, at('2').y);
  await advance(page, 16);
  R.touchLift16 = await st();
  for (let i = 1; i <= 6; i++) { await touch('touchMove', at('2').x, at('2').y + (at('5').y - at('2').y) * i / 6); await advance(page, 16); }
  R.touchAfterDrag = await st();
  await touch('touchEnd', 0, 0);
  await advance(page, 500);
  R.touchDigitsAdded = (await page.evaluate(() => window.__glass.stage('keypad').part.number.length)) - before;
}
await shot(page, `${dir}/${vp}-final.jpg`, box);

// Reduced motion: presses still give feedback, springs become 120 ms fades.
{
  const rm = await open(browser, '/?test=1&motion=reduce', vp);
  await rm.locator('.keypad-stage').scrollIntoViewIfNeeded();
  await rm.waitForFunction(() => window.__glass.stage('keypad').visible, null, { timeout: 10000 });
  await advance(rm, 200);
  await rm.keyboard.down('7'); await advance(rm, 60);
  const a = await rm.evaluate(() => { const p = window.__glass.stage('keypad').part; return [p.keys[6].lift.x, p.digits[0]?.s.x]; });
  await advance(rm, 80);
  const b = await rm.evaluate(() => { const p = window.__glass.stage('keypad').part; return [p.keys[6].lift.x, p.digits[0]?.s.x]; });
  await rm.keyboard.up('7');
  R.reduced = { lift60: +a[0].toFixed(3), lift140: +b[0].toFixed(3), digitScale60: +(a[1] ?? 0).toFixed(3), digitScale140: +(b[1] ?? 0).toFixed(3) };
}
writeJSON(`${dir}/measure-${vp}.json`, R);
console.log(JSON.stringify({ rest: R.rest, palette: R.palette, press16: R.press?.[16], press100: R.press?.[100], pressedMag: R.pressed?.shape?.mag, release: R.release && Object.fromEntries(Object.entries(R.release).map(([k, v]) => [k, [v.s.keys, v.luma]])), restLuma: R.restLuma5, bridge: R.bridgeBest, bridgeSample: R.bridgeSample, gapRest: R.gapSampleAtRest, afterDrag: R.afterDrag, display: R.display, typed: R.numberAfterTyping, zero: [R.zero380, R.zero420], callPressed: R.callPressed, call: R.call, reduced: R.reduced, touch: [R.touchLift16, R.touchAfterDrag, R.touchDigitsAdded] }, null, 0));
if (page.logs.filter((l) => !l.includes('GPU stall')).length) console.log('LOGS', page.logs.join('\n'));
await browser.close();
