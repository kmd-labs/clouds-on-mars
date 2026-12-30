#!/usr/bin/env node
/**
 * Winds for the wind layer: OpenMARS, a reanalysis (a Mars general circulation model into which Mars Climate
 * Sounder temperatures and dust columns are assimilated), Mars Year 33, at the season of each day the app shows.
 *
 *   Citation: Holmes, J. A., Lewis, S. R., Patel, M. R. (2020). OpenMARS: A global record of martian weather from
 *             1999 to 2015. Planetary and Space Science 188, 104962. https://doi.org/10.1016/j.pss.2020.104962
 *   Dataset:  Holmes, J., Streeter, P., Lewis, S., Patel, M., Rajendran, K. (2023). OpenMARS continuous MY28-35
 *             standard database. The Open University. https://doi.org/10.21954/ou.rd.24573205.v3  (CC BY 4.0)
 *             netCDF-4, 5 x 5 deg, 35 sigma levels, output every 2 Mars hours, 30 sols (407 MB) per file.
 *
 * WHAT THIS IS NOT: no public reanalysis covers late 2025 (Mars Year 38). The wind of a shown day is the wind of
 * the sol of Mars Year 33 (2016) nearest to it in solar longitude (Ls), i.e. the same season of another year. It
 * is not a measurement and not a reconstruction of that day; the app says so next to the legend.
 *
 * Why Mars Year 33: the season is Ls 148-195 (1 Oct - 25 Dec 2025). According to the dataset's coverage file
 * (MCS_ret_coverage.nc) MY33 has MCS observations in every 2-sol bin of that span and no large dust storm in it.
 * MY35, the most recent year offered, has two gaps there (about Ls 154-157 and 184-187, 12 sols in all); MY34 has
 * the 2018 global dust storm.
 *
 * What is extracted (u = eastward wind, v = northward wind, m/s), as the mean over the 12 outputs of the sol:
 *   sfc  the LOWEST MODEL LEVEL (the largest sigma; its height, a few metres, is computed below),
 *   cld  25 km ABOVE THE LOCAL GROUND: for every output and column the level heights are integrated upward with
 *        the hypsometric equation, dz = (R T / g) ln(sigma_lower / sigma_upper) (T = mean of the two levels), and
 *        u, v are interpolated linearly in height between the two levels around 25 km.
 * Regridding: the 5 x 5 deg grid is resampled (bilinear, longitude periodic) to 3 x 3 deg NODES: lon -180..177
 * (120), lat -90..90 (61). Latitudes poleward of the outermost model row (87.5 deg) copy the row at +-87 deg.
 *
 * How different another year is: the same sols are also taken from Mars Year 29 (one file, Ls 166-183, the middle
 * of the span) and compared node by node (area weighted); the numbers are printed and written to index.json.
 *
 * Output src/assets/data/wind-openmars/:
 *   index.json      { source, citation, licence, days[{date, ls, sol, windLs}], chunk, grid, levels, compare, ... }
 *   chunk-NN.bin.gz int8, gzip, `chunk` consecutive days each. Order [day][level sfc, cld][u, v][lat S to N][lon];
 *                   value = round(m/s / scale): sfc scale 0.25 m/s (+-31.75), cld scale 1.25 m/s (+-158.75).
 *
 * Usage: node scripts/fetch-openmars-wind.mjs [--no-download]    (Node >= 22.18; needs the devDependency h5wasm)
 *        Downloads about 1.6 GB from figshare into scripts/.cache/openmars/dl (checked against the published MD5).
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import h5wasm from 'h5wasm/node';
import { CACHE, ROOT, dayRange, flag } from './lib/util.mjs';
import { marsClock } from '../src/app/core/utils/mars-clock.ts';

const DIR = path.join(CACHE, 'openmars', 'dl');
const OUT = path.join(ROOT, 'src', 'assets', 'data', 'wind-openmars');

const YEAR = 33;
const COMPARE_YEAR = 29;
/** First and last day of the app's 2025 datasets (datasets/index.json and imagery/index.json). */
const FROM = '2025-10-01';
const TO = '2025-12-25';
/** [figshare file id, name, MD5] */
const FILES = [
  [49963185, 'openmars_my33_ls147_my33_ls164.nc', '5174260805c026f01c6e3ad45b57b760'],
  [49963155, 'openmars_my33_ls164_my33_ls181.nc', 'd5f35986073f861f628378abd5d61b0b'],
  [49963131, 'openmars_my33_ls181_my33_ls198.nc', '7df83c17e6cb28b5b32a2ae000f811fd']
];
const COMPARE_FILES = [[49962864, 'openmars_my29_ls166_my29_ls183.nc', '91af7f27006c5ecfcb72b850d8aacb1e']];

