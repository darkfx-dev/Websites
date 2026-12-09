// Press response: pixels of a stage before pointerdown vs exactly one frame (16.7ms) later, frozen clock.
import { launch, open, advance } from './lib.mjs';
export async function pressResponse(page, stageId, selector, opts = {}) {
  const el = page.locator(selector).first();
  await el.scrollIntoViewIfNeeded();
  await advance(page, 50);
  const b = await el.boundingBox();
  const x = b.x + b.width * (opts.fx ?? 0.5), y = b.y + b.height * (opts.fy ?? 0.5);
  const grab = () => page.evaluate((id) => {
    const st = window.__glass.stage(id); st.flush();
    const img = st.scene.read();
    let sum = 0; for (let i = 0; i < img.data.length; i += 4) sum += img.data[i] + img.data[i + 1] + img.data[i + 2];
    return { w: img.w, h: img.h, data: Array.from(img.data) };
  }, stageId);
  await page.mouse.move(x, y);
  await advance(page, 50);
  const before = await grab();
  await page.mouse.down();
  await advance(page, 1000 / 60);
  const after = await grab();
  await page.mouse.up();
  await advance(page, 600);
  let changed = 0, maxd = 0;
  for (let i = 0; i < before.data.length; i += 4) {
    const d = Math.abs(before.data[i] - after.data[i]) + Math.abs(before.data[i + 1] - after.data[i + 1]) + Math.abs(before.data[i + 2] - after.data[i + 2]);
    if (d > 24) changed++;
    maxd = Math.max(maxd, d);
  }
  return { changedPixels: changed, maxDelta: maxd, visibleOnNextFrame: changed > 50 };
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const [url, stageId, sel] = process.argv.slice(2);
  const browser = await launch();
  const page = await open(browser, url, 'desktop1x');
  console.log(JSON.stringify(await pressResponse(page, stageId, sel)));
  await browser.close();
}
