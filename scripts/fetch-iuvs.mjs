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
 * a smooth Minnaert-type model of the orbit's surface brightness, log rad = a + k log cos(SZA) + m log cos(EMA)
 * + quadratic terms in both logs, fitted by least squares over |lat| < 50 with two passes rejecting bright (cloudy)
 * pixels. 1 = typical surface; clouds reach 1.3+. (Geometry bins, as used for EXI, left concentric steps in these
 * coarser scans.) Each pixel fills the grid cells inside its corners.
 *
 * Edge treatment (on by default, `--edge-clean off` for the old planes): the first/last 2 integrations of each swath
 * and 2 slit pixels at each end are dropped (they were brighter and drew bright lines along the scan seams),
 * SZA < 72 and EMA < 66 (the limb/terminator rim read as extra cloud), orbit slivers under 40 cells are dropped and
 * 1 cell is peeled off each orbit's outer edge; the 1-2-cell seams this leaves inside the disk are closed from
 * their observed neighbours (fillSeams). Measured over |lat| < 50, Nov 7 - Dec 5: edge cells were 1.086 vs 1.059
 * inside; now 1.058 vs 1.053, for 12% fewer cells.
 *
 * Slit destripe (on by default, `--destripe off` reproduces the earlier planes; `--destripe swath` fits each swath on
 * its own): the 50 slit pixels do not respond equally (a flat-field residual that drifts smoothly along the slit),
 * which is constant through the integrations and so paints faint stripes along every scan swath. Per orbit, the
 * median of rad/model at each slit pixel over the cloud-rejected |lat| < 50 reference (>= 30 pixels, 3-tap smoothed,
 * normalised to mean 1) is divided out of the radiances and the model refitted; two rounds. Measured over 125 orbits
 * (Oct 1 - Dec 5): the profile spans 10.0% peak-to-peak on average (up to ~14%, e.g. -9% to +4% on 2025-10-11), and
 * 1.3% after. A median over every integration of an orbit is barely moved by any single cloud. Per-swath profiles are 6-28%
 * and differ from each other mostly by terrain and noise (few pixels), so the per-orbit gain is used. Gridded
 * index, |lat| < 45, rms of the index minus its 31x31-cell box mean: 0.0966 -> 0.0896 (stripe signal ~0.03 rms).
 * `--diag on` prints the profiles; `--force on` rebuilds days that already have planes (from the cached swaths).
 *
 * Volume: ~300 MB of science swaths per day, so by default only ORBITS_PER_DAY orbits are used, spread over
 * the day (different sub-spacecraft longitudes). Writes day planes to scripts/.cache/planes/iuvs/ (field `uv`).
 * Usage: node scripts/fetch-iuvs.mjs --from 2025-11-01 --to 2025-12-05 [--orbits 2]
 * (PDS has no apoapse MUV swaths for 5-6 Nov 2025.)
 */
import fs from 'node:fs';
import path from 'node:path';
import { CACHE, arg, cachedFile, dayRange, fetchBuf, marsYear, pool } from './lib/util.mjs';
import { readFits, hdu, bintable } from './lib/fits.mjs';
import { N, W, H, STEP, cellOf, hasDayPlanes, writeDayPlanes } from './lib/grid.mjs';

