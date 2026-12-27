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
 * Limit: the model is fitted to the orbit itself (and build-datasets.mjs divides by the day's median), so haze
 * spread over the whole disk is normalised away.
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
 * Swath matching (on by default, `--swath-match off` reproduces the planes before it): what is left after the slit
 * flat field is swath-to-swath. The ~8 swaths of an orbit are bands (50 slit pixels wide, ~150 integrations long);
 * neighbours overlap on the grid along their outer slit pixels, and over 125 orbits (701 neighbour pairs, >= 30 shared
 * cloud-rejected cells) the median step of rad/model between them is 3.6% rms (|step| median 1.8%, up to 12-17% at the
 * sparsely sampled first/last swaths); the steps of cells on even and odd grid columns correlate at 0.98, so they are a
 * property of the swath pair, not noise. They run in smooth chains along the orbit (e.g. 9.9 4.1 1.2 -0.8 -2.6 -4.7
 * -6.8% on 2025-11-13). Swath medians differ by 4% sd, but mostly by terrain; the overlap steps are the clean signal.
 * Along the scan (integration index) the residual drifts smoothly (+3.5% at the start of a swath to -1.5% at the end,
 * averaged over all swaths) but this is continuous across swaths (mean overlap step -0.2%, no sawtooth) and has no
 * stripe signature, so it is left alone. The steps are fixed by (1) a weighted least-squares of one gain per swath
 * over the chain of neighbour steps (weights = shared cells, a weak ridge to 1, mean 1 per linked run of swaths, +-10%
 * cap; two rounds with the model refitted) and (2) a per-swath high-frequency slit correction (own slit median over the
 * running median of +-4 slit pixels, taken separately for the two halves of the swath and applied only where both halves
 * agree in sign, as the geometric mean of the two; +-8% cap, in practice up to ~4%: the thin straight lines that ran
 * along single swaths, e.g. 2025-11-13, were such per-swath slit stripes, not coverage cleaning or edge pixels),
 * followed by one more orbit-level slit round (the swath gains moved the orbit slit
 * profile from 1.3% to 1.9% p2p; now 0.7%). Applied gains: rms 3.9%, p90 6.8%, p95 10%, 10.5% max (the cap).
 * Checked on held-out cells (gains fitted on even grid columns, steps measured on odd ones): rms step 3.4% -> 1.0%; the
 * per-swath slit part, estimated from the first half of each swath only, lowers the high-frequency slit residual of its
 * second half by ~8% in rms (0.94 -> 0.86%; the outlier stripes drop much more).
 *
 * Feathering (on by default, `--feather off` to remove): each pixel's gridding weight is also tapered by a sin^2 ramp
 * from 0.15 to 1 over the outer 8 slit pixels and the first/last 6 integrations (after the trim), so where swaths
 * overlap the interior pixels dominate. It did not change the seam lines (checked with erosion and fillSeams switched
 * off as well: same lines), but is harmless and softens the overlap blend.
 * `--diag on` prints each orbit's swath gains and overlap steps. No directional destripe of the gridded field is
 * needed on top of this.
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
      pixels.push({ j, i, ni, sw: swId, lat: cLat, lon: cLon, mus: Math.cos((z * Math.PI) / 180), mue: Math.cos((e * Math.PI) / 180), rad, corners });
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

const SWATH_MATCH = arg('swath-match', 'on') !== 'off'; // `--swath-match off` reproduces the planes without swath gain matching
const MATCH_MIN_CELLS = 15; // grid cells shared by two neighbouring swaths needed to trust their step
const MATCH_MAX = 0.1; // largest swath gain correction, +-10%
const MATCH_RIDGE = 0.05; // weak pull of every log-gain to 0 (relative to a full-weight overlap), keeps the chain from drifting
const FEATHER = arg('feather', 'on') !== 'off'; // `--feather off` reproduces the planes without edge feathering
const FEATHER_SLIT = Number(arg('feather-slit', 8)); // slit pixels over which the weight rises from the floor to 1 at each end
const FEATHER_INT = Number(arg('feather-int', 6)); // integrations over which it rises at the start/end of a swath
const FEATHER_FLOOR = 0.15;
const ramp = (x, n) => (x >= n ? 1 : FEATHER_FLOOR + (1 - FEATHER_FLOOR) * Math.sin((Math.PI / 2) * (x / n)) ** 2); // x = distance from the edge in pixels (centre of the pixel), 0 at the edge
/** Gridding weight taper: overlapping swaths blend (interior pixels dominate) instead of one drawing a line over the other. */
const feather = p => {
  if (!FEATHER) return 1;
  const dj = Math.min(p.j - TRIM_SLIT, SLIT - 1 - TRIM_SLIT - p.j) + 0.5;
  const di = Math.min(p.i - TRIM_INT, p.ni - 1 - TRIM_INT - p.i) + 0.5;
  return ramp(dj, FEATHER_SLIT) * ramp(di, FEATHER_INT);
};
const matchStats = { n: 0, sum2: 0, max: 0, before: 0, pairs: 0 };

/**
 * Swath gain matching: neighbouring swaths overlap on the grid by their outer slit pixels, so the same cells are seen
 * by both. The median step of rad/model over shared cloud-rejected cells gives the relative gain of the pair; a weighted
 * least-squares over the chain (weights = shared cells, a weak ridge to 1, mean fixed at 1) yields one gain per swath,
 * capped at +-MATCH_MAX and divided out of the radiances. Two rounds with the model refitted. Returns the log gains.
 */
function swathMatch(pixels) {
  for (const p of pixels) p.radD = p.radD ?? p.rad;
  if (!SWATH_MATCH) return null;
  const sws = [...new Set(pixels.map(p => p.sw))].sort();
  const n = sws.length;
  if (n < 3) return null;
  const idx = new Map(sws.map((s, k) => [s, k]));
  const lg = new Float64Array(n); // accumulated log gain per swath
  let firstSteps = null;
  for (let round = 0; round < 2; round++) {
    for (const p of pixels) p.rad = p.radD / Math.exp(lg[idx.get(p.sw)]);
    const fit = fitOrbit(pixels);
    if (!fit) return null;
    const cells = sws.map(() => new Map());
    for (const p of fit.ref) {
      const c = cellOf(p.lat, p.lon);
      const m = cells[idx.get(p.sw)];
      if (!m.has(c)) m.set(c, []);
      m.get(c).push(p.rad / fit.model(p));
    }
    // normal equations of: w (x[k+1] - x[k] - d[k]) = 0 for every neighbour pair, RIDGE * x[k] = 0
    const A = Array.from({ length: n }, () => new Float64Array(n));
    const B = new Float64Array(n);
    const steps = [];
    for (let k = 0; k + 1 < n; k++) {
      const d = [];
      for (const [c, a] of cells[k]) {
        const b = cells[k + 1].get(c);
        if (b) d.push(Math.log(median(b) / median(a)));
      }
      if (d.length < MATCH_MIN_CELLS) { steps.push(NaN); continue; }
      const dk = median(d);
      steps.push(dk);
      const w = Math.min(d.length, 150) / 150;
      A[k][k] += w; A[k + 1][k + 1] += w; A[k][k + 1] -= w; A[k + 1][k] -= w;
      B[k] -= w * dk; B[k + 1] += w * dk;
    }
    if (!round) {
      firstSteps = steps;
      for (const s of steps) if (Number.isFinite(s)) { matchStats.pairs++; matchStats.before += s * s; }
    }
    if (steps.every(Number.isNaN)) return null;
    for (let k = 0; k < n; k++) A[k][k] += MATCH_RIDGE;
    // solve A x = B (Gauss-Jordan; tiny, symmetric positive definite)
    const M = Array.from(A, (r, i) => [...r, B[i]]);
    for (let i = 0; i < n; i++) {
      let piv = i;
      for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[piv][i])) piv = r;
      [M[i], M[piv]] = [M[piv], M[i]];
      for (let r = 0; r < n; r++) {
        if (r === i) continue;
        const f = M[r][i] / M[i][i];
        for (let c = i; c <= n; c++) M[r][c] -= f * M[i][c];
      }
    }
    const x = M.map((r, i) => r[n] / r[i]);
    // mean 1 within each run of swaths linked by a usable overlap (a swath without one keeps gain 1)
    for (let a = 0; a < n;) {
      let b = a;
      while (b + 1 < n && Number.isFinite(steps[b])) b++;
      const mean = x.slice(a, b + 1).reduce((u, v) => u + v, 0) / (b - a + 1);
      for (let k = a; k <= b; k++) lg[k] = Math.max(Math.log(1 - MATCH_MAX), Math.min(Math.log(1 + MATCH_MAX), lg[k] + (b > a ? x[k] - mean : 0)));
      a = b + 1;
    }
  }
  for (const p of pixels) p.rad = p.radD / Math.exp(lg[idx.get(p.sw)]);
  matchStats.n++;
  matchStats.sum2 += lg.reduce((a, v) => a + v * v, 0) / n;
  matchStats.max = Math.max(matchStats.max, ...lg.map(Math.abs));
  if (DIAG) console.log(`    swath gains % ${[...lg].map(v => ((Math.exp(v) - 1) * 100).toFixed(1)).join(' ')} (overlap steps ${firstSteps.map(v => (Number.isFinite(v) ? (v * 100).toFixed(1) : '-')).join(' ')})`);
  return lg;
}