const CHUNK = 8;
const STEP = 3;
const NLON = 360 / STEP;
const NLAT = 180 / STEP + 1;
const N = NLAT * NLON;
const CLOUD_ALT_M = 25000;
const LEVELS = ['sfc', 'cld'];
const SCALE = { sfc: 0.25, cld: 1.25 };
const R_GAS = 191.8; // J/kg/K, CO2 atmosphere
const G = 3.72;
const DEG = Math.PI / 180;

const md5 = async file => {
  const h = crypto.createHash('md5');
  for await (const c of fs.createReadStream(file)) h.update(c);
  return h.digest('hex');
};

async function download([id, name, sum]) {
  const file = path.join(DIR, name);
  if (!fs.existsSync(file)) {
    if (flag('no-download')) throw new Error(`${file} is missing`);
    console.log(`downloading ${name} (407 MB)`);
    const r = await fetch(`https://ndownloader.figshare.com/files/${id}`, { headers: { 'User-Agent': 'mars-clouds-pipeline' } });
    if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
    await pipeline(Readable.fromWeb(r.body), fs.createWriteStream(`${file}.part`));
    fs.renameSync(`${file}.part`, file);
  }
  if ((await md5(file)) !== sum) throw new Error(`${file}: MD5 does not match the published one, delete it and run again`);
  return file;
}

/** Every whole sol of one file: its number (sols since MY24 Ls 0, as in the files), mean Ls and first record. */
function solsOf(file) {
  const f = new h5wasm.File(file, 'r');
  const time = Array.from(f.get('time').value, Number);
  const ls = Array.from(f.get('Ls').value, Number);
  const sols = [];
  // Outputs run from 02:00 to 24:00 of each sol; the small offset keeps the 24:00 one (float32) with its sol
  const solOf = t => Math.ceil(t - 0.01) - 1;
  for (let i = 0; i + 12 <= time.length; i += 12) {
    if (solOf(time[i]) !== solOf(time[i + 11])) throw new Error(`${file}: record ${i} does not start a sol`);
    sols.push({ file, first: i, sol: solOf(time[i]), ls: ls.slice(i, i + 12).reduce((s, x) => s + x, 0) / 12 });
  }
  f.close();
  return sols;
}

const nearest = (sols, ls) => sols.reduce((best, s) => (Math.abs(s.ls - ls) < Math.abs(best.ls - ls) ? s : best));

const open = new Map();
const h5 = file => open.get(file) ?? open.set(file, new h5wasm.File(file, 'r')).get(file);

/** Sum and count of the lowest level's height (m), for the number quoted in index.json. */
let dzSum = 0;
let dzN = 0;

/** Sol-mean u, v of both levels on the model grid: { lat, lon, sfc: [u, v], cld: [u, v] }. */
function solMean({ file, first }) {
  const f = h5(file);
  const lat = Array.from(f.get('lat').value, Number);
  const lon = Array.from(f.get('lon').value, Number);
  const sigma = Array.from(f.get('lev').value, Number);
  const nLev = sigma.length;
  const nc = lat.length * lon.length;
  if (!(sigma[0] > sigma[1])) throw new Error('levels are expected from the ground up');
  const range = [[first, first + 12], [], [], []];
  const T = f.get('temp').slice(range);
  const U = f.get('u').slice(range);
  const V = f.get('v').slice(range);
  const out = { lat, lon, sfc: [new Float64Array(nc), new Float64Array(nc)], cld: [new Float64Array(nc), new Float64Array(nc)] };
  for (let t = 0; t < 12; t++) {
    for (let c = 0; c < nc; c++) {
      const at = k => (t * nLev + k) * nc + c;
      out.sfc[0][c] += U[at(0)] / 12;
      out.sfc[1][c] += V[at(0)] / 12;
      const z0 = ((R_GAS * T[at(0)]) / G) * Math.log(1 / sigma[0]);
      dzSum += z0;
      dzN++;
      let z = z0;
      let k = 1;
      let prev = z0;
      for (; k < nLev; k++) {
        prev = z;
        z += ((R_GAS * 0.5 * (T[at(k - 1)] + T[at(k)])) / G) * Math.log(sigma[k - 1] / sigma[k]);
        if (z >= CLOUD_ALT_M) break;
      }
      if (k === nLev || !Number.isFinite(z)) throw new Error('a column does not reach 25 km');
      const w = (CLOUD_ALT_M - prev) / (z - prev);
      out.cld[0][c] += (U[at(k - 1)] + (U[at(k)] - U[at(k - 1)]) * w) / 12;
      out.cld[1][c] += (V[at(k - 1)] + (V[at(k)] - V[at(k - 1)]) * w) / 12;
    }
  }
  return out;
}

