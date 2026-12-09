// Checkout flow captures and measurements.
//   node tools/checkout.mjs <iter> desktop|phone
import { launch, open, advance, outDir, shot, writeJSON } from './lib.mjs';
const tag = process.argv[2] || 'iter1';
const vp = process.argv[3] || 'desktop';
const browser = await launch();
const page = await open(browser, '/?test=1', vp);
const dir = outDir('checkout', tag);
const R = {};
await page.locator('.checkout-stage').scrollIntoViewIfNeeded();
await page.waitForFunction(() => window.__glass.stage('checkout')?.visible, null, { timeout: 10000 });
await advance(page, 400);
const box = await page.locator('.checkout-stage').boundingBox();
// Record every screen-reader announcement.
await page.evaluate(() => {
  window.__said = [];
  new MutationObserver(() => {
    for (const el of document.querySelectorAll('[role="status"]')) if (el.textContent && window.__said[window.__said.length - 1] !== el.textContent) window.__said.push(el.textContent);
  }).observe(document.body, { subtree: true, childList: true, characterData: true });
});
const S = () => page.evaluate(() => {
  const p = window.__glass.stage('checkout').part;
  const g = p.geom();
  const sh = window.__glass.stage('checkout').scene.shapes[0];
  return {
    state: p.state, x: +g.x.toFixed(2), y: +g.y.toFixed(2), w: +g.w.toFixed(2), h: +g.h.toFixed(2), r: +g.r.toFixed(2), top: +(g.y - g.h / 2).toFixed(2),
    dim: +p.dim.x.toFixed(3), slide: +p.slide.x.toFixed(3), spin: +p.spinO.x.toFixed(3), arc: +p.arcAmt.x.toFixed(3), check: +p.checkDraw.x.toFixed(3),
    disp: +sh.disp.toFixed(3), glow: +sh.glow.toFixed(3), rim: +sh.rim.toFixed(2), hl: +sh.hl.toFixed(3), tint: sh.tint.map((v) => +v.toFixed(3)),
    shake: +p.shake.x.toFixed(2), wash: [+(window.__glass.stage('checkout').scene.params[14] || 0).toFixed(1), +(window.__glass.stage('checkout').scene.params[15] || 0).toFixed(3)],
    label: p.labelEl.textContent, labelO: +p.labelO.x.toFixed(3), disabled: p.payEl.getAttribute('aria-disabled'), receiptHidden: p.receiptEl.hidden, focus: document.activeElement?.className,
  };
});
await shot(page, `${dir}/${vp}-idle.jpg`, box);
R.rest = await page.evaluate(() => window.__glass.measureShape('checkout', 0));
R.palette = await page.evaluate(() => window.__glass.auditStage('checkout'));
const payBox = await page.locator('.pay').boundingBox();
const pc = { x: payBox.x + payBox.width / 2, y: payBox.y + payBox.height / 2 };
const series = async (ms, every, onEach) => {
  const out = [];
  for (let t = every; t <= ms; t += every) {
    await advance(page, every);
    const s = await S();
    s.t = t;
    out.push(s);
    if (onEach) await onEach(s);
  }
  return out;
};

