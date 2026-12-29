#!/usr/bin/env node
/**
 * MAVEN IUVS apoapse mid-UV swaths -> daily false-colour equirectangular images ("UV colour").
 *
 * DISPLAY IMAGERY, NOT A MEASUREMENT. The colours are a stretched rendering of three slices of the MUV spectrum;
 * they show the look of the disk (surface albedo, ozone, clouds, hazes), not calibrated quantities. Use the
 * cloud-index product (fetch-iuvs.mjs) for anything quantitative.
 *
 * Inspired by the Zooniverse project "Cloudspotting on Mars: Shapes", whose images are vivid false-colour MUV
 * pictures of the disk. Its exact processing pipeline is not published (the FAQ promises code "coming soon"; LASP's
 * github.com/lasp/maven_iuvs only has geometry helpers), so this is our own pipeline in the same spirit.
 *
 * Input: the L1B apoapse MUV swaths already cached by fetch-iuvs.mjs in scripts/.cache/iuvs/ (nothing is
 * downloaded; days with no cached swaths are skipped). Cube layout [20 spectral x 50 slit x N integrations] in kR,
 * geometry from the PixelGeometry table (PIXEL_CORNER_LAT/LON [5 x 50], centre = index 4, SZA, EMA).
 *
 * Method
 *  1. Channels. The 20 spectral bins (204.8 ... 311.6 nm, 5.6 nm apart; print them with --wl) are averaged into
 *     three bands, short -> blue (205-245 nm), middle -> green (250-280 nm, covers the ozone Hartley band near
 *     255 nm), long -> red (285-312 nm; the last MUV bin is at 311.6 nm). Ozone-rich air darkens
 *     green, so it reads purple; the bare surface reads tan; water-ice clouds are bright in the long band and
 *     read white to pale blue.
 *  2. Normalisation and stretch, per orbit, jointly over all of that orbit's valid disk pixels (all swaths), so
 *     colours are consistent inside an orbit. a) per channel, ln radiance minus a fitted smooth geometry model
 *     (quadratic in ln cos SZA and ln cos EMA, fitted over |lat| < 50 with two passes rejecting bright pixels)
 *     removes limb brightening; b) the instrument response drifts smoothly along the slit (about 30% in the long
 *     band, none in the short band), which painted coloured stripes at every swath seam, so each channel's
 *     per-slit-pixel median is removed; c) luminance = mean of the three channels, percentile-clipped, then
 *     blended histogram equalisation (EQ share) + linear ramp; d) colour = luminance + a small, fixed multiple
 *     of each channel's departure from the luminance (in units of its spread; red and blue weights are negative
 *     so clouds go blue-white instead of yellow) + a mild tan tint, plus white added toward the limb
 *     (limb ramp, EMA 70-80)) for the haze look. The weights are aesthetic choices tuned by eye against the
 *     Zooniverse images, not physics.
 *     Chroma is clamped to +-2 spreads and fades to neutral (luminance kept) between SZA 55 and 75: at grazing sun
 *     the short band is dayglow/scatter dominated, and the saturated deep-blue/purple band that appeared along the
 *     southern edge in Nov-Dec was that, not ozone. The geometry model is held constant beyond the SZA/EMA range
 *     it was fitted on (2nd percentile of cos). The white limb tint only ramps in for EMA 70-80. A mild
 *     local-contrast step (0.5 x luma minus 3 deg box blur, same on all channels) keeps hazy days from looking flat.
 *  3. Pixels: first/last 2 integrations of each swath and 2 slit pixels at each end are dropped (as in
 *     fetch-iuvs.mjs; they drew bright seam lines). Limits are looser than the science product (SZA < 85,
 *     EMA < 80): the bright limb / terminator haze is part of the look.
 *  4. Projection: 0.25 deg equirectangular, 1440 x 720, lon -180..180 west->east, row 0 = north. Each pixel's
 *     footprint quad (its 4 corners) is filled; oversized limb footprints fall back to the centre cell. Where
 *     swaths/orbits overlap, the pixel with the lower emission angle (sharper, more nadir view) wins; no averaging.
 *     Pin-holes are closed from neighbours (2 passes, >= 5 of 8 observed); gaps between swaths (up to 14 cells) are
 *     interpolated between the observed cells on both sides along a row or column (the rim is not extended).
 *     Thin tongues and stray limb slivers (seen as thin arcs outside the disk on the globe) are removed with a 7x7
 *     morphological opening of the observed mask and a 600-cell minimum patch size.
 *  5. Output: src/assets/data/imagery/iuvs-color/<date>.webp (RGBA, alpha 255 = observed, 0 = no data; WebP via
 *     sharp) and index.json (contract read by the viewer).
 *
 *  6. Swath matching (`--swath-match off` to disable; method and measurements in fetch-iuvs.mjs): neighbouring swaths
 *     overlap along their outer slit pixels and differ by a persistent gain (3.6% rms in the long band over 125 orbits,
 *     10-17% at worst), which showed as steps across the image (2025-11-13). Per orbit and channel, one log gain per swath
 *     (least squares over the chain of overlap steps of the geometry-normalised residual, +-10% cap) is removed before the
 *     luminance/chroma are computed. Feathering: where swaths overlap, a pixel near a swath edge is penalised by up to
 *     12 deg of emission angle, so interior pixels win.
 * Usage: node scripts/fetch-iuvs-color.mjs [--from 2025-10-01] [--to 2025-12-05] [--wl] [--quality 92]
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { ROOT, CACHE, arg, flag, dayRange, marsYear, upsertImagery } from './lib/util.mjs';
import { readFits, hdu, bintable } from './lib/fits.mjs';

const FROM = arg('from', '2025-10-01');
const TO = arg('to', '2025-12-05');
const OUT = path.join(ROOT, 'src/assets/data/imagery/iuvs-color');
const QUALITY = Number(arg('quality', 92));

const SPEC = 20;
const SLIT = 50;
const W = 1440;
const H = 720;
const STEP = 0.25;
const MAX_SZA = Number(arg('max-sza', 85));
const MAX_EMA = Number(arg('max-ema', 80));
const TRIM_SLIT = Number(arg('trim-slit', 2));
const TRIM_INT = Number(arg('trim-int', 2));
const MAX_BOX = 12; // footprints taller than this many cells (or with more than MAX_AREA cells) fall back to the centre cell
const MAX_AREA = 400;
const EQ = Number(arg('eq', 0.7)); // share of histogram equalisation in the stretch (rest: linear ramp)
const CLIP = [Number(arg('clip-lo', 0.5)), Number(arg('clip-hi', 99.7))]; // percentiles of log radiance
const CHANNELS = {
  b: [Number(arg('b0', 205)), Number(arg('b1', 245))],
  g: [Number(arg('g0', 250)), Number(arg('g1', 280))],
  r: [Number(arg('r0', 285)), Number(arg('r1', 312))],
};
const GEO = arg('geo', 'on') !== 'off'; // divide out a smooth SZA/EMA model per channel (removes swath-edge brightening and colour drift)
const LIMB = Number(arg('limb', 0.5)); // white added toward the limb, (1 - cos EMA)^2 x LIMB (haze look)
const CHROMA = [Number(arg('chroma-r', -0.08)), Number(arg('chroma-g', 0.1)), Number(arg('chroma-b', -0.08))]; // colour strength per channel: chroma (in units of its spread) added to the stretched luminance
const SLITFLAT = arg('slit-flat', 'on') !== 'off';
const KEYS = ['r', 'g', 'b'];
const TINT = [Number(arg('tint-r', 0.045)), 0, Number(arg('tint-b', -0.045))]; // added after the per-channel stretch: tan surface
const SAT = Number(arg('sat', 1.0)); // saturation boost about the mean
const saturate = c => {
    const m = (c[0] + c[1] + c[2]) / 3;
  return c.map(v => Math.min(255, Math.max(0, (m + (v - m) * SAT) * 255)));
};

const SWATH_MATCH = arg('swath-match', 'on') !== 'off'; // `--swath-match off` reproduces the frames without swath gain matching
const MATCH_MAX = 0.1; // swath gain cap, +-10%
const MATCH_RIDGE = 0.05;
const MATCH_MIN_CELLS = 15;
const FEATHER = SWATH_MATCH && arg('feather', 'on') !== 'off';
const median = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
const matchLog = { n: 0, sum2: 0, max: 0 };

/**
 * Swath gain matching (same method as fetch-iuvs.mjs, per channel on the log residuals p.n[k]): neighbouring swaths
 * overlap on the grid along their outer slit pixels; the median step of the residual over shared cloud-free cells gives
 * the relative gain of the pair, a weighted least-squares over the chain (ridge to 0, mean 0 per linked run, +-10% cap)
 * gives one log gain per swath, subtracted from p.n[k]. Two rounds are not needed here (no model refit).
 */