const BASE = 'https://atmos.nmsu.edu/PDS/data/PDS4/MAVEN/iuvs_calibrated_bundle/l1b/disk';
const FROM = arg('from', '2025-11-01');
const TO = arg('to', '2025-12-05');
const ORBITS_PER_DAY = Number(arg('orbits', 2));
const MIN_SWATH_BYTES = 1_000_000; // single-integration files (~0.3 MB) are not disk scans
const BAND = [280, 315]; // nm
const EDGE_CLEAN = arg('edge-clean', 'on') !== 'off'; // `--edge-clean off` reproduces the earlier, untreated planes
// Near the limb and the terminator the long slant path through haze brightens the disk rim; the edge-clean
// limits keep those pixels out (the old limits, 75/70, are kept for `--edge-clean off`; override: --max-sza, --max-ema)
const MAX_SZA = Number(arg('max-sza', EDGE_CLEAN ? 72 : 75));
const MAX_EMA = Number(arg('max-ema', EDGE_CLEAN ? 66 : 70));
const TRIM_SLIT = EDGE_CLEAN ? 2 : 0; // slit pixels dropped at each end of every integration
const TRIM_INT = EDGE_CLEAN ? 2 : 0; // integrations dropped at the start and end of every swath
const MIN_COMPONENT = 40; // an orbit's connected patch of cells smaller than this is a sliver and is dropped
const ERODE_CELLS = 1; // cells peeled off the outer boundary of each orbit's coverage before merging
const GEO_BIN = 5; // deg bins of the SZA x EMA residual correction
const GEO_MIN = 40; // reference pixels needed for a bin's median
const MAX_FOOTPRINT_CELLS = 64;
const DESTRIPE = arg('destripe', 'orbit'); // orbit | swath | off
const DIAG = arg('diag', 'off') === 'on';
const FORCE = arg('force', 'off') === 'on'; // rebuild days that already have planes (from the cached swaths)
const SPEC = 20;
const SLIT = 50;
const stats = { removed: 0 };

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
function readSwath(buf, swId = 0) {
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
    if (i < TRIM_INT || i >= ni - TRIM_INT) continue;
    for (let j = TRIM_SLIT; j < nj - TRIM_SLIT; j++) {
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
      pixels.push({ j, sw: swId, lat: cLat, lon: cLon, mus: Math.cos((z * Math.PI) / 180), mue: Math.cos((e * Math.PI) / 180), rad, corners });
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
/**
 * Surface model features. Edge-clean adds quadratic terms in log cos(SZA) and log cos(EMA): the plain power laws
 * leave the outer ring of the disk (near the limb and terminator) ~3% too bright, which read as extra cloud.
 */
const QUAD = EDGE_CLEAN && arg('quad', 'on') !== 'off';
const features = p => {
  const a = Math.log(p.mus);
  const b = Math.log(p.mue);
  return QUAD ? [1, a, b, a * a, b * b] : [1, a, b];
};

function fitMinnaert(pts) {
  const K = features(pts[0] ?? { mus: 1, mue: 1 }).length;
  const A = Array.from({ length: K }, () => new Array(K).fill(0));
  const B = new Array(K).fill(0);
  for (const p of pts) {
    const x = features(p);
    const y = Math.log(p.rad);
    for (let r = 0; r < K; r++) {
      B[r] += x[r] * y;
      for (let c = 0; c < K; c++) A[r][c] += x[r] * x[c];
    }
  }
  // Gaussian elimination with partial pivoting
  for (let i = 0; i < K; i++) {
    let piv = i;
    for (let r = i + 1; r < K; r++) if (Math.abs(A[r][i]) > Math.abs(A[piv][i])) piv = r;
    [A[i], A[piv]] = [A[piv], A[i]];
    [B[i], B[piv]] = [B[piv], B[i]];
    if (Math.abs(A[i][i]) < 1e-12) return null;
    for (let r = i + 1; r < K; r++) {
      const f = A[r][i] / A[i][i];
      for (let c = i; c < K; c++) A[r][c] -= f * A[i][c];
      B[r] -= f * B[i];
    }
  }
  const x = new Array(K).fill(0);
  for (let i = K - 1; i >= 0; i--) {
    let v = B[i];
    for (let c = i + 1; c < K; c++) v -= A[i][c] * x[c];
    x[i] = v / A[i][i];
  }
  return p => {
    const f = features(p);
    let e = 0;
    for (let k = 0; k < K; k++) e += x[k] * f[k];
    return Math.exp(e);
  };
}

/** Median-by-geometry residual of the bare-surface pixels: removes what the Minnaert power laws leave at high SZA/EMA. */
function geometryCorrection(ref, model) {
  const key = p => `${Math.floor((Math.acos(p.mus) * 180) / Math.PI / GEO_BIN)},${Math.floor((Math.acos(p.mue) * 180) / Math.PI / GEO_BIN)}`;
  const bins = new Map();
  for (const p of ref) {
    const k = key(p);
    if (!bins.has(k)) bins.set(k, []);
    bins.get(k).push(p.rad / model(p));
  }
  const med = new Map();
  for (const [k, a] of bins) if (a.length >= GEO_MIN) med.set(k, a.sort((x, y) => x - y)[a.length >> 1]);
  return p => med.get(key(p)) ?? 1;
}

const NEI = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const nb = (i, d) => {
  const r = Math.floor(i / W) + d[0];
  return r < 0 || r >= H ? -1 : r * W + ((i % W) + d[1] + W) % W;
};

/** Connected components (4-neighbour, wrapping in longitude) of the cells where `on[i]` is set: label array + sizes. */
function components(on) {
  const lab = new Int32Array(N);
  const sizes = [0];
  for (let s = 0; s < N; s++) {
    if (!on[s] || lab[s]) continue;
    const id = sizes.length;
    let n = 0;
    lab[s] = id;
    const st = [s];
    while (st.length) {
      const i = st.pop();
      n++;
      for (const d of NEI) {
        const j = nb(i, d);
        if (j >= 0 && on[j] && !lab[j]) { lab[j] = id; st.push(j); }
      }
    }
    sizes.push(n);
  }
  return { lab, sizes };
}

/**
 * Edge treatment of one orbit's coverage, in place (sum/wsum -> cells set to 0 weight):
 *  1. drop slivers: connected patches under MIN_COMPONENT cells;
 *  2. peel ERODE_CELLS off the outer boundary (partial footprints, edge integrations that survived the pixel trim).
 * Pin-holes inside a swath (footprints that missed a cell) are filled in the mask first, so they are not "outer boundary".
 */
function cleanCoverage(sum, wsum) {
  const has = new Uint8Array(N);
  for (let i = 0; i < N; i++) has[i] = wsum[i] > 0 ? 1 : 0;
  const { lab, sizes } = components(has);
  const kill = new Uint8Array(N);
  for (let i = 0; i < N; i++) if (has[i] && sizes[lab[i]] < MIN_COMPONENT) kill[i] = 1;
  // Fill holes: empty patches under 30 cells are interior pin-holes
  const empty = new Uint8Array(N);
  for (let i = 0; i < N; i++) empty[i] = has[i] ? 0 : 1;
  const ec = components(empty);
  const solid = Uint8Array.from(has, (v, i) => (v || ec.sizes[ec.lab[i]] < 30 ? 1 : 0));
  for (let i = 0; i < N; i++) if (kill[i]) solid[i] = 0;
  // Erode `solid` by ERODE_CELLS; cells with data that fall off the solid mask are removed
  let cur = solid;
  for (let k = 0; k < ERODE_CELLS; k++) {
    const nxt = Uint8Array.from(cur);
    for (let i = 0; i < N; i++) {
      if (!cur[i]) continue;
      for (const d of NEI) {
        const j = nb(i, d);
        if (j < 0 || !cur[j]) { nxt[i] = 0; break; }
      }
    }
    cur = nxt;
  }
  let removed = 0;
  for (let i = 0; i < N; i++) {
    if (has[i] && !cur[i]) { sum[i] = 0; wsum[i] = 0; removed++; }
  }
  return removed;
}

/**
 * Seams: dropping the edge integrations of each swath leaves gaps one or two cells wide between neighbouring
 * swaths. A missing cell with at least 5 of its 8 neighbours observed (i.e. inside the scanned disk, not at its
 * outer edge) takes their mean; two passes close two-cell seams. Wider gaps and the disk edge stay empty.
 */
function fillSeams(uv) {
  for (let pass = 0; pass < 2; pass++) {
    const src = Float32Array.from(uv);
    for (let i = 0; i < N; i++) {
      if (!Number.isNaN(src[i])) continue;
      const r = Math.floor(i / W);
      const c = i % W;
      let s = 0;
      let n = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if ((!dr && !dc) || r + dr < 0 || r + dr >= H) continue;
          const v = src[(r + dr) * W + ((c + dc + W) % W)];
          if (!Number.isNaN(v)) { s += v; n++; }
        }
      }
      if (n >= 5) uv[i] = s / n;
    }
  }
}

