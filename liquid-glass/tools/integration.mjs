// Integration pass: every component at three screen sizes, palette and worst-case text contrast
// per stage, an accessibility scan, a keyboard-only walk, the solid fallback, first-paint styling,
// and frame cost with every stage on screen at once.
//   node tools/integration.mjs <tag>
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { launch, open, advance, outDir, shot, writeJSON, BASE } from './lib.mjs';
const require = createRequire(import.meta.url);
const axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const tag = process.argv[2] || 'int1';
const only = process.argv[3];
const dir = outDir('integration', tag);
const browser = await launch();
const R = { sizes: {} };
const STAGES = process.env.ONLY_STAGE ? process.env.ONLY_STAGE.split(',') : ['hero', 'keypad', 'selector', 'volume', 'checkout', 'pill'];
// Which texture holds a stage's own drawn text (blanked to get the background under it).
const TEXT_UNIT = { hero: 0, keypad: 1, selector: 1, volume: 1, checkout: 1, pill: 1 };

for (const vp of ['desktop', 'tablet', 'phone']) {
  if (only && only !== vp) continue;
  const page = await open(browser, '/?test=1', vp);
  const out = { stages: {} };
  for (const id of STAGES) {
    const loc = page.locator(`[data-stage="${id}"]`);
    await loc.scrollIntoViewIfNeeded();
    await page.waitForFunction((id) => window.__glass.stage(id)?.visible, id, { timeout: 10000 });
    await advance(page, 400);
    const box = await loc.boundingBox();
    await shot(page, `${dir}/${vp}-${id}.jpg`, box);
    const palette = await page.evaluate((id) => window.__glass.auditStage(id), id);
    // Text leaves inside the stage: own text (drawn by the glass) and page text over the canvas.
    const texts = await page.evaluate((id) => {
      const st = window.__glass.stage(id);
      const root = st.el;
      const rr = root.getBoundingClientRect();
      const out = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const seen = new Set();
      while (walker.nextNode()) {
        const n = walker.currentNode;
        if (!n.textContent.trim()) continue;
        const el = n.parentElement;
        if (seen.has(el) || el.closest('.sr-only,[hidden],svg')) continue;
        seen.add(el);
        const cs = getComputedStyle(el);
        const drawn = !!el.closest('.gl-drawn');
        if (!drawn && (cs.visibility === 'hidden' || +cs.opacity === 0)) continue;
        let op = 1;
        for (let e = el; e && e !== root; e = e.parentElement) op *= drawn ? 1 : +getComputedStyle(e).opacity;
        if (op < 0.05) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2 || r.bottom < rr.top || r.top > rr.bottom) continue;
        const m = cs.color.match(/[\d.]+/g).map(Number);
        out.push({ text: el.textContent.trim().slice(0, 24), drawn, rect: { x: r.left - rr.left, y: r.top - rr.top, w: r.width, h: r.height }, rgba: [m[0], m[1], m[2], (m[3] ?? 1) * op], size: parseFloat(cs.fontSize), weight: +cs.fontWeight });
      }
      return out;
    }, id);
    const contrast = [];
    for (const t of texts) {
      const c = await page.evaluate(({ id, t, unit }) => window.__glass.textContrast(id, t.rect, t.rgba, t.drawn ? unit : -1), { id, t, unit: TEXT_UNIT[id] });
      // WCAG: 4.5 for body text, 3 for large text (24 px, or 18.66 px bold).
      const large = t.size >= 24 || (t.size >= 18.66 && t.weight >= 700);
      contrast.push({ text: t.text, drawn: t.drawn, size: t.size, alpha: +t.rgba[3].toFixed(2), worst: c.min, p1: c.p1, need: large ? 3 : 4.5, pass: c.p1 >= (large ? 3 : 4.5) });
    }
    out.stages[id] = { palette, contrast, worstContrast: contrast.reduce((m, c) => Math.min(m, c.p1), 99), failing: contrast.filter((c) => !c.pass) };
  }
  // Whole page.
  await page.evaluate(() => { for (const s of window.__glass.stages) s.flush(); });
  // Software GL can take minutes for a full page at DPR 2; the per-stage shots above are the record.
  await page.screenshot({ path: `${dir}/${vp}-page.jpg`, fullPage: true, type: 'jpeg', quality: 80, timeout: 240000 }).catch(() => {});
  out.logs = page.logs.filter((l) => !l.includes('GPU stall'));
  out.overflowX = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  R.sizes[vp] = out;
  await page.context().close();
}