function swathMatch(px, k) {
  const sws = [...new Set(px.map(p => p.sw))].sort();
  const n = sws.length;
  if (n < 3) return;
  const idx = new Map(sws.map((s, q) => [s, q]));
  const cells = sws.map(() => new Map());
  for (const p of px) {
    if (Math.abs(p.lat) >= 50 || p.n[k] >= 0.15) continue; // cloud-free reference, as the geometry fit
    const c = Math.floor((p.c[8] + 90) / 0.5) * 1000 + Math.floor((((p.c[9] + 180) % 360) + 360) % 360 / 0.5);
    const m = cells[idx.get(p.sw)];
    if (!m.has(c)) m.set(c, []);
    m.get(c).push(p.n[k]);
  }
  const A = Array.from({ length: n }, () => new Float64Array(n));
  const B = new Float64Array(n);
  const steps = [];
  for (let q = 0; q + 1 < n; q++) {
    const d = [];
    for (const [c, a] of cells[q]) {
      const b = cells[q + 1].get(c);
      if (b) d.push(median(b) - median(a));
    }
    if (d.length < MATCH_MIN_CELLS) { steps.push(NaN); continue; }
    const dk = median(d);
    steps.push(dk);
    const w = Math.min(d.length, 150) / 150;
    A[q][q] += w; A[q + 1][q + 1] += w; A[q][q + 1] -= w; A[q + 1][q] -= w;
    B[q] -= w * dk; B[q + 1] += w * dk;
  }
  if (steps.every(Number.isNaN)) return;
  for (let q = 0; q < n; q++) A[q][q] += MATCH_RIDGE;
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
  const lg = new Float64Array(n);
  for (let a = 0; a < n;) {
    let b = a;
    while (b + 1 < n && Number.isFinite(steps[b])) b++;
    const mean = x.slice(a, b + 1).reduce((u, v) => u + v, 0) / (b - a + 1);
    for (let q = a; q <= b; q++) lg[q] = b > a ? Math.max(Math.log(1 - MATCH_MAX), Math.min(Math.log(1 + MATCH_MAX), x[q] - mean)) : 0;
    a = b + 1;
  }
  for (const p of px) p.n[k] -= lg[idx.get(p.sw)];
  matchLog.n++; matchLog.sum2 += lg.reduce((u, v) => u + v * v, 0) / n; matchLog.max = Math.max(matchLog.max, ...lg.map(Math.abs));
}