const FLAT_MIN = 30; // reference pixels needed at a slit position to estimate its gain
const median = a => a.slice().sort((x, y) => x - y)[a.length >> 1];

/** Surface model of an orbit with two passes rejecting bright (cloudy) pixels; returns { model, ref } or null. */
function fitOrbit(pixels) {
  let ref = pixels.filter(p => Math.abs(p.lat) < 50);
  if (ref.length < 500) return null;
  let model = fitMinnaert(ref);
  // Refit without bright outliers (clouds, frost) so the model describes the bare surface
  for (let pass = 0; pass < 2 && model; pass++) {
    const m = model;
    ref = ref.filter(p => p.rad / m(p) < 1.15);
    if (ref.length < 300) break;
    model = fitMinnaert(ref);
  }
  return model ? { model, ref } : null;
}

/** Per-slit-pixel gain (median of rad/model over the cloud-rejected reference, lightly smoothed, mean 1), Float64Array[SLIT]. */
function slitGain(ref, model) {
  const cols = Array.from({ length: SLIT }, () => []);
  for (const p of ref) cols[p.j].push(p.rad / model(p));
  const g = cols.map(c => (c.length >= FLAT_MIN ? median(c) : NaN));
  const known = g.map((v, j) => [v, j]).filter(([v]) => Number.isFinite(v));
  if (known.length < 10) return null;
  // positions without enough data take the nearest known gain
  const full = g.map((v, j) => (Number.isFinite(v) ? v : known.reduce((best, k) => (Math.abs(k[1] - j) < Math.abs(best[1] - j) ? k : best))[0]));
  const sm = full.map((_, j) => (full[Math.max(0, j - 1)] + 2 * full[j] + full[Math.min(SLIT - 1, j + 1)]) / 4);
  const m = sm.reduce((x, y) => x + y, 0) / SLIT;
  return Float64Array.from(sm, v => v / m);
}

