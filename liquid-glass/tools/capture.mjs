// Runs every capture script against a running dev server (npm run dev in another terminal).
//   node tools/capture.mjs [tag] [desktop|phone|all]
// Each script writes images and a measure-<viewport>.json under captures/<component>/<tag>/.
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const tag = process.argv[2] || 'run';
const which = process.argv[3] || 'all';
const vps = which === 'all' ? ['desktop', 'phone'] : [which];
const scripts = ['hero', 'keypad', 'selector', 'volume', 'checkout', 'pill'];
const dir = path.dirname(new URL(import.meta.url).pathname);
let failed = 0;
for (const s of scripts) {
  for (const vp of vps) {
    process.stdout.write(`${s} ${vp} ... `);
    const t0 = Date.now();
    const r = spawnSync(process.execPath, [path.join(dir, `${s}.mjs`), tag, vp], { encoding: 'utf8', timeout: 20 * 60 * 1000 });
    const ok = r.status === 0;
    if (!ok) failed++;
    console.log(`${ok ? 'ok' : 'FAILED'} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    if (!ok) console.log((r.stderr || r.stdout || '').slice(-1500));
  }
}
process.exit(failed ? 1 : 0);
