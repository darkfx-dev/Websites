// Shared capture helpers: one browser, frozen-clock pages, screenshots and measurements.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require('/opt/node22/lib/node_modules/playwright'); }
export const { chromium } = pw;

export const BASE = process.env.BASE || 'http://localhost:5173';
export const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

export async function launch() {
  return chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
}

export const VIEWPORTS = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
  desktop1x: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  tablet: { viewport: { width: 768, height: 1024 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};

export async function open(browser, url, vp = 'desktop', extra = {}) {
  const ctx = await browser.newContext({ ...VIEWPORTS[vp], ...extra });
  const page = await ctx.newPage();
  const logs = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
  await page.goto(BASE + url, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  try {
    await page.waitForFunction(() => window.__glass && window.__glass.stages.length > 0, null, { timeout: 180000, polling: 250 });
  } catch (e) {
    console.error('page did not boot', url, vp, logs);
    throw e;
  }
  await page.waitForTimeout(300);
  page.logs = logs;
  return page;
}

export async function advance(page, ms) {
  await page.evaluate((ms) => window.__glass.advance(ms), ms);
}

export function outDir(...parts) {
  const d = path.join(ROOT, 'captures', ...parts);
  fs.mkdirSync(d, { recursive: true });
  return d;
}

export async function shot(page, file, clip) {
  await page.screenshot({ path: file, clip, animations: 'allow' });
  return file;
}

export function writeJSON(file, obj) {
  fs.writeFileSync(file, JSON.stringify(obj, null, 2));
}
