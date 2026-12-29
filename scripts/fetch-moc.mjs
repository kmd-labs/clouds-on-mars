#!/usr/bin/env node
/**
 * Mars Global Surveyor MOC wide-angle Mars Daily Global Maps -> one month of daily pictures (`moc-my25`, January 2001).
 *
 * DISPLAY IMAGERY, NOT A MEASUREMENT.
 * Source: Wang, H. and Ingersoll, A. P., "MGS MOC Mars Daily Global Maps", Harvard Dataverse, CC0 1.0,
 * doi:10.7910/DVN/WWRT1V; method: Wang and Ingersoll 2002, doi:10.1029/2001JE001815. No login. The same tar files are
 * on the author's page (BASE below), used here because Dataverse rate-limits scripts. About 170 MB per month.
 *   <sub>/equat/<sub>_dayN_equat.png  3600 x 1201, 60N..60S, 0.1 deg, left edge 180 W
 *   <sub>/north|south/..._dayN_*.png  901 x 901 polar stereographic, 45..90 deg
 *   Ls_mdgm/ls_<sub>/                 one solar longitude per day
 * Colour: red (575-625 nm) and blue (400-450 nm) swaths, green = 1/3 red + 2/3 blue, the authors' stretch, unchanged here.
 * Water-ice clouds read bright white to violet-blue. Local time about 2 pm.
 * Subphase m23 = January 2001, day N = 2001-01-N (checked below against Ls).
 *
 * Projection here: 0.25 deg, 1440 x 720, -180..180, north first. |lat| < 60 is the area average of the equatorial map;
 * poleward of 60 the polar maps are sampled bilinearly (north: 0 E at the bottom, east anticlockwise; south: 0 E at
 * the top, east clockwise; both fitted against the 46-59 deg overlap, r 0.93 north, 0.75 south).
 * No data (alpha 0): black pixels, and pixels with only one of the two colours (red or blue <= MIN_DN). Nothing is filled.
 *
 * Usage: node scripts/fetch-moc.mjs [--quality 88]
 * Writes src/assets/data/imagery/moc-my25/<date>.webp and index.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { CACHE, ROOT, arg, cachedFile, fetchBuf, marsYear, upsertImagery } from './lib/util.mjs';
import { solarLongitude } from '../src/app/core/utils/mars-clock.ts';

const SUB = 'm23';
const MONTH = '2001-01';
const ID = 'moc-my25';
const BASE = 'https://lweb.cfa.harvard.edu/atmosphere/MARS/moc';
const OUT = path.join(ROOT, 'src/assets/data/imagery', ID);
const QUALITY = Number(arg('quality', 88));
const W = 1440;
const H = 720;
const STEP = 0.25;
const MIN_DN = 5;
const RAD = Math.PI / 180;

const tar = await cachedFile(path.join(CACHE, 'moc', `${SUB}.tar`), () => fetchBuf(`${BASE}/${SUB}.tar`, { timeoutMs: 600_000 }));
const lsText = (await cachedFile(path.join(CACHE, 'moc', `ls_${SUB}.txt`), () => fetchBuf(`${BASE}/Ls_mdgm/ls_${SUB}`))).toString();
const lsList = lsText.trim().split(/\s+/).map(Number);

/** Members of the (untrusted) tar held in memory: nothing is extracted to disk. */
const members = new Map();
for (let o = 0; o + 512 <= tar.length; ) {
  const name = tar.toString('latin1', o, o + 100).replace(/\0.*$/s, '');
  if (!name) break;
  const size = parseInt(tar.toString('latin1', o + 124, o + 136), 8) || 0;
  members.set(name, tar.subarray(o + 512, o + 512 + size));
  o += 512 + Math.ceil(size / 512) * 512;
}

async function load(day, part, width, height) {
  const name = `${SUB}/${part}/${SUB}_day${day}_${part}.png`;
  const buf = members.get(name);
  if (!buf) return null;
  const { data, info } = await sharp(buf).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== width || info.height !== height) {
    // m23 day 31: the archive's north map is not a polar map (wrong size); leave that area empty
    console.warn(`  ${name}: ${info.width}x${info.height} instead of ${width}x${height}, not used`);
    return null;
  }
  return data;
}
const valid = (d, j) => d[j] > MIN_DN && d[j + 2] > MIN_DN;

