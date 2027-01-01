#!/usr/bin/env node
/**
 * The Mars Express VMC pictures listed in src/assets/data/vmc/ (scripts/fetch-vmc.mjs) as a picture dataset: one
 * transparent lon/lat image per day, the format of imagery/iuvs-color. Offline, but needs that script's cache.
 *
 * DISPLAY IMAGERY, NOT A MEASUREMENT. Each camera frame is projected straight onto the grid written here (one cubic
 * interpolation, held within the neighbouring pixels); nothing is filled or sharpened. Where two pictures of one day
 * overlap, the one that saw the point at the lower emission angle wins. Days without a picture are absent.
 * Licence of the pictures: CC BY-NC 3.0 IGO, credit "ESA, A. Sanchez-Lavega" (non-commercial).
 *
 * Usage: node scripts/build-vmc-imagery.mjs [--ppd 8] [--quality 100]
 * Writes src/assets/data/imagery/vmc-2025/<date>.webp and index.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { ROOT, arg, marsYear, upsertImagery } from './lib/util.mjs';
import { readJson } from './lib/vmc-io.mjs';
import { RAD, RM, dot, unit, loadElevation, spiceView } from './lib/vmc-geom.mjs';
import { cleanFrame, projectFrame } from './lib/vmc-project.mjs';

const SRC = path.join(ROOT, 'src/assets/data/vmc');
const OUT = path.join(ROOT, 'src/assets/data/imagery/vmc-2025');
const QUALITY = Number(arg('quality', 100));
// 8 px/deg = 7.4 km at the equator, against 11 km image pixels (6.6 km on 29 Nov); the app holds several days in memory
const PPD = Number(arg('ppd', 8));
const W = 360 * PPD;
const H = 180 * PPD;

const src = JSON.parse(fs.readFileSync(path.join(SRC, 'index.json'), 'utf8'));
const { model, poses } = readJson('spice-poses.json');
const picks = new Map(readJson('picks.json').map(p => [p.id, p]));
const elev = await loadElevation();
const byDay = new Map();
for (const im of src.images) {
  const d = im.utc.slice(0, 10);
  if (!byDay.has(d)) byDay.set(d, []);
  byDay.get(d).push(im);
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const frames = [];
let total = 0;
for (const [date, images] of [...byDay].sort(([a], [b]) => a.localeCompare(b))) {
  const out = Buffer.alloc(W * H * 4);
  const best = new Float32Array(W * H).fill(Infinity); // emission angle of the picture that owns the cell
  for (const im of images) {
    const p = picks.get(im.productId), view = spiceView(poses[im.productId], model);
    const m = projectFrame(p, view, cleanFrame(p, view).v, elev, { maxEmission: im.map.maxEmissionDeg, ppd: PPD });
    const left = Math.round((m.extent.west + 180) * PPD), top = Math.round((90 - m.extent.north) * PPD);
    for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
      const i = (y * m.width + x) * 4;
      if (m.data[i + 3] < 128) continue;
      const lat = 90 - (top + y + 0.5) / PPD, lon = -180 + (left + x + 0.5) / PPD;
      const n = unit(lat, lon), w = view.obs.pos.map((v, c) => v - n[c] * RM);
      const emission = Math.acos(Math.min(1, dot(w, n) / Math.hypot(...w))) / RAD;
      const k = (top + y) * W + left + x;
      if (emission >= best[k]) continue;
      best[k] = emission;
      for (let c = 0; c < 3; c++) out[k * 4 + c] = m.data[i + c];
      out[k * 4 + 3] = 255;
    }
  }
  let seen = 0;
  for (let k = 0; k < W * H; k++) if (out[k * 4 + 3]) seen++;
  const file = `${date}.webp`;
  const buf = await sharp(out, { raw: { width: W, height: H, channels: 4 } }).webp({ quality: QUALITY, alphaQuality: 100, smartSubsample: true, effort: 6 }).toBuffer();
  fs.writeFileSync(path.join(OUT, file), buf);
  total += buf.length;
  const ls = images.reduce((a, i) => a + i.ls, 0) / images.length;
  frames.push({ date, ls: Math.round(ls * 10) / 10, my: marsYear(date, ls), file, images: images.length, coverage: Math.round((seen / (W * H)) * 1000) / 1000 });
  console.log(date, images.length, frames.at(-1).coverage, `${(buf.length / 1024).toFixed(0)} kB`);
}

const index = {
  id: 'vmc-2025',
  title: 'Mars Express VMC · photos · Nov–Dec 2025',
  source: 'vmc',
  generated: new Date().toISOString(),
  width: W,
  height: H,
  lonWest: -180,
  latNorth: 90,
  rowOrder: 'north-first',
  format: 'webp',
  credit: src.credit,
  license: src.license,
  stretch: 'camera colour balance kept; illumination and limb-haze correction of scripts/fetch-vmc.mjs; lowest emission angle wins where pictures of one day overlap; display imagery, not a measurement',
  frames
};
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index, null, 1));
upsertImagery('vmc-2025', index, { group: 'recent' });
console.log(`${frames.length} days, ${src.images.length} pictures, ${(total / 1e6).toFixed(2)} MB`);
