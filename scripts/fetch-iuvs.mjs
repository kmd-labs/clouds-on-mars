#!/usr/bin/env node
/**
 * MAVEN IUVS apoapse disk scans (mid-UV) -> daily gridded UV cloud index, for the last month of the mission
 * (contact was lost on 2025-12-06; the last science data are from 2025-12-05).
 *
 * Source: PDS Atmospheres, iuvs_calibrated_bundle/l1b/disk/YYYY/MM/, files
 * mvn_iuv_l1b_apoapse-orbitNNNNN-muv_<time>_v13_r01.fits (uncompressed). Each orbit's apoapse is a set of
 * scan swaths; a swath is a cube [20 spectral x 50 slit pixels x N integrations] in kR, with per-pixel
 * geometry in the PixelGeometry table: PIXEL_CORNER_LAT/LON [5 x 50] (corners 0-3, centre 4; Fortran
 * order, corner fastest), PIXEL_SOLAR_ZENITH_ANGLE and PIXEL_EMISSION_ANGLE [50].
 *
 * Cloud index: mean radiance over 280-315 nm (water ice is bright there and ozone absorbs weakly), divided by
 * a smooth Minnaert-type model of the orbit's surface brightness, log rad = a + k log cos(SZA) + m log cos(EMA),
 * fitted by least squares over |lat| < 50 with two passes rejecting bright (cloudy) pixels. 1 = typical
 * surface; clouds reach 1.3+. (Geometry bins, as used for EXI, left concentric steps in these coarser scans.)
 * Each pixel fills the grid cells inside its corners.
 *
 * Volume: ~300 MB of science swaths per day, so by default only ORBITS_PER_DAY orbits are used, spread over
 * the day (different sub-spacecraft longitudes). Writes day planes to scripts/.cache/planes/iuvs/ (field `uv`).
 * Usage: node scripts/fetch-iuvs.mjs --from 2025-11-06 --to 2025-12-05 [--orbits 2]
 */
import fs from 'node:fs';
import path from 'node:path';
import { CACHE, arg, cachedFile, dayRange, fetchBuf, marsYear, pool } from './lib/util.mjs';
import { readFits, hdu, bintable } from './lib/fits.mjs';
import { N, STEP, cellOf, hasDayPlanes, writeDayPlanes } from './lib/grid.mjs';

const BASE = 'https://atmos.nmsu.edu/PDS/data/PDS4/MAVEN/iuvs_calibrated_bundle/l1b/disk';
const FROM = arg('from', '2025-11-06');
const TO = arg('to', '2025-12-05');
const ORBITS_PER_DAY = Number(arg('orbits', 2));
const MIN_SWATH_BYTES = 1_000_000; // single-integration files (~0.3 MB) are not disk scans
const BAND = [280, 315]; // nm
const MAX_SZA = 75;
const MAX_EMA = 70;
const MAX_FOOTPRINT_CELLS = 64;
const SPEC = 20;
const SLIT = 50;

/** Parse one month's listing: [{ orbit, time, name, bytes }] for the large MUV swaths. */
async function listMonth(ym) {
  const html = (await fetchBuf(`${BASE}/${ym.slice(0, 4)}/${ym.slice(4, 6)}/`)).toString();
  const re = /<a href="(mvn_iuv_l1b_apoapse-orbit(\d+)-muv_(\d{8}T\d{6})_v\d+_r\d+\.fits)">[^<]*<\/a><\/td><td align="right">[^<]*<\/td><td align="right">\s*([\d.]+)([KMG]?)/g;
  const out = [];
  for (const m of html.matchAll(re)) {
    const mult = { K: 1e3, M: 1e6, G: 1e9, '': 1 }[m[5]];
    out.push({ name: m[1], orbit: Number(m[2]), time: m[3], bytes: Number(m[4]) * mult });
  }
  return out.filter(f => f.bytes >= MIN_SWATH_BYTES);
}


