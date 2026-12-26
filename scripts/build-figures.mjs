#!/usr/bin/env node
/**
 * Data rasters of the landing page figures, made from the shipped datasets (src/assets/data). Only the data are
 * rasterised; axes, labels and colour bars are drawn by the page. Writes src/assets/figures/*.webp and
 * src/app/core/constants/figures-data.ts. Usage: npm run build:figures
 *
 *  seasonal-cycle: MARCI MY36 water-ice optical depth, zonal mean, 1 deg latitude x 1 deg Ls. Mean of the observed
 *    cells of all daily maps in the bin. Cells with estimated surface ice are excluded (bright ice is retrieved as
 *    cloud), latitudes poleward of 80 deg are blank (residual caps), and so is any bin in which fewer than a quarter
 *    of the longitudes were observed.
 *  day-*: one day seen by EXI, IUVS (index and colour picture) and MCS, on the same equirectangular grid.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import sharp from 'sharp';

const DATA = 'src/assets/data';
const OUT = 'src/assets/figures';
const DAY = '2025-11-13';
const W = 720, H = 360, N = W * H;

/** Viridis, sampled at equal steps (perceptually even, readable on the dark page). */
const STOPS = ['#440154', '#482878', '#3e4989', '#31688e', '#26828e', '#1f9e89', '#35b779', '#6ece58', '#b5de2b', '#fde725'];
const RGB = STOPS.map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
function paint(rgba, i, t) {
  const x = Math.max(0, Math.min(1, t)) * (RGB.length - 1);
  const k = Math.min(RGB.length - 2, Math.floor(x));
  for (let c = 0; c < 3; c++) rgba[4 * i + c] = Math.round(RGB[k][c] + (RGB[k + 1][c] - RGB[k][c]) * (x - k));
  rgba[4 * i + 3] = 255;
}

const json = f => JSON.parse(fs.readFileSync(f, 'utf8'));
function dataset(id) {
  const dir = path.join(DATA, 'datasets', id);
  const meta = json(path.join(dir, 'meta.json'));
  const chunks = new Map();
  const np = meta.encoding.planes.length;
  const plane = (frame, name) => {
    if (!chunks.has(frame.chunk)) chunks.set(frame.chunk, zlib.gunzipSync(fs.readFileSync(path.join(dir, meta.chunks[frame.chunk].file))));
    const at = (frame.slot * np + meta.encoding.planes.indexOf(name)) * N;
    return chunks.get(frame.chunk).subarray(at, at + N);
  };
  return { meta, plane };
}
const save = (name, rgba, width, height) =>
  sharp(rgba, { raw: { width, height, channels: 4 } }).webp({ lossless: true, effort: 6 }).toFile(path.join(OUT, `${name}.webp`));

fs.mkdirSync(OUT, { recursive: true });

// ---------------------------------------------------------------- seasonal cycle
const LS_BINS = 360, LAT_BINS = 180, MAX_LAT = 80, MIN_LONS = W / 4, TAU_MAX = 0.4;
const marci = dataset('marci-my36');
const byLs = Array.from({ length: LS_BINS }, () => []);
for (const f of marci.meta.frames) byLs[Math.min(LS_BINS - 1, Math.floor(f.ls))].push(f);
const cycle = Buffer.alloc(LS_BINS * LAT_BINS * 4);
const values = new Float64Array(LS_BINS * LAT_BINS).fill(NaN);
byLs.forEach((frames, x) => {
  const planes = frames.map(f => [marci.plane(f, 'value'), marci.plane(f, 'cap')]);
  for (let y = 0; y < LAT_BINS; y++) {
    if (Math.abs(89.5 - y) > MAX_LAT) continue;
    let sum = 0, n = 0;
    const lons = new Uint8Array(W);
    for (const [v, cap] of planes)
      for (let row = 2 * y; row < 2 * y + 2; row++)
        for (let col = 0; col < W; col++) {
          const i = row * W + col;
          if (v[i] === 255 || cap[i] > 0) continue;
          sum += v[i] * marci.meta.encoding.scale;
          n++;
          lons[col] = 1;
        }
    if (lons.reduce((a, b) => a + b, 0) < MIN_LONS) continue;
    values[y * LS_BINS + x] = sum / n;
    paint(cycle, y * LS_BINS + x, sum / n / TAU_MAX);
  }
});
await save('seasonal-cycle', cycle, LS_BINS, LAT_BINS);

/** Earth date of the MY36 map nearest to each labelled Ls. */
const lsTicks = [0, 90, 180, 270, 360].map(ls => ({
  ls,
  date: marci.meta.frames.reduce((a, f) => (Math.abs(f.ls - ls) < Math.abs(a.ls - ls) ? f : a)).date.slice(0, 10)
}));

// Printed for checking the text against the figure
const mean = (latFrom, latTo, lsFrom, lsTo) => {
  let s = 0, n = 0;
  for (let y = 90 - latTo; y < 90 - latFrom; y++)
    for (let x = lsFrom; x < lsTo; x++) if (Number.isFinite(values[y * LS_BINS + x])) { s += values[y * LS_BINS + x]; n++; }
  return n ? (s / n).toFixed(3) : '-';
};
for (let ls = 0; ls < 360; ls += 10) console.log(`Ls ${ls}-${ls + 10}: 10S-30N ${mean(-10, 30, ls, ls + 10)}  55-70N ${mean(55, 70, ls, ls + 10)}  55-70S ${mean(-70, -55, ls, ls + 10)}`);

// ---------------------------------------------------------------- one day, three instruments
function dayPanel(id, name, max) {
  const d = dataset(id);
  const frame = d.meta.frames.find(f => f.date.startsWith(DAY));
  const v = d.plane(frame, 'value');
  const rgba = Buffer.alloc(N * 4);
  for (let i = 0; i < N; i++) if (v[i] !== 255) paint(rgba, i, (v[i] * d.meta.encoding.scale) / max);
  return save(name, rgba, W, H).then(() => ({ max, coverage: frame.coverage, ls: frame.ls }));
}
const exi = await dayPanel('exi-2025', 'day-exi', 0.5);
const iuvs = await dayPanel('iuvs-2025', 'day-iuvs', 0.5);
const mcs = await dayPanel('mcs-2025', 'day-mcs', 0.04);
const colour = json(path.join(DATA, 'imagery/iuvs-color/index.json')).frames.find(f => f.date === DAY);
await sharp(path.join(DATA, 'imagery/iuvs-color', colour.file)).resize(W, H).webp({ quality: 88, alphaQuality: 100 }).toFile(path.join(OUT, 'day-iuvs-colour.webp'));

fs.writeFileSync('src/app/core/constants/figures-data.ts', `// Written by scripts/build-figures.mjs (npm run build:figures). Do not edit.
export const COLOUR_SCALE = 'linear-gradient(90deg, ${STOPS.join(', ')})';
export const CYCLE = ${JSON.stringify({ max: TAU_MAX, maxLat: MAX_LAT, minLongitudeShare: MIN_LONS / W, lsTicks })} as const;
export const DAY_PANELS = ${JSON.stringify({ date: DAY, ls: exi.ls, indexMax: exi.max, mcsMax: mcs.max, coverage: { exi: exi.coverage, iuvs: iuvs.coverage, colour: colour.coverage, mcs: mcs.coverage } })} as const;
`);
for (const f of fs.readdirSync(OUT)) console.log(f, fs.statSync(path.join(OUT, f)).size);
