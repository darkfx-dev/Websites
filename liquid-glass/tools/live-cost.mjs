// Live (unfrozen) frame cost for one stage: JS work per frame and frame interval.
// Frame intervals on this machine come from SwiftShader (software GL), so only JS work is meaningful here.
import { launch, open } from './lib.mjs';
const vp = process.argv[2] || 'desktop1x';
const sel = process.argv[3] || '.hero';
const browser = await launch();
const page = await open(browser, '/', vp);
await page.locator(sel).scrollIntoViewIfNeeded();
await page.mouse.move(300, 300);
for (let i = 0; i < 30; i++) { await page.mouse.move(300 + i * 12, 300 + (i % 7) * 9); await page.waitForTimeout(30); }
await page.waitForTimeout(1500);
const r = await page.evaluate(() => {
  const g = window.__glass; const f = g.recentFrames(90);
  return { frames: f.work.length, workP95: +g.percentile(f.work, 0.95).toFixed(2), workP50: +g.percentile(f.work, 0.5).toFixed(2), intervalP50: +g.percentile(f.interval, 0.5).toFixed(1), intervalP95: +g.percentile(f.interval, 0.95).toFixed(1), quality: g.quality.level };
});
console.log(JSON.stringify({ vp, sel, ...r }));
await browser.close();