/** Bilinear from the model grid (lat from north to south) to the 3-degree nodes. */
function toNodes(mean, lat, lon) {
  const nlon = lon.length;
  const nlat = lat.length;
  const grid = new Float32Array(N);
  for (let j = 0; j < NLAT; j++) {
    const la = Math.max(-87, Math.min(87, -90 + j * STEP));
    let j0 = 0;
    while (j0 < nlat - 2 && lat[j0 + 1] > la) j0++;
    const tj = Math.max(0, Math.min(1, (lat[j0] - la) / (lat[j0] - lat[j0 + 1])));
    for (let i = 0; i < NLON; i++) {
      const x = (((-180 + i * STEP - lon[0]) % 360) + 360) % 360 / (360 / nlon);
      const i0 = Math.floor(x) % nlon;
      const i1 = (i0 + 1) % nlon;
      const ti = x - Math.floor(x);
      const at = (jj, ii) => mean[jj * nlon + ii];
      grid[j * NLON + i] = at(j0, i0) * (1 - ti) * (1 - tj) + at(j0, i1) * ti * (1 - tj) + at(j0 + 1, i0) * (1 - ti) * tj + at(j0 + 1, i1) * ti * tj;
    }
  }
  return grid;
}

const nodeCache = new Map();
/** { sfc: [u, v], cld: [u, v] } on the nodes for one sol. */
function nodesOf(sol) {
  const key = `${sol.file}#${sol.first}`;
  let r = nodeCache.get(key);
  if (!r) {
    const m = solMean(sol);
    r = Object.fromEntries(LEVELS.map(l => [l, m[l].map(a => toNodes(a, m.lat, m.lon))]));
    nodeCache.set(key, r);
  }
  return r;
}

const pct = (a, p) => [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) * p)];

/** Area-weighted median of `values` (weights cos(latitude) of the node's row). */
function weightedMedian(pairs) {
  pairs.sort((a, b) => a[0] - b[0]);
  const total = pairs.reduce((s, p) => s + p[1], 0);
  let acc = 0;
  for (const [v, w] of pairs) if ((acc += w) >= total / 2) return v;
  return NaN;
}

await h5wasm.ready;
fs.mkdirSync(DIR, { recursive: true });
const files = [];
for (const f of FILES) files.push(await download(f));
const compareFiles = [];
for (const f of COMPARE_FILES) compareFiles.push(await download(f));

const sols = files.flatMap(solsOf);
const otherSols = compareFiles.flatMap(solsOf);
console.log(`MY${YEAR}: ${sols.length} sols, Ls ${sols[0].ls.toFixed(2)}..${sols.at(-1).ls.toFixed(2)}`);

const days = dayRange(FROM, TO).map(date => {
  const ls = marsClock(Date.parse(`${date}T12:00:00Z`)).ls;
  const sol = nearest(sols, ls);
  if (Math.abs(sol.ls - ls) > 0.5) throw new Error(`${date}: no sol near Ls ${ls.toFixed(2)}`);
  return { date, ls, pick: sol };
});

const fields = days.map(d => {
  process.stdout.write(`\r  ${d.date}`);
  return nodesOf(d.pick);
});
process.stdout.write('\n');
const lowestM = dzSum / dzN;

// ---- the same season in another year, over the sols of the comparison file
const compare = { year: COMPARE_YEAR, ls: [0, 0], days: 0, sfc: null, cld: null };
{
  const lo = otherSols[0].ls;
  const hi = otherSols.at(-1).ls;
  const used = days.map((d, i) => [d, i]).filter(([d]) => d.ls >= lo && d.ls <= hi);
  compare.ls = [Math.round(used[0][0].ls), Math.round(used.at(-1)[0].ls)];
  compare.days = used.length;
  for (const l of LEVELS) {
    const diff = [];
    const angle = [];
    const speed = [];
    let within = 0;
    let total = 0;
    for (const [d, i] of used) {
      const [u, v] = fields[i][l];
      const [ou, ov] = nodesOf(nearest(otherSols, d.ls))[l];
      for (let j = 0; j < NLAT; j++) {
        const w = Math.cos((-90 + j * STEP) * DEG);
        if (w < 1e-6) continue;
        for (let k = j * NLON; k < (j + 1) * NLON; k++) {
          diff.push([Math.hypot(u[k] - ou[k], v[k] - ov[k]), w]);
          speed.push([Math.hypot(u[k], v[k]), w]);
          const a = Math.abs(Math.atan2(u[k] * ov[k] - v[k] * ou[k], u[k] * ou[k] + v[k] * ov[k])) / DEG;
          angle.push([a, w]);
          total += w;
          if (a <= 45) within += w;
        }
      }
    }
    compare[l] = {
      medianDiffMs: +weightedMedian(diff).toFixed(2),
      medianSpeedMs: +weightedMedian(speed).toFixed(2),
      medianAngleDeg: +weightedMedian(angle).toFixed(1),
      within45Pct: Math.round((100 * within) / total)
    };
  }
}