/** Overlap priority (feathering): degrees of emission angle added to a pixel near a swath edge, so interior pixels win where swaths overlap. */
const edgePenalty = p => {
  if (!FEATHER) return 0;
  const dj = Math.min(p.j - TRIM_SLIT, SLIT - 1 - TRIM_SLIT - p.j) + 0.5;
  const di = Math.min(p.i - TRIM_INT, p.ni - 1 - TRIM_INT - p.i) + 0.5;
  const t = Math.min(1, dj / 8, di / 6);
  return 12 * (1 - t) * (1 - t);
};

/** Pixels of one swath as flat arrays; returns { n, ls, wl, ... } */
function readSwath(buf, swId = '') {
  const hd = readFits(buf);
  const prim = hd[0];
  const [ns, nj, ni] = prim.dims;
  if (ns !== SPEC || nj !== SLIT) return null;
  const cube = prim.buf;
  const o = prim.dataOffset;
  const obs = bintable(hdu(hd, 'Observation'));
  const wlc = obs.column('WAVELENGTH');
  const wl = [];
  for (let s = 0; s < SPEC; s++) wl.push(wlc.get(0, 25 * SPEC + s));
  const bands = {};
  for (const k of KEYS) bands[k] = wl.map((w, s) => (w >= CHANNELS[k][0] && w <= CHANNELS[k][1] ? s : -1)).filter(s => s >= 0);
  const geo = bintable(hdu(hd, 'PixelGeometry'));
  const lat = geo.column('PIXEL_CORNER_LAT');
  const lon = geo.column('PIXEL_CORNER_LON');
  const sza = geo.column('PIXEL_SOLAR_ZENITH_ANGLE');
  const ema = geo.column('PIXEL_EMISSION_ANGLE');
  const px = []; // { c: Float32Array(8) lat/lon corners, e, v: [r,g,b] }
  for (let i = TRIM_INT; i < ni - TRIM_INT; i++) {
    for (let j = TRIM_SLIT; j < nj - TRIM_SLIT; j++) {
      const z = sza.get(i, j);
      const e = ema.get(i, j);
      if (!(z < MAX_SZA && e < MAX_EMA)) continue;
      const cLat = lat.get(i, 4 + 5 * j);
      const cLon = lon.get(i, 4 + 5 * j);
      if (!Number.isFinite(cLat) || !Number.isFinite(cLon)) continue;
      const v = [];
      let ok = true;
      for (const k of KEYS) {
        let sum = 0;
        for (const s of bands[k]) sum += cube.readFloatBE(o + ((i * nj + j) * ns + s) * 4);
        const rad = sum / bands[k].length;
        if (!(rad > 0)) ok = false;
        v.push(rad);
      }
      if (!ok) continue;
      const c = new Float32Array(10);
      c[8] = cLat;
      c[9] = cLon;
      for (let q = 0; q < 4; q++) {
        c[q * 2] = lat.get(i, q + 5 * j);
        c[q * 2 + 1] = lon.get(i, q + 5 * j);
      }
      px.push({ c, e, v, mus: Math.cos((z * Math.PI) / 180), mue: Math.cos((e * Math.PI) / 180), sza: z, lat: cLat, j, i, ni, sw: swId });
    }
  }
  return { px, wl, ls: obs.column('SOLAR_LONGITUDE').get(0) };
}

