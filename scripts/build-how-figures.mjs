#!/usr/bin/env node
/**
 * The worked example of the "Twilight clouds" page: orbit 24917, 1 December 2025.
 *
 * Runs the steps of build-twilight.mjs on that one orbit (imported, not copied) and writes
 *   src/assets/figures/how/tw-{scan,glow,rest,outline}.webp  four pictures of the same cut of the terminator grid
 *   src/app/core/constants/how-pages-figures.ts             their sizes, and one row of the grid as numbers
 * and stops if the cloud it finds is not the one in src/assets/data/twilight/index.json.
 *
 * In the pictures one grid cell (0.4 deg) is SCALE pixels: across = solar zenith angle (night to the right), down =
 * azimuth around the subsolar point, that is along the day-night line. Grey = 255 * sqrt(radiance / TOP_KR), the
 * same in all four; cells with no observation are left transparent.
 *
 * Reads scripts/.cache/iuvs (fetch-iuvs.mjs), nothing is downloaded.
 * Usage: node scripts/build-how-figures.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { ROOT, CACHE } from './lib/util.mjs';

const ORBIT = 24917;
const SCALE = 5;
const TOP_KR = 2000;
const MARGIN_Y = 30; // grid rows shown above and below the cloud
const X_END = 80; // SZA 112, where the app's pictures end too

const IN = path.join(CACHE, 'iuvs');
const OUT = path.join(ROOT, 'src/assets/figures/how');
const DATA = path.join(ROOT, 'src/app/core/constants/how-pages-figures.ts');

// build-twilight keeps its intermediate files in --cache: a throwaway folder here
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'how-tw-'));
process.argv.push('--cache', work);
const tw = await import('./build-twilight.mjs');
const { NX, ST, Z0, R, X_BASE, X_MIN, MIN_RAD, MIN_RATIO } = tw;

try {
  const files = fs.readdirSync(IN).filter(f => f.includes(`orbit${ORBIT}-`) && f.endsWith('.fits')).sort();
  if (!files.length) throw new Error(`no cached swaths of orbit ${ORBIT} in ${IN}`);
  tw.reduceOrbit(ORBIT, files);
  const { g, sm, bg, found, groups } = tw.detect(ORBIT);

  // The same cloud as the app lists
  const listed = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/assets/data/twilight/index.json'), 'utf8'))
    .dates.flatMap(d => d.detections).find(c => c.orbit === ORBIT);
  const k = found.findIndex(c => Math.abs(c.lat - listed.lat) < 0.5 && Math.abs(c.lon - listed.lon) < 0.5);
  if (k < 0 || found[k].radiance_kR !== listed.radiance_kR || found[k].min_height_km !== listed.min_height_km) {
    throw new Error('the cloud found here differs from the listed one: rebuild src/assets/data/twilight first');
  }
  const cells = new Set(groups[k]);
  const rows = groups[k].map(c => Math.floor(c / NX));
  const y0 = Math.max(0, Math.min(...rows) - MARGIN_Y);
  const y1 = Math.min(g.h, Math.max(...rows) + MARGIN_Y + 1);
  const cols = X_END - X_BASE;
  const width = cols * SCALE;
  const height = (y1 - y0) * SCALE;

  const grey = v => Math.round(255 * Math.sqrt(Math.min(1, Math.max(v, 0) / TOP_KR)));
  async function picture(name, value, outline) {
    const rgba = Buffer.alloc(width * height * 4);
    const put = (x, y, r, gr, b) => rgba.set([r, gr, b, 255], (y * width + x) * 4);
    for (let y = y0; y < y1; y++) {
      for (let x = X_BASE; x < X_END; x++) {
        const c = y * NX + x;
        const v = value(c);
        if (Number.isNaN(v) || Number.isNaN(g.rad[c])) continue;
        const u = grey(v);
        for (let dy = 0; dy < SCALE; dy++) for (let dx = 0; dx < SCALE; dx++) put((x - X_BASE) * SCALE + dx, (y - y0) * SCALE + dy, u, u, u);
      }
    }
    if (outline) {
      // The edge of the candidate cells, in the ice blue of the interface
      for (const c of cells) {
        const x = (c % NX) - X_BASE, y = Math.floor(c / NX) - y0;
        const sides = [[-1, cells.has(c - 1), 'v'], [1, cells.has(c + 1), 'v'], [-1, cells.has(c - NX), 'h'], [1, cells.has(c + NX), 'h']];
        for (const [dir, inside, kind] of sides) {
          if (inside) continue;
          for (let i = 0; i < SCALE; i++) {
            for (let t = 0; t < 2; t++) {
              const edge = dir < 0 ? t : SCALE - 1 - t;
              if (kind === 'v') put(x * SCALE + edge, y * SCALE + i, 111, 196, 255);
              else put(x * SCALE + i, y * SCALE + edge, 111, 196, 255);
            }
          }
        }
      }
    }
    const file = path.join(OUT, `tw-${name}.webp`);
    await sharp(rgba, { raw: { width, height, channels: 4 } }).webp({ quality: 82, alphaQuality: 90 }).toFile(file);
    console.log(`  ${path.basename(file)} ${(fs.statSync(file).size / 1024).toFixed(1)} KB`);
  }

  fs.mkdirSync(OUT, { recursive: true });
  const rest = c => (Number.isNaN(bg[c]) ? NaN : g.rad[c] - bg[c]);
  await picture('scan', c => g.rad[c]);
  await picture('glow', c => bg[c]);
  await picture('rest', rest);
  await picture('outline', rest, true);

  // The row of the grid through the brightest part of the cloud
  const core = groups[k].reduce((a, c) => (g.rad[c] - bg[c] > g.rad[a] - bg[a] ? c : a));
  const row = Math.floor(core / NX);
  const profile = [];
  for (let x = X_BASE; x < X_END; x++) {
    const c = row * NX + x;
    if (Number.isNaN(sm[c]) || Number.isNaN(bg[c])) continue;
    const sza = +(Z0 + (x + 0.5) * ST).toFixed(1);
    // Step 4 of build-twilight.mjs: what a cell has to exceed to be a candidate
    const limit = x >= X_MIN ? Math.max(MIN_RAD, MIN_RATIO * Math.max(bg[c], 1), bg[c] + 4 * Math.hypot(1.5, 0.08 * bg[c])) : null;
    profile.push([sza, Math.round(sm[c]), Math.round(bg[c]), limit === null ? null : Math.round(limit), cells.has(c) ? 1 : 0]);
  }

  const kmPerCell = (ST * Math.PI * R) / 180;
  fs.writeFileSync(DATA, `/** Written by scripts/build-how-figures.mjs from the cached MAVEN/IUVS scans. Do not edit. */
export const TW_EXAMPLE = {
  orbit: ${ORBIT},
  width: ${width},
  height: ${height},
  /** Grey in the four pictures: 255 * sqrt(radiance / topKr). */
  topKr: ${TOP_KR},
  szaFrom: ${(Z0 + X_BASE * ST).toFixed(1)},
  szaTo: ${(Z0 + X_END * ST).toFixed(1)},
  acrossKm: ${Math.round(cols * kmPerCell)},
  alongKm: ${Math.round((y1 - y0) * kmPerCell)},
  /** One row of the grid through the brightest part: [solar zenith angle, smoothed radiance kR, glow kR, limit kR or null, in the cloud]. */
  profile: ${JSON.stringify(profile)} as [number, number, number, number | null, 0 | 1][]
};
`);
  console.log(`  ${path.relative(ROOT, DATA)}: ${profile.length} cells, ${width} x ${height} px`);
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}
