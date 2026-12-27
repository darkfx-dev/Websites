import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// Tells the inline script in index.html which files the 3D code needs, so they download
// at the same time as the models instead of one after the other.
const chunks = {
  name: 'vault-chunks', enforce: 'post',
  transformIndexHtml: { order: 'post', handler(html, { bundle }) {
    if (!bundle) return html;
    const all = Object.values(bundle), app = all.find((c) => c.type === 'chunk' && c.name === 'app');
    return html.replace('/*app*/[]', JSON.stringify([...new Set([app.fileName, ...app.imports])].filter((f) => !html.includes(f)).map((f) => `./${f}`)));
  } },
};
export default defineConfig({
  base: './', plugins: [chunks],
  resolve: { alias: { postprocessing: fileURLToPath(new URL('./src/shim/pass.js', import.meta.url)) } },
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 1500, modulePreload: { polyfill: false } },
});