/** Per-channel stretch function from log values: percentile clip, then EQ*CDF + (1-EQ)*linear, -> 0..1. */
function makeStretch(vals) {
  const n = vals.length;
  const sorted = Float32Array.from(vals).sort();
  const lo = sorted[Math.floor((CLIP[0] / 100) * (n - 1))];
  const hi = sorted[Math.floor((CLIP[1] / 100) * (n - 1))];
  const BINS = 2048;
  const hist = new Float64Array(BINS);
  for (const v of sorted) {
    const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
    hist[Math.min(BINS - 1, Math.floor(t * BINS))]++;
  }
  const cdf = new Float64Array(BINS);
  let acc = 0;
  for (let i = 0; i < BINS; i++) { acc += hist[i]; cdf[i] = acc / n; }
  return v => {
    const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
    const b = Math.min(BINS - 1, Math.floor(t * BINS));
    return EQ * cdf[b] + (1 - EQ) * t;
  };
}

/** Least-squares fit (normal equations) of log rad = a + k ln mus + m ln mue + quadratic terms; returns p -> model radiance. */
// model is held constant beyond the geometry range it was fitted on (no wild quadratic extrapolation)
const feat = (p, cm, ce) => { const a = Math.log(Math.max(p.mus, cm)); const b = Math.log(Math.max(p.mue, ce)); return [1, a, b, a * a, b * b]; };
const quant = (pts, key, q) => pts.map(p => p[key]).sort((x, y) => x - y)[Math.floor(q * (pts.length - 1))];
function fitGeometry(pts, k) {
  const cm = quant(pts, 'mus', 0.02);
  const ce = quant(pts, 'mue', 0.02);
  const K = 5;
  const A = Array.from({ length: K }, () => new Array(K).fill(0));
  const B = new Array(K).fill(0);
  for (const p of pts) {
    const x = feat(p, cm, ce);
    const y = Math.log(p.v[k]);
    for (let r = 0; r < K; r++) { B[r] += x[r] * y; for (let c = 0; c < K; c++) A[r][c] += x[r] * x[c]; }
  }
  for (let i = 0; i < K; i++) {
    let piv = i;
    for (let r = i + 1; r < K; r++) if (Math.abs(A[r][i]) > Math.abs(A[piv][i])) piv = r;
    [A[i], A[piv]] = [A[piv], A[i]]; [B[i], B[piv]] = [B[piv], B[i]];
    if (Math.abs(A[i][i]) < 1e-12) return null;
    for (let r = i + 1; r < K; r++) { const f = A[r][i] / A[i][i]; for (let c = i; c < K; c++) A[r][c] -= f * A[i][c]; B[r] -= f * B[i]; }
  }
  const x = new Array(K).fill(0);
  for (let i = K - 1; i >= 0; i--) { let v = B[i]; for (let c = i + 1; c < K; c++) v -= A[i][c] * x[c]; x[i] = v / A[i][i]; }
  return p => { const f = feat(p, cm, ce); let e = 0; for (let q = 0; q < K; q++) e += x[q] * f[q]; return e; };
}
/** Geometry model of one channel, fitted over |lat| < 50 with two passes rejecting bright (cloudy) pixels. Returns ln(model). */
function geometryModel(px, k) {
  let ref = px.filter(p => Math.abs(p.lat) < 50);
  if (ref.length < 500) ref = px;
  let model = fitGeometry(ref, k);
  for (let pass = 0; pass < 2 && model; pass++) {
    const m = model;
    ref = ref.filter(p => Math.log(p.v[k]) - m(p) < 0.15);
    if (ref.length < 300) break;
    model = fitGeometry(ref, k);
  }
  return model ?? (() => 0);
}

