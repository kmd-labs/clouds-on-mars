#!/usr/bin/env node
/**
 * The base picture of the "Where you look" mini-map: a quiet, dark, blue-tinted relief of the whole planet,
 * 180° W at the left like the data grids. Made from the elevation grid of the app (MOLA MEGDR, NASA PDS):
 *
 *   src/assets/textures/mars/mola-1440.png  ->  src/assets/textures/mars/minimap.webp
 *
 * Run: node scripts/build-minimap.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/assets/textures/mars');
/** Twice the largest size the mini-map is shown at. */
const W = 580;
const H = 290;

const { data, info } = await sharp(path.join(DIR, 'mola-1440.png')).raw().toBuffer({ resolveWithObject: true });
const metres = new Float32Array(info.width * info.height);
for (let i = 0; i < metres.length; i++) metres[i] = (data[i * info.channels] * 256 + data[i * info.channels + 1]) * 10 - 10000;

// Area average down to the size of the picture
const km = new Float32Array(W * H);
const count = new Uint16Array(W * H);
for (let y = 0; y < info.height; y++) {
  for (let x = 0; x < info.width; x++) {
    const to = Math.floor((y * H) / info.height) * W + Math.floor((x * W) / info.width);
    km[to] += metres[y * info.width + x] / 1000;
    count[to]++;
  }
}
for (let i = 0; i < km.length; i++) km[i] /= count[i];

// Height sets the tone in a narrow dark range (low = darker); a weak light from the north-west shows the shapes
const LOW = [9, 17, 33];
const HIGH = [58, 82, 118];
const out = Buffer.alloc(W * H * 3);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const at = (dx, dy) => km[clamp(y + dy, 0, H - 1) * W + ((x + dx + W) % W)];
    const tone = clamp((at(0, 0) + 7) / 17, 0, 1) ** 0.85;
    const light = clamp(((at(1, 1) - at(-1, -1)) / 2) * 0.26, -0.34, 0.34);
    for (let c = 0; c < 3; c++) out[(y * W + x) * 3 + c] = clamp(Math.round((LOW[c] + (HIGH[c] - LOW[c]) * tone) * (1 + light)), 0, 255);
  }
}

const file = path.join(DIR, 'minimap.webp');
const result = await sharp(out, { raw: { width: W, height: H, channels: 3 } }).webp({ quality: 86, effort: 6 }).toFile(file);
console.log(`minimap.webp: ${W} x ${H}, ${(result.size / 1024).toFixed(1)} KB`);
// Known places, to see that the grid is the way round we think it is
for (const [name, lat, lonE] of [['Olympus Mons', 18.65, 226.2], ['Hellas', -42, 70], ['Gale', -5.4, 137.8]]) {
  const lon = lonE > 180 ? lonE - 360 : lonE;
  const x = Math.floor(((lon + 180) / 360) * W);
  const y = Math.floor(((90 - lat) / 180) * H);
  console.log(`${name}: x ${((x / W) * 100).toFixed(1)} %, y ${((y / H) * 100).toFixed(1)} %, ${km[y * W + x].toFixed(1)} km`);
}
