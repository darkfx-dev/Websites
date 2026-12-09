// Quick rest measurement of one shape: node tools/probe.mjs <stage> <shapeIndex> [desktop|phone]
import { launch, open, advance } from './lib.mjs';
const [id, idx = '0', vp = 'desktop'] = process.argv.slice(2);
const browser = await launch();
const page = await open(browser, '/?test=1', vp);
await page.locator(`[data-stage="${id}"]`).scrollIntoViewIfNeeded();
await page.waitForFunction((id) => window.__glass.stage(id)?.visible, id, { timeout: 10000 });
await advance(page, 400);
console.log(JSON.stringify(await page.evaluate(({ id, idx }) => window.__glass.measureShape(id, +idx), { id, idx })));
await browser.close();