if (true) {
  // 2 · Press.
  const idle = await S();
  await page.mouse.move(pc.x, pc.y);
  await page.mouse.down();
  await advance(page, 120);
  const pr = await S();
  R.press = { hPct: +((pr.h / idle.h - 1) * 100).toFixed(2), glow: pr.glow, rimFrom: idle.rim, rimTo: pr.rim, hlFrom: idle.hl, hlTo: pr.hl };
  await shot(page, `${dir}/${vp}-press.png`, { x: payBox.x - 20, y: payBox.y - 20, width: payBox.width + 40, height: payBox.height + 40 });
  // 3 · Processing.
  await page.mouse.up();
  const proc = await series(600, 50);
  R.processing = proc.map((s) => ({ t: s.t, state: s.state, w: s.w, h: s.h, dim: s.dim, spin: s.spin, disabled: s.disabled }));
  await shot(page, `${dir}/${vp}-processing.png`, { x: pc.x - 70, y: pc.y - 70, width: 140, height: 140 });
  // Pressing while disabled: tiny squish, no state change.
  const before = await S();
  await page.mouse.down();
  await advance(page, 120);
  const during = await S();
  await page.mouse.up();
  R.disabledPress = { hPct: +((during.h / before.h - 1) * 100).toFixed(2), state: during.state };
  await shot(page, `${dir}/${vp}-processing-card.jpg`, box);
  // 4 · Success.
  let firstSuccess = null;
  const suc = await series(3400, 25, async (s) => {
    if (s.state === 'success' && !firstSuccess) firstSuccess = s.t;
  });
  const sOnly = suc.filter((s) => s.state === 'success');
  R.success = {
    reached: !!sOnly.length,
    maxW: Math.max(...sOnly.map((s) => s.w)),
    settleW: sOnly.length ? sOnly[sOnly.length - 1].w : null,
    maxDisp: Math.max(...sOnly.map((s) => s.disp)),
    washMax: Math.max(...sOnly.map((s) => s.wash[0])),
    checkEnd: sOnly.length ? sOnly[sOnly.length - 1].check : null,
    frames: sOnly.map((s) => ({ t: s.t, w: s.w, disp: s.disp, wash: s.wash, arc: s.arc, check: s.check })),
  };
  R.receiptFrames = suc.filter((s) => s.state === 'receipt').map((s) => ({ t: s.t, top: s.top, h: s.h, w: s.w, y: s.y }));
  await shot(page, `${dir}/${vp}-receipt-opening.jpg`, box);
  // Success frame with the wash: replay quickly to capture a still.
  // 5 · Receipt settled.
  await advance(page, 600);
  const rc = await S();
  R.receipt = { state: rc.state, hidden: rc.receiptHidden, w: rc.w, h: rc.h, focus: rc.focus, slide: rc.slide };
  await shot(page, `${dir}/${vp}-receipt.jpg`, box);
  R.paletteReceipt = await page.evaluate(() => window.__glass.auditStage('checkout'));
  // Done -> idle.
  await page.keyboard.press('Enter');
  await advance(page, 700);
  const back = await S();
  R.afterDone = { state: back.state, w: back.w, h: back.h, label: back.label, focus: back.focus, receiptHidden: back.receiptHidden };

  // 6 · Failure via the switch.
  await page.locator('.fail-switch').click();
  await page.mouse.click(pc.x, pc.y);
  await advance(page, 1600);
  const shake = await series(700, 10);
  const fx = shake.filter((s) => s.state === 'failed').map((s) => s.shake);
  let swings = 0;
  let sign = 0;
  for (const v of fx) {
    if (Math.abs(v) < 1) continue;
    const sg = Math.sign(v);
    if (sg !== sign) { swings++; sign = sg; }
  }
  R.failure = { swings, peak: Math.max(...fx.map(Math.abs)), series: fx };
  await advance(page, 600);
  const retry = await S();
  R.retry = { state: retry.state, label: retry.label, tint: retry.tint, w: retry.w, h: retry.h, disabled: retry.disabled };
  await shot(page, `${dir}/${vp}-retry.jpg`, box);
  R.paletteRetry = await page.evaluate(() => window.__glass.auditStage('checkout'));
  // Shift + click also fails.
  await page.locator('.fail-switch').click();
  await page.keyboard.down('Shift');
  await page.mouse.click(pc.x, pc.y);
  await page.keyboard.up('Shift');
  await advance(page, 1700);
  R.shiftFail = (await S()).state;
  await advance(page, 1200);
  // Interrupt: success, then click the circle before the receipt.
  await page.mouse.click(pc.x, pc.y);
  await advance(page, 1700);
  const st0 = (await S()).state;
  await page.mouse.click(pc.x, pc.y);
  await advance(page, 16);
  R.interrupt = { before: st0, after: (await S()).state };
  await advance(page, 900);
  await page.keyboard.press('Escape');
  await advance(page, 700);
  R.escape = (await S()).state;
  await page.waitForTimeout(100);
  R.said = await page.evaluate(() => window.__said);
}
await shot(page, `${dir}/${vp}-final.jpg`, box);

// A still of the success wash (fresh page so timing is exact).
{
  const p2 = await open(browser, '/?test=1', vp);
  await p2.locator('.checkout-stage').scrollIntoViewIfNeeded();
  await p2.waitForFunction(() => window.__glass.stage('checkout')?.visible, null, { timeout: 10000 });
  await advance(p2, 300);
  const b2 = await p2.locator('.checkout-stage').boundingBox();
  const pb = await p2.locator('.pay').boundingBox();
  await p2.mouse.click(pb.x + pb.width / 2, pb.y + pb.height / 2);
  await advance(p2, 1600 + 200);
  await shot(p2, `${dir}/${vp}-success.jpg`, b2);
  R.successAudit = await p2.evaluate(() => window.__glass.auditStage('checkout'));
}

// Reduced motion: no shake travel, fades.
{
  const rm = await open(browser, '/?test=1&motion=reduce', vp);
  await rm.locator('.checkout-stage').scrollIntoViewIfNeeded();
  await rm.waitForFunction(() => window.__glass.stage('checkout')?.visible, null, { timeout: 10000 });
  await advance(rm, 300);
  await rm.evaluate(() => window.__glass.stage('checkout').part.pay(true));
  await advance(rm, 60);
  const a = await rm.evaluate(() => +window.__glass.stage('checkout').part.geom().w.toFixed(1));
  await advance(rm, 80);
  const b = await rm.evaluate(() => +window.__glass.stage('checkout').part.geom().w.toFixed(1));
  await advance(rm, 1600);
  const sh = [];
  for (let i = 0; i < 20; i++) { await advance(rm, 20); sh.push(+(await rm.evaluate(() => window.__glass.stage('checkout').part.shake.x)).toFixed(2)); }
  R.reduced = { w60: a, w140: b, shakeMax: Math.max(...sh.map(Math.abs)) };
}
writeJSON(`${dir}/measure-${vp}.json`, R);
const { processing, success, receiptFrames, failure, ...brief } = R;
console.log(JSON.stringify({ ...brief, success: { ...success, frames: undefined }, failure: { swings: failure?.swings, peak: failure?.peak } }));
console.log('receiptTop', JSON.stringify(receiptFrames?.map((f) => [f.t, f.top, f.h])));
if (page.logs.filter((l) => !l.includes('GPU stall')).length) console.log('LOGS', page.logs.join('\n'));
await browser.close();
