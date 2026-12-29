#!/usr/bin/env node
/**
 * The map-projected Mars Express VMC pictures already shipped in src/assets/data/vmc/ (scripts/fetch-vmc.mjs) as a
 * picture dataset: one transparent lon/lat image per day, the format of imagery/iuvs-color. Offline, no downloads.
 *
 * DISPLAY IMAGERY, NOT A MEASUREMENT. Pixels are resampled (bilinear) from the 5 px/deg maps to 0.25 deg; nothing is
 * filled or stretched. Where two pictures of one day overlap, the one that saw the point at the lower emission angle
 * wins (computed from the sub-spacecraft point and distance, spherical Mars). Days without a picture are absent.
 * Licence of the pictures: CC BY-NC 3.0 IGO, credit "ESA, A. Sanchez-Lavega" (non-commercial).
 *
 * Usage: node scripts/build-vmc-imagery.mjs [--quality 85]
 * Writes src/assets/data/imagery/vmc-2025/<date>.webp and index.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { ROOT, arg, marsYear, upsertImagery } from './lib/util.mjs';

const SRC = path.join(ROOT, 'src/assets/data/vmc');
const OUT = path.join(ROOT, 'src/assets/data/imagery/vmc-2025');
const QUALITY = Number(arg('quality', 85));
const W = 1440;
const H = 720;
const STEP = 0.25;
const RM = 3389.5; // km
const RAD = Math.PI / 180;

const src = JSON.parse(fs.readFileSync(path.join(SRC, 'index.json'), 'utf8'));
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
    const { data, info } = await sharp(path.join(SRC, im.map.file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const { west, east, north, south } = im.map.extent;
    const sx = info.width / (east - west);
    const sy = info.height / (north - south);
    const sLat = im.subSpacecraft.lat * RAD;
    const sLon = im.subSpacecraft.lonE * RAD;
    for (let row = 0; row < H; row++) {
      const lat = 90 - (row + 0.5) * STEP;
      if (lat > north || lat < south) continue;
      const fy = Math.max(0, Math.min(info.height - 1, (north - lat) * sy - 0.5));
      for (let col = 0; col < W; col++) {
        const lon = -180 + (col + 0.5) * STEP;
        const dl = (((lon - west) % 360) + 360) % 360; // degrees east of the map's west edge (handles the antimeridian)
        if (dl > east - west) continue;
        const fx = Math.max(0, Math.min(info.width - 1, dl * sx - 0.5));
        const x0 = Math.floor(fx);
        const y0 = Math.floor(fy);
        const tx = fx - x0;
        const ty = fy - y0;
        const acc = [0, 0, 0];
        let alpha = 0;
        for (const [x, y, w] of [[x0, y0, (1 - tx) * (1 - ty)], [x0 + 1, y0, tx * (1 - ty)], [x0, y0 + 1, (1 - tx) * ty], [x0 + 1, y0 + 1, tx * ty]]) {
          const i = (Math.min(y, info.height - 1) * info.width + Math.min(x, info.width - 1)) * 4;
          const a = (w * data[i + 3]) / 255;
          alpha += a;
          for (let c = 0; c < 3; c++) acc[c] += a * data[i + c];
        }
        if (alpha < 0.5) continue;
        // emission angle: angle at the surface point between its normal and the direction to the spacecraft
        const cg = Math.sin(lat * RAD) * Math.sin(sLat) + Math.cos(lat * RAD) * Math.cos(sLat) * Math.cos(lon * RAD - sLon);
        const emission = Math.atan2(Math.sqrt(Math.max(0, 1 - cg * cg)), cg - RM / im.distanceKm) / RAD;
        const k = row * W + col;
        if (emission >= best[k]) continue;
        best[k] = emission;
        for (let c = 0; c < 3; c++) out[k * 4 + c] = Math.round(acc[c] / alpha);
        out[k * 4 + 3] = 255;
      }
    }
  }
  let seen = 0;
  for (let k = 0; k < W * H; k++) if (out[k * 4 + 3]) seen++;
  const file = `${date}.webp`;
  const buf = await sharp(out, { raw: { width: W, height: H, channels: 4 } }).webp({ quality: QUALITY, alphaQuality: 100, effort: 5 }).toBuffer();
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