/** Footprint quad -> grid cells (x = column, y = row, continuous), pushes visit(cx, cy). */
function footprint(c, visit) {
  const cx = ((c[9] + 180) / STEP);
  const cy = (90 - c[8]) / STEP;
  const pts = [];
  let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
  for (let q = 0; q < 4; q++) {
    const la = c[q * 2], lo = c[q * 2 + 1];
    if (!Number.isFinite(la) || !Number.isFinite(lo)) { visit(Math.floor(cx), Math.floor(cy)); return; }
    let dl = lo - c[9];
    dl = ((dl + 540) % 360) - 180;
    const x = cx + dl / STEP;
    const y = (90 - la) / STEP;
    pts.push([x, y]);
    minx = Math.min(minx, x); maxx = Math.max(maxx, x);
    miny = Math.min(miny, y); maxy = Math.max(maxy, y);
  }
  visit(Math.floor(cx), Math.floor(cy));
  if (maxy - miny > MAX_BOX || (maxx - minx) * (maxy - miny) > MAX_AREA || maxx - minx > 80) return;
  // order corners around their centroid so the polygon is simple whatever the stored order
  const mx = pts.reduce((a, p) => a + p[0], 0) / 4;
  const my = pts.reduce((a, p) => a + p[1], 0) / 4;
  pts.sort((a, b) => Math.atan2(a[1] - my, a[0] - mx) - Math.atan2(b[1] - my, b[0] - mx));
  for (let y = Math.floor(miny); y <= Math.floor(maxy); y++) {
    if (y < 0 || y >= H) continue;
    for (let x = Math.floor(minx); x <= Math.floor(maxx); x++) {
      const px = x + 0.5, py = y + 0.5;
      let pos = 0, neg = 0;
      for (let q = 0; q < 4; q++) {
        const a = pts[q], b = pts[(q + 1) % 4];
        const cr = (b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0]);
        if (cr > 0) pos++; else if (cr < 0) neg++;
      }
      if (pos === 0 || neg === 0) visit(x, y);
    }
  }
}

/** Close pin-holes and thin inter-swath gaps (1-2 cells) inside observed areas: mean of neighbours (>= 5 of 8), two passes. */
function fillHoles(rgb, ema) {
  for (let pass = 0; pass < 2; pass++) {
    const src = Float32Array.from(ema);
    const add = [];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (src[i] < 1e8) continue;
        let n = 0, r = 0, g = 0, b = 0, e = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if ((!dx && !dy) || y + dy < 0 || y + dy >= H) continue;
            const j = (y + dy) * W + ((x + dx + W) % W);
            if (src[j] >= 1e8) continue;
            n++; r += rgb[j * 3]; g += rgb[j * 3 + 1]; b += rgb[j * 3 + 2]; e += src[j];
          }
        }
        if (n >= 5) add.push([i, r / n, g / n, b / n, e / n]);
      }
    }
    for (const [i, r, g, b, e] of add) { rgb[i * 3] = r; rgb[i * 3 + 1] = g; rgb[i * 3 + 2] = b; ema[i] = e; }
  }
}

/**
 * Gaps between swaths (the dropped edge integrations leave strips up to ~10 cells wide): an empty cell with observed
 * cells on both sides along the same row or column within MAX_GAP cells is interpolated between them. The disk rim
 * has data on one side only, so it is not extended.
 */