/** All valid pixels of one swath: { lat, lon, mus, mue, rad, corners } with lat/lon of the 4 corners. */
function readSwath(buf) {
  const hd = readFits(buf);
  const prim = hd[0];
  const [ns, nj, ni] = prim.dims;
  if (ns !== SPEC || nj !== SLIT) return { pixels: [], ls: NaN };
  const cube = prim.buf;
  const o = prim.dataOffset;
  const obs = bintable(hdu(hd, 'Observation'));
  const wl = obs.column('WAVELENGTH');
  const bands = [];
  for (let s = 0; s < SPEC; s++) {
    const w = wl.get(0, 25 * SPEC + s);
    if (w >= BAND[0] && w <= BAND[1]) bands.push(s);
  }
  const geo = bintable(hdu(hd, 'PixelGeometry'));
  const lat = geo.column('PIXEL_CORNER_LAT');
  const lon = geo.column('PIXEL_CORNER_LON');
  const sza = geo.column('PIXEL_SOLAR_ZENITH_ANGLE');
  const ema = geo.column('PIXEL_EMISSION_ANGLE');
  const pixels = [];
  for (let i = 0; i < ni; i++) {
    for (let j = 0; j < nj; j++) {
      const z = sza.get(i, j);
      const e = ema.get(i, j);
      if (!(z < MAX_SZA && e < MAX_EMA)) continue;
      const cLat = lat.get(i, 4 + 5 * j);
      const cLon = lon.get(i, 4 + 5 * j);
      if (!Number.isFinite(cLat) || !Number.isFinite(cLon)) continue;
      let sum = 0;
      for (const s of bands) sum += cube.readFloatBE(o + ((i * nj + j) * ns + s) * 4);
      const rad = sum / bands.length;
      if (!(rad > 0)) continue;
      const corners = [];
      for (let c = 0; c < 4; c++) corners.push([lat.get(i, c + 5 * j), lon.get(i, c + 5 * j)]);
      pixels.push({ lat: cLat, lon: cLon, mus: Math.cos((z * Math.PI) / 180), mue: Math.cos((e * Math.PI) / 180), rad, corners });
    }
  }
  return { pixels, ls: obs.column('SOLAR_LONGITUDE').get(0) };
}

/** Grid cells covered by a pixel footprint (its corners' bounding box, capped at 3 deg). */
function footprintCells(p) {
  let la0 = 90, la1 = -90, lo0 = Infinity, lo1 = -Infinity;
  for (const [la, lo] of p.corners) {
    if (!Number.isFinite(la) || !Number.isFinite(lo)) return [cellOf(p.lat, p.lon)];
    let l = lo - p.lon;
    l = ((l + 540) % 360) - 180; // unwrap around the centre
    la0 = Math.min(la0, la); la1 = Math.max(la1, la);
    lo0 = Math.min(lo0, p.lon + l); lo1 = Math.max(lo1, p.lon + l);
  }
  // Oversized footprints (limb, poles) and boxes with too many cells fall back to the centre cell
  const nCells = ((la1 - la0) / STEP + 1) * ((lo1 - lo0) / STEP + 1);
  if (la1 - la0 > 3 || lo1 - lo0 > 12 || nCells > MAX_FOOTPRINT_CELLS) return [cellOf(p.lat, p.lon)];
  // Every grid-cell centre inside the footprint's lat/lon box
  const cells = [];
  for (let la = (Math.floor(la0 / STEP) + 0.5) * STEP; la <= la1; la += STEP) {
    if (la < la0) continue;
    for (let lo = (Math.floor(lo0 / STEP) + 0.5) * STEP; lo <= lo1; lo += STEP) {
      if (lo < lo0) continue;
      const c = cellOf(la, lo);
      if (c >= 0) cells.push(c);
    }
  }
  return cells.length ? cells : [cellOf(p.lat, p.lon)];
}

/** Least-squares fit of log rad = a + k log mus + m log mue (3x3 normal equations). */
function fitMinnaert(pts) {
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const B = [0, 0, 0];
  for (const p of pts) {
    const x = [1, Math.log(p.mus), Math.log(p.mue)];
    const y = Math.log(p.rad);
    for (let r = 0; r < 3; r++) {
      B[r] += x[r] * y;
      for (let c = 0; c < 3; c++) A[r][c] += x[r] * x[c];
    }
  }
  // Gaussian elimination
  for (let i = 0; i < 3; i++) {
    let piv = i;
    for (let r = i + 1; r < 3; r++) if (Math.abs(A[r][i]) > Math.abs(A[piv][i])) piv = r;
    [A[i], A[piv]] = [A[piv], A[i]];
    [B[i], B[piv]] = [B[piv], B[i]];
    if (Math.abs(A[i][i]) < 1e-12) return null;
    for (let r = i + 1; r < 3; r++) {
      const f = A[r][i] / A[i][i];
      for (let c = i; c < 3; c++) A[r][c] -= f * A[i][c];
      B[r] -= f * B[i];
    }
  }
  const x = [0, 0, 0];
  for (let i = 2; i >= 0; i--) {
    let v = B[i];
    for (let c = i + 1; c < 3; c++) v -= A[i][c] * x[c];
    x[i] = v / A[i][i];
  }
  return p => Math.exp(x[0] + x[1] * Math.log(p.mus) + x[2] * Math.log(p.mue));
}

