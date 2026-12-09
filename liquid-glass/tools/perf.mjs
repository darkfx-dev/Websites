// Live-clock frame timing for a scripted drag. Usage: node tools/perf.mjs <url> <selector> <vp> [frames]
import { launch, open } from './lib.mjs';
export async function perfDrag(page, selector, frames = 120, opts = {}) {
  const el = page.locator(selector).first();
  await el.scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  const b = await el.boundingBox();
  const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
  const dx = opts.dx ?? 160, dy = opts.dy ?? 0;
  const n0 = await page.evaluate(() => window.__glass.stats.n);
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  const steps = frames;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const k = Math.sin(u * Math.PI * 2);
    await page.mouse.move(cx + dx * k, cy + dy * k);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())));
  }
  await page.mouse.up();
  await page.waitForTimeout(500);
  return page.evaluate((n0) => {
    const g = window.__glass;
    const n = g.stats.n - n0;
    const f = g.recentFrames(Math.min(n, 1000));
    const iv = f.interval.slice(2), wk = f.work.slice(2);
    return {
      frames: iv.length,
      p95interval: g.percentile(iv, 95), medianInterval: g.percentile(iv, 50),
      p95work: g.percentile(wk, 95), medianWork: g.percentile(wk, 50),
      dropped: iv.filter((v) => v > 25).length,
      quality: g.quality.level, history: g.quality.history,
    };
  }, n0);
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const [url, sel, vp = 'desktop', frames = '120'] = process.argv.slice(2);
  const browser = await launch();
  const page = await open(browser, url, vp);
  const r = await perfDrag(page, sel, Number(frames));
  console.log(JSON.stringify(r));
  await browser.close();
}