const FLAT_MAX = 0.08; // largest per-swath slit correction, +-8%
const FLAT_TAPS = 4; // slit pixels each side of the running median that defines "smooth"
const flatStats = { n: 0, sum2: 0, max: 0 };
const flatSide = p => (p.i < p.ni / 2 ? 0 : 1); // first / second half of the swath

/**
 * Per-swath slit flat field, high-frequency part only: the orbit-wide slit gain is not the same for every swath (mirror
 * position changes the response), so each swath keeps stripes along itself (some up to +-8%, drawing thin lines across
 * the whole swath). For each swath and for each half of it (first / second half of the integrations), the median of
 * rad/model per slit pixel over the cloud-rejected reference is divided by its running median over +-FLAT_TAPS slit
 * pixels (terrain and any slow slit trend stay). A stripe is instrumental when both halves show it with the same sign:
 * the correction is then the geometric mean of the two (log) deviations; otherwise (terrain, noise) none. Capped at +-FLAT_MAX.
 */
function swathFlat(pixels) {
  if (!SWATH_MATCH) return;
  const fit = fitOrbit(pixels);
  if (!fit) return;
  const bySw = new Map();
  for (const p of fit.ref) {
    if (!bySw.has(p.sw)) bySw.set(p.sw, [0, 1].map(() => Array.from({ length: SLIT }, () => [])));
    bySw.get(p.sw)[flatSide(p)][p.j].push(p.rad / fit.model(p));
  }
  const gain = new Map();
  for (const [sw, halves] of bySw) {
    const hf = cols => {
      const v = cols.map(c => (c.length >= FLAT_MIN / 2 ? median(c) : NaN));
      if (v.filter(Number.isFinite).length < 20) return null;
      return v.map((x, j) => {
        if (!Number.isFinite(x)) return NaN;
        const win = v.slice(Math.max(0, j - FLAT_TAPS), Math.min(SLIT, j + FLAT_TAPS + 1)).filter(Number.isFinite);
        return Math.log(x / median(win));
      });
    };
    const a = hf(halves[0]);
    const b = hf(halves[1]);
    if (!a || !b) continue;
    const g = Float64Array.from(a, (x, j) => {
      const y = b[j];
      if (!(Number.isFinite(x) && Number.isFinite(y) && x * y > 0)) return 1;
      const h = Math.sign(x) * Math.sqrt(Math.abs(x) * Math.abs(y));
      return Math.exp(Math.max(-FLAT_MAX, Math.min(FLAT_MAX, h)));
    });
    gain.set(sw, g);
    const s2 = g.reduce((u, v) => u + Math.log(v) ** 2, 0) / SLIT;
    flatStats.n++; flatStats.sum2 += s2; flatStats.max = Math.max(flatStats.max, ...g.map(v => Math.abs(Math.log(v))));
  }
  for (const p of pixels) {
    const g = gain.get(p.sw);
    if (g) p.rad /= g[p.j];
  }
}