/** Normalise an orbit's pixels by a fitted surface model, accumulate into sum/wsum. */
function accumulateOrbit(pixels, sum, wsum) {
  let ref = pixels.filter(p => Math.abs(p.lat) < 50);
  if (ref.length < 500) return 0;
  let model = fitMinnaert(ref);
  // Refit without bright outliers (clouds, frost) so the model describes the bare surface
  for (let pass = 0; pass < 2 && model; pass++) {
    const m = model;
    ref = ref.filter(p => p.rad / m(p) < 1.15);
    if (ref.length < 300) break;
    model = fitMinnaert(ref);
  }
  if (!model) return 0;
  let used = 0;
  for (const p of pixels) {
    const idx = p.rad / model(p);
    if (!Number.isFinite(idx)) continue;
    const w = p.mus * p.mue;
    for (const c of footprintCells(p)) {
      if (c < 0) continue;
      sum[c] += idx * w;
      wsum[c] += w;
    }
    used++;
  }
  return used;
}

// ---------------------------------------------------------------- main
const days = dayRange(FROM, TO);
const months = [...new Set(days.map(d => d.slice(0, 7).replace('-', '')))];
const all = (await Promise.all(months.map(listMonth))).flat();
console.log(`IUVS ${FROM}..${TO}: ${all.length} MUV swaths listed`);

// Pick ORBITS_PER_DAY orbits per day, spread over the day
const plan = new Map();
for (const d of days) {
  const ymd = d.replaceAll('-', '');
  const orbits = [...new Set(all.filter(f => f.time.startsWith(ymd)).map(f => f.orbit))].sort((a, b) => a - b);
  if (!orbits.length) continue;
  const pick = [];
  for (let k = 0; k < Math.min(ORBITS_PER_DAY, orbits.length); k++) pick.push(orbits[Math.floor(((k + 0.5) * orbits.length) / ORBITS_PER_DAY)]);
  plan.set(d, all.filter(f => pick.includes(f.orbit) && f.time.startsWith(ymd)));
}
const todo = [...plan.entries()].filter(([d]) => !hasDayPlanes('iuvs', d));
const files = todo.flatMap(([, fs_]) => fs_);
console.log(`  ${todo.length} days to build, ${files.length} swaths, ~${(files.reduce((a, f) => a + f.bytes, 0) / 1e9).toFixed(1)} GB`);

let got = 0;
await pool(files, Number(arg('concurrency', 4)), async f => {
  const url = `${BASE}/${f.time.slice(0, 4)}/${f.time.slice(4, 6)}/${f.name}`;
  try {
    await cachedFile(path.join(CACHE, 'iuvs', f.name), () => fetchBuf(url));
  } catch (e) {
    console.warn(`  ${f.name}: ${e.message}`);
  }
  if (++got % 25 === 0) console.log(`  downloaded ${got}/${files.length}`);
});

for (const [date, list] of todo) {
  const sum = new Float64Array(N);
  const wsum = new Float64Array(N);
  const ls = [];
  const byOrbit = new Map();
  for (const f of list) {
    const file = path.join(CACHE, 'iuvs', f.name);
    if (!fs.existsSync(file)) continue;
    try {
      const sw = readSwath(fs.readFileSync(file));
      if (!byOrbit.has(f.orbit)) byOrbit.set(f.orbit, []);
      byOrbit.get(f.orbit).push(...sw.pixels);
      if (Number.isFinite(sw.ls)) ls.push(sw.ls);
    } catch (e) {
      console.warn(`  ${f.name}: ${e.message}`);
    }
  }
  let used = 0;
  for (const px of byOrbit.values()) used += accumulateOrbit(px, sum, wsum);
  if (!used) {
    console.warn(`  ${date}: no usable disk pixels`);
    continue;
  }
  const uv = new Float32Array(N).fill(NaN);
  for (let i = 0; i < N; i++) if (wsum[i] > 0) uv[i] = sum[i] / wsum[i];
  writeDayPlanes('iuvs', date, { ls: ls.reduce((a, b) => a + b, 0) / ls.length, my: marsYear(date), orbits: byOrbit.size, pixels: used, units: { uv: 'relative_uv_brightness' } }, { uv });
  console.log(`  ${date}: ${byOrbit.size} orbits, ${used} pixels`);
}
console.log('IUVS done');
