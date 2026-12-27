// Cuts the few letters the 3D wall sign needs out of Host Grotesk Bold (three's typeface JSON format).
import opentype from 'opentype.js';
import wawoff from 'wawoff2';
import { readFileSync, writeFileSync } from 'node:fs';
const buf = Buffer.from(await wawoff.decompress(readFileSync('node_modules/@fontsource/host-grotesk/files/host-grotesk-latin-700-normal.woff2')));
const font = opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
const scale = 1000 / font.unitsPerEm, r = (v) => Math.round(v * scale);
const glyphs = {};
for (const ch of 'DarkFX') {
  const g = font.charToGlyph(ch);
  let o = '';
  for (const c of g.path.commands) {
    const t = c.type.toLowerCase();
    if (t === 'z') continue;
    o += t === 'c' ? 'b ' : t + ' ';
    if (c.x !== undefined) o += r(c.x) + ' ' + r(c.y) + ' ';
    if (c.x1 !== undefined) o += r(c.x1) + ' ' + r(c.y1) + ' ';
    if (c.x2 !== undefined) o += r(c.x2) + ' ' + r(c.y2) + ' ';
  }
  glyphs[ch] = { ha: r(g.advanceWidth), x_min: r(g.xMin ?? 0), x_max: r(g.xMax ?? 0), o };
}
writeFileSync('src/data/sign.json', JSON.stringify({ glyphs, familyName: 'Host Grotesk', ascender: r(font.ascender), descender: r(font.descender), underlinePosition: -100, underlineThickness: 50, boundingBox: { xMin: 0, xMax: 1000, yMin: -200, yMax: 900 }, resolution: 1000, original_font_information: {} }));
console.log('sign.json', Object.keys(glyphs).join(''));