if (!only) {
  // Accessibility scan on all three pages.
  R.axe = {};
  for (const url of ['/', '/glass.html', '/gallery.html']) {
    const page = await open(browser, url.includes('?') ? url : url + '?test=1', 'desktop').catch(() => null);
    if (!page) { R.axe[url] = { error: 'did not boot' }; continue; }
    await page.addScriptTag({ content: axeSource });
    const res = await page.evaluate(async () => {
      const r = await window.axe.run(document, { resultTypes: ['violations'], rules: { 'color-contrast': { enabled: false } } });
      return r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, first: v.nodes[0]?.target?.join(' ') }));
    });
    R.axe[url] = res;
    await page.context().close();
  }

  // Keyboard-only walk on the main page.
  {
    const page = await open(browser, '/?test=1', 'desktop');
    const stops = [];
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press('Tab');
      await advance(page, 60);
      const s = await page.evaluate(() => {
        const a = document.activeElement;
        if (!a || a === document.body) return null;
        const name = a.getAttribute('aria-label') || a.textContent.trim().slice(0, 30) || a.className;
        const role = a.getAttribute('role') || a.tagName.toLowerCase();
        const cs = getComputedStyle(a);
        const outline = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0;
        // GL-drawn ring: the stage part's focus spring for this element.
        const st = window.__glass.stages.find((s) => s.el.contains(a));
        let glRing = false;
        if (st) {
          const p = st.part;
          const springs = [p.focus, ...(p.keys || []).map((k) => k.focus), p.call?.focus].filter(Boolean);
          glRing = springs.some((f) => f.x > 0.5 || f.target > 0.5);
        }
        return { name, role, outline, glRing, stage: st?.id ?? null };
      });
      if (!s) continue;
      if (stops.length && stops[0].name === s.name && stops[0].role === s.role && stops.length > 3) break;
      stops.push(s);
    }
    R.keyboard = { stops: stops.length, noRing: stops.filter((s) => !s.outline && !s.glRing).map((s) => `${s.role}: ${s.name}`), list: stops.map((s) => `${s.role}: ${s.name}${s.glRing ? ' [gl ring]' : s.outline ? ' [outline]' : ' [NO RING]'}`) };
    await page.context().close();
  }

  // Solid fallback: the manual toggle and the OS setting.
  {
    const page = await open(browser, '/?test=1', 'desktop');
    await page.locator('[data-solid-toggle]').click();
    await advance(page, 300);
    R.solidToggle = await page.evaluate(() => document.documentElement.dataset.glass);
    for (const id of ['keypad', 'selector', 'checkout']) {
      const loc = page.locator(`[data-stage="${id}"]`);
      await loc.scrollIntoViewIfNeeded();
      await advance(page, 300);
      await shot(page, `${dir}/solid-${id}.jpg`, await loc.boundingBox());
    }
    await page.locator('[data-solid-toggle]').click();
    await page.context().close();
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    const p2 = await ctx.newPage();
    await p2.emulateMedia({ reducedMotion: 'reduce' });
    await p2.goto(BASE + '/?test=1');
    await p2.waitForTimeout(800);
    R.reducedMotionAttr = await p2.evaluate(() => document.documentElement.hasAttribute('data-reduced-motion'));
    await ctx.close();
  }

  // First paint: glass is styled before the scene is ready (no transparent flash).
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const early = [];
    page.on('domcontentloaded', async () => {
      try {
        early.push(await page.evaluate(() => [...document.querySelectorAll('.g')].slice(0, 6).map((g) => { const cs = getComputedStyle(g); return { cls: g.className, bf: cs.backdropFilter || cs.webkitBackdropFilter, bg: cs.backgroundImage !== 'none' || cs.backgroundColor !== 'rgba(0, 0, 0, 0)', ready: !!g.closest('.stage')?.hasAttribute('data-ready'), glass: document.documentElement.dataset.glass }; })));
      } catch (e) { early.push(String(e)); }
    });
    await page.goto(BASE + '/');
    await page.waitForTimeout(1200);
    R.firstPaint = early[0];
    await ctx.close();
  }

  // Every stage on screen at once: a viewport tall enough to hold the whole page, live clock.
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    await page.goto(BASE + '/');
    await page.waitForFunction(() => window.__glass && window.__glass.stages.length >= 6, null, { timeout: 30000 });
    const H = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width: 1280, height: Math.min(H, 7000) });
    await page.waitForTimeout(2500);
    const vis = await page.evaluate(() => window.__glass.stages.map((s) => [s.id, s.visible]));
    // Drive the hero and the volume thumb while everything renders.
    const hb = await page.locator('.hero').boundingBox();
    for (let i = 0; i < 40; i++) { await page.mouse.move(hb.x + 200 + i * 14, hb.y + 200 + (i % 5) * 12); await page.waitForTimeout(25); }
    await page.waitForTimeout(800);
    const r = await page.evaluate(() => {
      const g = window.__glass;
      const f = g.recentFrames(120);
      return { frames: f.work.length, workP50: +g.percentile(f.work, 50).toFixed(2), workP95: +g.percentile(f.work, 95).toFixed(2), intervalP50: +g.percentile(f.interval, 50).toFixed(1), intervalP95: +g.percentile(f.interval, 95).toFixed(1), quality: g.quality.level };
    });
    R.allAtOnce = { viewportH: Math.min(H, 7000), pageH: H, visible: vis, ...r };
    await page.screenshot({ path: `${dir}/all-at-once.jpg`, type: 'jpeg', quality: 70 });
    await ctx.close();
  }
}
writeJSON(path.join(dir, 'integration.json'), R);
const brief = {
  sizes: Object.fromEntries(Object.entries(R.sizes).map(([vp, o]) => [vp, { overflowX: o.overflowX, logs: o.logs.length, stages: Object.fromEntries(Object.entries(o.stages).map(([id, s]) => [id, { bad: s.palette.bad, total: s.palette.total, worstContrast: s.worstContrast, failing: s.failing.map((f) => `${f.text} ${f.p1}/${f.need}`) }])) }])),
  axe: R.axe, keyboard: R.keyboard && { stops: R.keyboard.stops, noRing: R.keyboard.noRing }, solidToggle: R.solidToggle, reducedMotionAttr: R.reducedMotionAttr, firstPaint: R.firstPaint, allAtOnce: R.allAtOnce,
};
console.log(JSON.stringify(brief, null, 1));
await browser.close();