const MAX_GAP = 14;
function bridgeGaps(rgb, ema) {
  const src = Float32Array.from(ema);
  const rgb0 = Float32Array.from(rgb);
  const dirs = [[0, 1], [1, 0]];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (src[i] < 1e8) continue;
      let best = null;
      for (const [dy, dx] of dirs) {
        let a = -1, b = -1, da = 0, db = 0;
        for (let t = 1; t <= MAX_GAP && a < 0; t++) {
          const yy = y - dy * t;
          if (yy < 0) break;
          const j = yy * W + ((x - dx * t + W * 4) % W);
          if (src[j] < 1e8) { a = j; da = t; }
        }
        for (let t = 1; t <= MAX_GAP && b < 0; t++) {
          const yy = y + dy * t;
          if (yy >= H) break;
          const j = yy * W + ((x + dx * t) % W);
          if (src[j] < 1e8) { b = j; db = t; }
        }
        if (a >= 0 && b >= 0 && (!best || da + db < best.d)) best = { a, b, da, db, d: da + db };
      }
      if (!best) continue;
      const wb = best.da / best.d;
      for (let k = 0; k < 3; k++) rgb[i * 3 + k] = rgb0[best.a * 3 + k] * (1 - wb) + rgb0[best.b * 3 + k] * wb;
      ema[i] = 1e7; // observed (interpolated), lower priority is irrelevant after the day is merged
    }
  }
}

/**
 * Mild local contrast on luminance only (hazy days read flat): add LOCAL x (luma - box-blurred luma) to all three
 * channels equally, so hue is untouched. Blur radius ~3 deg, computed over observed cells only.
 */
const LOCAL = Number(arg('local', 0.5));
function localContrast(rgb, ema, R = 12) {
  if (!LOCAL) return;
  const n = W * H;
  const luma = new Float32Array(n);
  const ok = new Float32Array(n);
  for (let i = 0; i < n; i++) if (ema[i] < 1e8) { luma[i] = (rgb[i * 3] + rgb[i * 3 + 1] + rgb[i * 3 + 2]) / 3; ok[i] = 1; }
  const blur = (a, b) => { // separable box blur with wrap in x
    const t = new Float32Array(n);
    for (let y = 0; y < H; y++) {
      let acc = 0;
      for (let x = -R; x <= R; x++) acc += a[y * W + ((x + W) % W)];
      for (let x = 0; x < W; x++) { t[y * W + x] = acc; acc += a[y * W + ((x + R + 1) % W)] - a[y * W + ((x - R + W) % W)]; }
    }
    for (let x = 0; x < W; x++) {
      let acc = 0;
      for (let y = -R; y <= R; y++) if (y >= 0 && y < H) acc += t[y * W + x];
      for (let y = 0; y < H; y++) { b[y * W + x] = acc; if (y + R + 1 < H) acc += t[(y + R + 1) * W + x]; if (y - R >= 0) acc -= t[(y - R) * W + x]; }
    }
  };
  const bl = new Float32Array(n);
  const bo = new Float32Array(n);
  blur(luma, bl);
  blur(ok, bo);
  for (let i = 0; i < n; i++) {
    if (!ok[i] || bo[i] < 30) continue;
    const d = LOCAL * (luma[i] - bl[i] / bo[i]);
    for (let k = 0; k < 3; k++) rgb[i * 3 + k] = Math.min(255, Math.max(0, rgb[i * 3 + k] + d));
  }
}

/** Morphological opening (min then max filter, square radius R, wrapping in x) of the observed mask: removes thin tongues and arcs. */
function openMask(ema, R = 3) {
  const n = W * H;
  let m = Uint8Array.from(ema, v => (v < 1e8 ? 1 : 0));
  const pass = (src, useMin) => {
    const t = new Uint8Array(n);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let r = useMin ? 1 : 0;
      for (let d = -R; d <= R; d++) { const v = src[y * W + ((x + d + W) % W)]; r = useMin ? r & v : r | v; }
      t[y * W + x] = r;
    }
    const o = new Uint8Array(n);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let r = useMin ? 1 : 0;
      for (let d = -R; d <= R; d++) { const yy = y + d; const v = yy < 0 || yy >= H ? (useMin ? 0 : 0) : t[yy * W + x]; r = useMin ? r & v : r | v; }
      o[y * W + x] = r;
    }
    return o;
  };
  m = pass(pass(m, true), false);
  for (let i = 0; i < n; i++) if (!m[i]) ema[i] = 1e9;
}

/** Drop observed connected patches (4-neighbour, wrapping in x) under MIN_PATCH cells: stray limb slivers. */
const MIN_PATCH = 600;
function dropSlivers(ema) {
  const n = W * H;
  const seen = new Uint8Array(n);
  let dropped = 0;
  for (let s0 = 0; s0 < n; s0++) {
    if (seen[s0] || ema[s0] >= 1e8) continue;
    const comp = [s0];
    seen[s0] = 1;
    for (let q = 0; q < comp.length; q++) {
      const i = comp[q];
      const y = (i / W) | 0, x = i % W;
      for (const [dy, dx] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (y + dy < 0 || y + dy >= H) continue;
        const j = (y + dy) * W + ((x + dx + W) % W);
        if (!seen[j] && ema[j] < 1e8) { seen[j] = 1; comp.push(j); }
      }
    }
    if (comp.length < MIN_PATCH) { for (const i of comp) ema[i] = 1e9; dropped += comp.length; }
  }
  return dropped;
}