const pp = g => (Math.max(...g) - Math.min(...g)) * 100; // peak-to-peak, %
const diag = { n: 0, before: 0, after: 0 };
const groupKey = p => (DESTRIPE === 'swath' ? p.sw : 'o');

/**
 * Destripe (`--destripe orbit|swath|off`, default orbit): fit, estimate the per-slit-pixel gain of each group
 * (whole orbit, or each swath), divide it out of the radiances (rad0 -> rad) and refit; two rounds.
 */
function destripe(pixels) {
  for (const p of pixels) p.rad = p.rad0 ?? (p.rad0 = p.rad);
  if (DESTRIPE === 'off') return;
  const gain = new Map();
  for (let round = 0; round < 2; round++) {
    const fit = fitOrbit(pixels);
    if (!fit) return;
    const byG = new Map();
    for (const p of fit.ref) {
      const k = groupKey(p);
      if (!byG.has(k)) byG.set(k, []);
      byG.get(k).push(p);
    }
    for (const [k, ref] of byG) {
      const g = slitGain(ref, fit.model);
      if (!g) continue;
      const old = gain.get(k) ?? new Float64Array(SLIT).fill(1);
      gain.set(k, Float64Array.from(old, (v, j) => v * g[j]));
      if (!round && DIAG && k === 'o') { diag.n++; diag.before += pp(g); }
    }
    for (const p of pixels) {
      const g = gain.get(groupKey(p));
      if (g) p.rad = p.rad0 / g[p.j];
    }
  }
}

/** Normalise an orbit's pixels by a fitted surface model, accumulate into the day's sum/wsum. */
function accumulateOrbit(pixels, daySum, dayWsum) {
  destripe(pixels);
  const fit = fitOrbit(pixels);
  if (!fit) return 0;
  const { model, ref } = fit;
  if (DIAG) {
    const g = slitGain(ref, model);
    if (g) {
      if (DESTRIPE === 'off') { diag.n++; diag.before += pp(g); } else diag.after += pp(g);
      const per = [...new Set(ref.map(p => p.sw))].map(s => { const h = slitGain(ref.filter(p => p.sw === s), model); return h ? pp(h).toFixed(1) : '-'; });
      if (process.env.PROFILE) {
        const f = x => [...x].filter((_, j) => j % 4 === 0).map(v => ((v - 1) * 100).toFixed(0).padStart(3)).join('');
        console.log('      orbit  ' + f(g));
        for (const sw of [...new Set(ref.map(q => q.sw))].slice(0, 4)) { const h = slitGain(ref.filter(q => q.sw === sw), model); if (h) console.log('      swath  ' + f(h)); }
      }
      console.log(`    orbit residual profile p2p ${pp(g).toFixed(1)}%; per swath ${per.join(' ')}`);
    }
  }
  // Off: 5-degree geometry bins leave concentric rings in these coarse scans (kept for experiments, `--geo on`)
  const geo = EDGE_CLEAN && arg('geo', 'off') === 'on' ? geometryCorrection(ref, model) : () => 1;
  const sum = new Float64Array(N);
  const wsum = new Float64Array(N);
  let used = 0;
  for (const p of pixels) {
    const idx = p.rad / model(p) / geo(p);
    if (!Number.isFinite(idx)) continue;
    const w = p.mus * p.mue;
    for (const c of footprintCells(p)) {
      if (c < 0) continue;
      sum[c] += idx * w;
      wsum[c] += w;
    }
    used++;
  }
  if (EDGE_CLEAN) stats.removed += cleanCoverage(sum, wsum);
  for (let i = 0; i < N; i++) {
    daySum[i] += sum[i];
    dayWsum[i] += wsum[i];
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
const todo = [...plan.entries()].filter(([d]) => FORCE || !hasDayPlanes('iuvs', d));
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
      const sw = readSwath(fs.readFileSync(file), f.name);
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
  if (EDGE_CLEAN) fillSeams(uv);
  writeDayPlanes('iuvs', date, { ls: ls.reduce((a, b) => a + b, 0) / ls.length, my: marsYear(date), orbits: byOrbit.size, pixels: used, units: { uv: 'relative_uv_brightness' } }, { uv });
  console.log(`  ${date}: ${byOrbit.size} orbits, ${used} pixels`);
}
if (diag.n) console.log(`  slit-gain profile peak-to-peak, mean over ${diag.n} orbits: ${(diag.before / diag.n).toFixed(2)}% before destripe${DESTRIPE === 'off' ? '' : `, ${(diag.after / diag.n).toFixed(2)}% after`}`);
console.log(`IUVS done${EDGE_CLEAN ? ` (edge clean removed ${stats.removed} cell-orbits)` : ''}`);