// ---- quantise, write
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const speeds = { sfc: [], cld: [] };
let clipped = 0;
let bytes = 0;
const dayBytes = LEVELS.length * 2 * N;
for (let c = 0; c * CHUNK < days.length; c++) {
  const part = fields.slice(c * CHUNK, (c + 1) * CHUNK);
  const bin = new Int8Array(part.length * dayBytes);
  let o = 0;
  for (const f of part) {
    for (const l of LEVELS) {
      for (const g of f[l]) {
        for (let k = 0; k < N; k++) {
          const q = Math.round(g[k] / SCALE[l]);
          if (Math.abs(q) > 127) clipped++;
          bin[o++] = Math.max(-127, Math.min(127, q));
        }
      }
      for (let k = 0; k < N; k++) speeds[l].push(Math.hypot(f[l][0][k], f[l][1][k]));
    }
  }
  const gz = zlib.gzipSync(Buffer.from(bin.buffer), { level: 9 });
  bytes += gz.length;
  fs.writeFileSync(path.join(OUT, `chunk-${String(c).padStart(2, '0')}.bin.gz`), gz);
}
const roundUp = (x, step) => Math.ceil(x / step) * step;
const vmax = { sfc: Math.max(10, roundUp(pct(speeds.sfc, 0.98), 5)), cld: Math.max(40, roundUp(pct(speeds.cld, 0.98), 10)) };

const index = {
  source: `OpenMARS reanalysis, Mars Year ${YEAR}: the sol nearest in Ls to each day (same season, another year; not measured on that day)`,
  citation:
    'Holmes, J. A., Lewis, S. R., Patel, M. R. (2020), Planet. Space Sci. 188, 104962, https://doi.org/10.1016/j.pss.2020.104962. Data: Holmes, J., Streeter, P., Lewis, S., Patel, M., Rajendran, K. (2023), OpenMARS continuous MY28-35 standard database, https://doi.org/10.21954/ou.rd.24573205.v3',
  licence: 'CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ (derived: sol means, two heights, regridded, quantised)',
  files: FILES.map(f => f[1]),
  year: YEAR,
  variables: 'u (eastward wind), v (northward wind), m/s, mean of the 12 two-hourly outputs of a sol',
  levels: {
    sfc: { scale: SCALE.sfc, vmax: vmax.sfc, what: `lowest model level, about ${lowestM.toFixed(1)} m above the ground (global mean)` },
    cld: { scale: SCALE.cld, vmax: vmax.cld, what: '25 km above the local ground (hydrostatic heights from temperature and sigma, linear in height between levels)' }
  },
  grid: { nLon: NLON, nLat: NLAT, lon0: -180, lat0: -90, step: STEP },
  compare,
  order: 'per chunk: day, level (sfc, cld), component (u east, v north), lat (south to north), lon (-180 to 177), int8, value = round(m/s / scale)',
  chunk: CHUNK,
  days: days.map(d => ({ date: d.date, ls: +d.ls.toFixed(2), sol: d.pick.sol, windLs: +d.pick.ls.toFixed(2) }))
};
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index) + '\n');

console.log(`lowest level: ${lowestM.toFixed(2)} m; 98th percentile speed sfc ${pct(speeds.sfc, 0.98).toFixed(1)}, cld ${pct(speeds.cld, 0.98).toFixed(1)} m/s; legend tops ${vmax.sfc} / ${vmax.cld}; clipped ${clipped}`);
console.log('compare', JSON.stringify(compare));
console.log(`wrote ${days.length} days, ${(bytes / 1e6).toFixed(2)} MB in ${Math.ceil(days.length / CHUNK)} chunks, ${OUT}`);