/** Normalise an orbit's pixels by a fitted surface model, accumulate into the day's sum/wsum. */
function accumulateOrbit(pixels, daySum, dayWsum) {
  destripe(pixels);
  swathMatch(pixels);
  swathFlat(pixels);
  if (SWATH_MATCH && DESTRIPE === 'orbit') {
    // the swath gains shift the orbit-wide slit profile a little (1.3% -> ~1.9% p2p): one more orbit-level slit round
    const f = fitOrbit(pixels);
    const g = f && slitGain(f.ref, f.model);
    if (g) for (const p of pixels) p.rad /= g[p.j];
  }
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
    const w = p.mus * p.mue * feather(p);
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
if (flatStats.n) console.log(`  swath slit correction: ${flatStats.n} swaths, rms ${(Math.sqrt(flatStats.sum2 / flatStats.n) * 100).toFixed(2)}%, max ${(flatStats.max * 100).toFixed(1)}%`);
if (matchStats.n) console.log(`  swath gain matching: ${matchStats.n} orbits, rms gain ${(Math.sqrt(matchStats.sum2 / matchStats.n) * 100).toFixed(2)}%, max ${(matchStats.max * 100).toFixed(1)}%, rms overlap step ${(Math.sqrt(matchStats.before / Math.max(1, matchStats.pairs)) * 100).toFixed(2)}% (${matchStats.pairs} pairs) before matching`);
console.log(`IUVS done${EDGE_CLEAN ? ` (edge clean removed ${stats.removed} cell-orbits)` : ''}`);