/** Area average of the valid 0.1 deg samples inside one 0.25 deg cell; null when under half of the cell is valid. */
function equatorial(d, lat, lon) {
  const acc = [0, 0, 0];
  let n = 0;
  let all = 0;
  const x0 = Math.ceil((lon - STEP / 2 + 180) * 10 - 1e-6);
  const y0 = Math.ceil((60 - lat - STEP / 2) * 10 - 1e-6);
  for (let y = y0; y < (60 - lat + STEP / 2) * 10 - 1e-6; y++) {
    if (y < 0 || y > 1200) continue;
    for (let x = x0; x < (lon + STEP / 2 + 180) * 10 - 1e-6; x++) {
      const j = (y * 3600 + ((x % 3600) + 3600) % 3600) * 3;
      all++;
      if (!valid(d, j)) continue;
      n++;
      for (let c = 0; c < 3; c++) acc[c] += d[j + c];
    }
  }
  return n && n >= all / 2 ? acc.map(v => v / n) : null;
}

function polar(d, lat, lon) {
  const north = lat > 0;
  const r = (450 * Math.tan(((90 - Math.abs(lat)) * RAD) / 2)) / Math.tan((45 * RAD) / 2);
  const th = north ? lon * RAD : (180 - lon) * RAD; // 0 = towards the bottom of the image
  const x = 450 + r * Math.sin(th);
  const y = 450 + r * Math.cos(th);
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  if (x0 < 0 || y0 < 0 || x0 >= 900 || y0 >= 900) return null;
  const tx = x - x0;
  const ty = y - y0;
  const acc = [0, 0, 0];
  for (const [dx, dy, w] of [[0, 0, (1 - tx) * (1 - ty)], [1, 0, tx * (1 - ty)], [0, 1, (1 - tx) * ty], [1, 1, tx * ty]]) {
    const j = ((y0 + dy) * 901 + x0 + dx) * 3;
    if (!valid(d, j)) return null;
    for (let c = 0; c < 3; c++) acc[c] += w * d[j + c];
  }
  return acc;
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const frames = [];
let total = 0;
let lsDiff = 0;
for (let day = 1; day <= lsList.length; day++) {
  const date = `${MONTH}-${String(day).padStart(2, '0')}`;
  const [eq, no, so] = await Promise.all([load(day, 'equat', 3600, 1201), load(day, 'north', 901, 901), load(day, 'south', 901, 901)]);
  if (!eq) {
    console.log(`  ${date}: no map, skipped`);
    continue;
  }
  const out = Buffer.alloc(W * H * 4);
  let seen = 0;
  for (let row = 0; row < H; row++) {
    const lat = 90 - (row + 0.5) * STEP;
    const cap = lat > 60 ? no : lat < -60 ? so : null;
    for (let col = 0; col < W; col++) {
      const lon = -180 + (col + 0.5) * STEP;
      const v = Math.abs(lat) < 60 ? equatorial(eq, lat, lon) : cap ? polar(cap, lat, lon) : null;
      if (!v) continue;
      const k = (row * W + col) * 4;
      for (let c = 0; c < 3; c++) out[k + c] = Math.round(v[c]);
      out[k + 3] = 255;
      seen++;
    }
  }
  const ls = lsList[day - 1];
  lsDiff = Math.max(lsDiff, Math.abs(solarLongitude(Date.parse(`${date}T12:00:00Z`)) - ls));
  const file = `${date}.webp`;
  const buf = await sharp(out, { raw: { width: W, height: H, channels: 4 } }).webp({ quality: QUALITY, alphaQuality: 100, effort: 6 }).toBuffer();
  fs.writeFileSync(path.join(OUT, file), buf);
  total += buf.length;
  frames.push({ date, ls: Math.round(ls * 10) / 10, my: marsYear(date, ls), file, coverage: Math.round((seen / (W * H)) * 1000) / 1000 });
  console.log(date, ls, frames.at(-1).coverage, `${(buf.length / 1024).toFixed(0)} kB`);
}
console.log(`Ls check, Ls_mdgm against mars-clock.ts at 12:00 UTC: max difference ${lsDiff.toFixed(3)} deg`);
if (lsDiff > 0.4) throw new Error('the day numbers do not match the assumed dates');

const index = {
  id: ID,
  title: 'MGS MOC · daily global maps · Jan 2001',
  source: 'moc',
  generated: new Date().toISOString(),
  width: W,
  height: H,
  lonWest: -180,
  latNorth: 90,
  rowOrder: 'north-first',
  format: 'webp',
  credit: 'H. Wang and A. P. Ingersoll, MGS MOC Mars Daily Global Maps (NASA/JPL/MSSS images)',
  license: 'CC0 1.0',
  doi: '10.7910/DVN/WWRT1V',
  stretch: "the authors' red/blue stretch, green = 1/3 red + 2/3 blue; display imagery, not a measurement",
  frames
};
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index, null, 1));
upsertImagery('moc-my25', index, { group: 'archive', compare: true, sameDaysOnly: true });
console.log(`${frames.length} days, ${(total / 1e6).toFixed(2)} MB`);