// ---------------------------------------------------------------- main
const files = fs.readdirSync(path.join(CACHE, 'iuvs')).filter(f => /^mvn_iuv_l1b_apoapse-orbit\d+-muv_\d{8}T\d{6}_.*\.fits$/.test(f));
const byDay = new Map();
for (const f of files) {
  const m = f.match(/orbit(\d+)-muv_(\d{4})(\d{2})(\d{2})T/);
  const d = `${m[2]}-${m[3]}-${m[4]}`;
  if (!byDay.has(d)) byDay.set(d, new Map());
  const orbits = byDay.get(d);
  if (!orbits.has(m[1])) orbits.set(m[1], []);
  orbits.get(m[1]).push(f);
}

if (flag('wl')) {
  const f = [...byDay.values()][0].values().next().value[0];
  const sw = readSwath(fs.readFileSync(path.join(CACHE, 'iuvs', f)));
  console.log('IUVS MUV bin wavelengths (nm):', sw ? sw.wl.map(w => w.toFixed(1)).join(' ') : 'n/a');
  process.exit(0);
}

fs.mkdirSync(OUT, { recursive: true });
const frames = [];
let total = 0;
for (const date of dayRange(FROM, TO)) {
  const orbits = byDay.get(date);
  if (!orbits) { console.log(`  ${date}: no cached swaths, skipped`); continue; }
  const rgb = new Float32Array(W * H * 3);
  const emaMap = new Float32Array(W * H).fill(1e9);
  const lsList = [];
  let nOrbits = 0;
  for (const [, list] of orbits) {
    const px = [];
    for (const f of list) {
      try {
        const sw = readSwath(fs.readFileSync(path.join(CACHE, 'iuvs', f)), f);
        if (!sw) continue;
        for (const p of sw.px) px.push(p);
        if (Number.isFinite(sw.ls)) lsList.push(sw.ls);
      } catch (e) {
        console.warn(`  ${f}: ${e.message}`);
      }
    }
    if (px.length < 2000) continue;
    nOrbits++;
    const models = GEO ? [0, 1, 2].map(k => geometryModel(px, k)) : [0, 1, 2].map(() => () => 0);
    for (const p of px) p.n = [0, 1, 2].map(k => Math.log(p.v[k]) - models[k](p));
    // Instrument response varies smoothly along the slit (the long band rises ~30% and the short band stays flat
    // from one slit end to the other), which paints coloured stripes where swaths meet: remove each channel's
    // per-slit-pixel median residual (all swaths of an orbit sample every slit pixel over the same terrain mix)
    if (SLITFLAT) {
      for (let k = 0; k < 3; k++) {
        const byJ = Array.from({ length: SLIT }, () => []);
        for (const p of px) byJ[p.j].push(p.n[k]);
        const med = byJ.map(a => (a.length ? a.sort((x, y) => x - y)[a.length >> 1] : 0));
        const base = med.filter((_, j) => byJ[j].length).sort((x, y) => x - y)[0] ?? 0;
        const mean = med.reduce((a, b) => a + b, 0) / SLIT;
        for (const p of px) p.n[k] -= med[p.j] - mean + base * 0;
      }
    }
    if (SWATH_MATCH) for (let k = 0; k < 3; k++) swathMatch(px, k);
    // luminance = mean of the geometry-normalised log channels, stretched; chroma = each channel's departure from it
    // (ozone, ice, albedo colour), scaled to unit spread so every orbit gets the same colour strength
    const lum = new Float32Array(px.length);
    const sd = [0, 0, 0];
    px.forEach((p, i) => {
      lum[i] = (p.n[0] + p.n[1] + p.n[2]) / 3;
      for (let k = 0; k < 3; k++) sd[k] += (p.n[k] - lum[i]) ** 2;
    });
    for (let k = 0; k < 3; k++) sd[k] = Math.sqrt(sd[k] / px.length) || 1;
    const stretch = makeStretch(lum);
    px.forEach((p, i) => {
      const limb = Math.min(1, Math.max(0, (p.e - 70) / 10)); // haze white only for EMA > 70
      const L = 0.18 + 0.68 * Math.pow(stretch(lum[i]), 0.9) + LIMB * limb * limb;
      const fade = Math.min(1, Math.max(0, (75 - p.sza) / 20)); // chroma -> neutral from SZA 55 to 75 (grazing-sun dayglow)
      p.col = saturate([0, 1, 2].map(k => L + fade * (CHROMA[k] * Math.max(-2, Math.min(2, (p.n[k] - lum[i]) / sd[k])) + TINT[k])));
    });
    for (const p of px) {
      p.pen = edgePenalty(p);
      const col = p.col;
      footprint(p.c, (x, y) => {
        if (y < 0 || y >= H) return;
        const i = y * H * 0 + y * W + ((x % W) + W) % W;
        if (p.e + p.pen < emaMap[i]) {
          emaMap[i] = p.e + p.pen;
          rgb[i * 3] = col[0]; rgb[i * 3 + 1] = col[1]; rgb[i * 3 + 2] = col[2];
        }
      });
    }
  }
  if (!nOrbits) { console.log(`  ${date}: no usable pixels`); continue; }
  fillHoles(rgb, emaMap);
  bridgeGaps(rgb, emaMap);
  localContrast(rgb, emaMap);
  // ragged rim: drop observed cells that have fewer than 3 observed neighbours of 8
  const lonely = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (emaMap[i] >= 1e8) continue;
    let n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if ((!dx && !dy) || y + dy < 0 || y + dy >= H) continue;
      if (emaMap[(y + dy) * W + ((x + dx + W) % W)] < 1e8) n++;
    }
    if (n < 3) lonely.push(i);
  }
  for (const i of lonely) emaMap[i] = 1e9;
  openMask(emaMap);
  dropSlivers(emaMap);
  const rgba = Buffer.alloc(W * H * 4);
  let seen = 0;
  for (let i = 0; i < W * H; i++) {
    const ok = emaMap[i] < 1e8;
    if (ok) seen++;
    rgba[i * 4] = Math.round(rgb[i * 3]);
    rgba[i * 4 + 1] = Math.round(rgb[i * 3 + 1]);
    rgba[i * 4 + 2] = Math.round(rgb[i * 3 + 2]);
    rgba[i * 4 + 3] = ok ? 255 : 0;
  }
  const file = `${date}.webp`;
  const buf = await sharp(rgba, { raw: { width: W, height: H, channels: 4 } })
    .webp({ quality: QUALITY, alphaQuality: 100, effort: 5 })
    .toBuffer();
  fs.writeFileSync(path.join(OUT, file), buf);
  total += buf.length;
  const ls = lsList.reduce((a, b) => a + b, 0) / lsList.length;
  frames.push({ date, ls: Math.round(ls * 10) / 10, my: marsYear(date, ls), file, orbits: nOrbits, coverage: Math.round((seen / (W * H)) * 1000) / 1000 });
  console.log(`  ${date}: ${nOrbits} orbits, coverage ${(seen / (W * H) * 100).toFixed(0)}%, ${(buf.length / 1024).toFixed(0)} KB`);
}

const index = {
  id: 'iuvs-color-2025',
  title: 'MAVEN IUVS · UV colour · Oct–Dec 2025',
  source: 'iuvs',
  generated: new Date().toISOString(),
  width: W,
  height: H,
  lonWest: -180,
  latNorth: 90,
  rowOrder: 'north-first',
  format: 'webp',
  channels: CHANNELS,
  stretch: `per orbit: ln radiance minus a fitted SZA/EMA model per channel and a per-slit-pixel median; luminance = channel mean (${CLIP[0]}-${CLIP[1]} percentile clip, ${Math.round(EQ * 100)}% histogram equalisation + ${Math.round((1 - EQ) * 100)}% linear); colour from scaled channel departures, a tan tint and white limb haze; display imagery, not a measurement`,
  frames,
};
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index, null, 1));
upsertImagery('iuvs-color', index, { group: 'recent', after: 'iuvs-2025' });
if (matchLog.n) console.log(`  swath gain matching: ${matchLog.n} orbit-channels, rms ${(Math.sqrt(matchLog.sum2 / matchLog.n) * 100).toFixed(2)}%, max ${(matchLog.max * 100).toFixed(1)}%`);
console.log(`IUVS colour: ${frames.length} frames, ${(total / 1e6).toFixed(1)} MB`);
