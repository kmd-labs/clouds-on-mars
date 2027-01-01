#!/usr/bin/env node
/**
 * MAVEN IUVS apoapse mid-UV swaths -> a catalogue of TWILIGHT CLOUDS: clouds high enough to be still sunlit beyond
 * the day/night boundary, where the ground below is dark (one of the six classes of "Cloudspotting on Mars: Shapes";
 * Connour et al. 2020, doi:10.1029/2019GL084997, saw such bands past the evening terminator in the MY 34 dust storm).
 *
 * Input: the L1B apoapse MUV swaths cached by fetch-iuvs.mjs in scripts/.cache/iuvs/ (nothing is downloaded). Only
 * the [20 spectral x 50 slit x N integrations] cubes are used; the few 186 x 22 high-resolution files are skipped.
 *
 * Method
 *  1. Every on-disk pixel (minimum ray altitude 0) with solar zenith angle (SZA) > 78 is kept, with the mean radiance
 *     over 295-312 nm (the bins where scattered sunlight is brightest and NO nightglow and the CO/CO2+ auroral bands
 *     do not reach).
 *  2. Per orbit the pixels are put on a terminator grid: x = SZA (80-120 deg), y = azimuth around the subsolar point,
 *     both at 0.4 deg (24 km at the surface). Small gaps are closed; a 5 x 3 median smooths the grid.
 *  3. Background: the clear atmosphere's twilight glow only gets fainter away from the day side. For each row (fixed
 *     azimuth) the background at SZA z is the darkest smoothed value between SZA 90.8 and z. So only brightness that
 *     RISES again towards the night (a detached bright feature behind a darker gap) is left.
 *  4. Candidate cells: SZA >= 96, radiance > 25 kR, >= 1.35 x background and > 4 sigma above it (sigma = 1.5 kR and
 *     8% of the background, added in quadrature: the scatter and swath-gain level of the dark side). Connected groups
 *     of >= 20 cells, at least 3 cells in both directions, are candidates.
 *  5. Minimum height (a LOWER limit): for each pixel the smallest altitude h at which the point of the line of sight
 *     (spacecraft to surface intercept) at altitude h is sunlit, i.e. outside the shadow of a sphere of radius
 *     3389.5 km + s. s = 0 is the geometric limit (only the solid planet casts the shadow): at the surface point it
 *     reduces to h = R (1 / cos(z - 90 deg) - 1). In the UV the lower atmosphere (dust, CO2 Rayleigh scattering,
 *     ozone) blocks grazing sunlight too, so s = 20 km is also given; s is not measured here.
 *     'auto' marks candidates with a median emission angle <= 80 deg (not on the ragged limb) and a contrast >= 1.65.
 *     These two limits were chosen AFTER looking at all candidates, so they are not validated on unseen data.
 *  6. Every candidate was checked by eye against the class definition (JUDGED below). index.json lists only those
 *     accepted; rejected and unchecked candidates are kept in candidates.json.
 *
 * Pictures: per orbit with an accepted cloud, a grey equirectangular WebP (0.25 deg; row 0 = north; alpha 0 = not
 * observed, outside SZA 90.8-112 or seen at more than 82 deg from the vertical) of radiance MINUS the background of step 3, stretched as
 * 255 * sqrt((rad - background) / STRETCH_KR), the same for all pictures. The removed glow is reported per cloud as
 * `background_fraction` (share of the radiance inside the cloud that was subtracted). Positions are those of the line
 * of sight at the SURFACE (as in the other maps); a cloud at height h really lies about h x tan(emission angle) away,
 * towards the spacecraft (`lat_at_height`, `lon_at_height`).
 *
 * Limits
 *  - Only detached features are found. A cloud or band that joins the bright day side without a darker gap (textured
 *    haze at SZA 93-100 is common on the evening side) cannot be told from a variation of the glow and is left out.
 *    The catalogue is therefore far from complete, and no occurrence rate can be drawn from it.
 *  - Data only exist where the apoapse scans reach past the terminator; coverage beyond SZA 105 is ragged and noisy.
 *  - Water ice cannot be told from dust or CO2 ice with these bands.
 * Validation: by eye, by the author of the detector, not by a scientist and not blind. Of 16 candidates of steps 1-4,
 * 7 were accepted (44%). All 7 marked 'auto' are accepted ones (even days of the month: 5 of 5; odd days: 2 of 2).
 * The split is not a real hold-out, and the sample is far too small to ship an automatic class. In the accepted morning clouds the excess over nearby
 * dark sky has the spectrum of sunlight from 205 to 312 nm (no NO nightglow or auroral bands); the evening one lacks
 * the short wavelengths, as expected for a lower cloud seen through ozone.
 * Not shipped: of the 7 accepted, the one of 2025-10-16 (orbit 24615) is left out of index.json and has no picture
 * (NOT_SHIPPED below), so the app shows 6 clouds on 3 days. It stays in candidates.json.
 *
 * Each shipped cloud also gets `ellipse` = [lat, lon, a km, b km, bearing]: the box of its candidate cells along and
 * across the day/night boundary (surface positions, like the pictures), 15% wider; the app draws it as the outline.
 *
 * Usage: node scripts/build-twilight.mjs [--in scripts/.cache/iuvs] [--out src/assets/data/twilight] [--cache scripts/.cache/twilight]
 *        [--from 2025-10-01] [--to 2025-12-05] [--workers 4] [--force]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { ROOT, CACHE, arg, flag, marsYear } from './lib/util.mjs';
import { readFits, hdu, bintable } from './lib/fits.mjs';

const IN = path.resolve(arg('in', path.join(CACHE, 'iuvs')));
const OUT = path.resolve(arg('out', path.join(ROOT, 'src/assets/data/twilight')));
const STORE = path.resolve(arg('cache', path.join(CACHE, 'twilight')));
const FROM = arg('from', '2025-10-01');
const TO = arg('to', '2025-12-05');
const WORKERS = Math.min(4, Number(arg('workers', 4)));

const R = 3389.5;
const D = Math.PI / 180;
const SPEC = 20;
const SLIT = 50;
const STRIDE = 20; // cached floats per pixel
const Z0 = 80;
const ST = 0.4;
const NX = 100;
const NY = 900;
const X_BASE = 27; // SZA 90.8: the background starts here
const X_MIN = 40; // SZA 96: candidates from here
const MIN_RAD = 25; // kR
const MIN_RATIO = 1.35;
const MIN_CELLS = 20;
const SCREEN_KM = 20;
const STRETCH_KR = 600;

/**
 * By-eye verdicts, [orbit, lat, lon, accepted, note]; matched to the nearest candidate of that orbit within 6 deg.
 * "Accepted" = a discrete, cloud-like bright feature separated from the day side by darker sky; rejected = noise
 * streaks, broad variations of the glow, or too little contrast or structure to call it a cloud.
 */
const JUDGED = [
  [24513, 2.8, 25.2, false, 'small spot inside arc-shaped glow'],
  [24520, -14.9, 17.9, false, 'ragged edge of the disk (limb)'],
  [24533, -5.1, 37.4, false, 'diffuse, joins the glow; may be a cloud'],
  [24556, 35.5, -106.4, false, 'patchy structure next to the day side; may be a cloud'],
  [24566, -3.6, 80.5, false, 'ragged edge of the disk (limb)'],
  [24596, 2.8, -85.4, false, 'edge of the disk (limb)'],
  [24609, 43.1, -54.7, false, 'weak, patchy'],
  [24615, 48.8, -9.4, true, 'compact patch; the least distinct of the accepted'],
  [24629, 41.3, -39.5, false, 'faint patch in a uniform glow'],
  [24655, 36.5, 10.3, false, 'ragged edge of the disk (limb)'],
  [24917, -44.4, -137.4, true, 'bright compact cloud behind a dark gap'],
  [24924, -31.6, -149.2, true, 'one of four separate patches'],
  [24924, -39, -151.1, true, 'one of four separate patches'],
  [24924, -44.3, -147.7, true, 'one of four separate patches'],
  [24924, -48.2, -153, true, 'one of four separate patches'],
  [24931, -27.2, -165.5, true, 'elongated, structured band behind a dark gap']
];

/**
 * Accepted by the check above but deliberately left out of what the app gets, [orbit, why]: a second look at the
 * close-ups (also by AI) found it not distinct enough to put in front of a reader.
 */
const NOT_SHIPPED = [[24615, '2025-10-16, evening side: the least distinct of the accepted']];

const vec = (lat, lon) => [Math.cos(lat * D) * Math.cos(lon * D), Math.cos(lat * D) * Math.sin(lon * D), Math.sin(lat * D)];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const n = Math.hypot(...a); return [a[0] / n, a[1] / n, a[2] / n]; };
const latLon = v => { const u = unit(v); return [Math.asin(u[2]) / D, Math.atan2(u[1], u[0]) / D]; };
const frame = (slat, slon) => { const s = vec(slat, slon); const e = unit([-s[2] * s[0], -s[2] * s[1], 1 - s[2] * s[2]]); return { s, e, f: cross(s, e) }; };
const psiOf = (F, p) => Math.atan2(dot(p, F.f), dot(p, F.e)) / D;
const quantile = (a, q) => { const s = Float64Array.from(a).sort(); return s[Math.floor(q * (s.length - 1))]; };
const round = (v, n = 1) => Math.round(v * 10 ** n) / 10 ** n;

const fileDate = f => f.match(/_(\d{4})(\d{2})(\d{2})T/).slice(1).join('-');
const orbitOf = f => Number(f.match(/orbit(\d+)/)[1]);

/** Reduce one orbit's swaths to the pixels with SZA > 78 (cached). */
function reduceOrbit(orbit, files) {
  const bin = path.join(STORE, `${orbit}.bin`);
  const json = path.join(STORE, `${orbit}.json`);
  if (!flag('force') && fs.existsSync(json) && fs.existsSync(bin)) return;
  const rows = [];
  const swaths = [];
  for (const file of files) {
    const hd = readFits(fs.readFileSync(path.join(IN, file)));
    const [ns, nj, ni] = hd[0].dims;
    if (ns !== SPEC || nj !== SLIT) continue;
    const sw = swaths.length;
    const cube = hd[0].buf;
    const o = hd[0].dataOffset;
    const geo = bintable(hdu(hd, 'PixelGeometry'));
    const sc = bintable(hdu(hd, 'SpacecraftGeometry'));
    const obs = bintable(hdu(hd, 'Observation'));
    const it = bintable(hdu(hd, 'Integration'));
    const wlc = obs.column('WAVELENGTH');
    const wl = Array.from({ length: SPEC }, (_, s) => wlc.get(0, 25 * SPEC + s));
    const utcCol = it.column('UTC');
    const integrations = Array.from({ length: ni }, (_, i) => {
      let utc = '';
      for (let k = 0; k < utcCol.repeat; k++) { const ch = utcCol.get(i, k); if (ch) utc += String.fromCharCode(ch); }
      const g = n => sc.column(n).get(i, 0);
      return { utc: utc.trim(), sc: [g('SUB_SPACECRAFT_LAT'), g('SUB_SPACECRAFT_LON'), g('SPACECRAFT_ALT')], sun: [g('SUB_SOLAR_LAT'), g('SUB_SOLAR_LON')] };
    });
    swaths.push({ file, ls: obs.column('SOLAR_LONGITUDE').get(0), integrations });
    const sza = geo.column('PIXEL_SOLAR_ZENITH_ANGLE');
    const ema = geo.column('PIXEL_EMISSION_ANGLE');
    const mrh = geo.column('PIXEL_CORNER_MRH_ALT');
    const lat = geo.column('PIXEL_CORNER_LAT');
    const lon = geo.column('PIXEL_CORNER_LON');
    const lt = geo.column('PIXEL_LOCAL_TIME');
    const long = wl.map((w, s) => (w >= 294 ? s : -1)).filter(s => s >= 0);
    const mid = wl.map((w, s) => (w < 270 ? s : -1)).filter(s => s >= 0);
    const mean = (i, j, bins) => bins.reduce((a, s) => a + cube.readFloatBE(o + ((i * nj + j) * ns + s) * 4), 0) / bins.length;
    for (let i = 0; i < ni; i++) {
      for (let j = 0; j < nj; j++) {
        const z = sza.get(i, j);
        const la = lat.get(i, 4 + 5 * j);
        if (!(z > 78) || !Number.isFinite(la) || !(Math.abs(mrh.get(i, 4 + 5 * j)) < 0.5)) continue;
        const rad = mean(i, j, long);
        if (!Number.isFinite(rad)) continue;
        const r = [z, ema.get(i, j), la, lon.get(i, 4 + 5 * j), lt.get(i, j), sw, i, rad, mean(i, j, mid)];
        for (let c = 0; c < 4; c++) r.push(lat.get(i, c + 5 * j), lon.get(i, c + 5 * j));
        while (r.length < STRIDE) r.push(0);
        rows.push(r);
      }
    }
  }
  const data = new Float32Array(rows.length * STRIDE);
  rows.forEach((r, i) => data.set(r, i * STRIDE));
  fs.writeFileSync(bin, Buffer.from(data.buffer));
  fs.writeFileSync(json, JSON.stringify({ orbit, swaths }));
}

function loadOrbit(orbit) {
  const meta = JSON.parse(fs.readFileSync(path.join(STORE, `${orbit}.json`)));
  const b = fs.readFileSync(path.join(STORE, `${orbit}.bin`));
  return { ...meta, data: new Float32Array(b.buffer, b.byteOffset, b.length / 4) };
}

/** Minimum altitude (km) at which the line of sight of one pixel is sunlit, shadow radius R + screen; and that point. */
function litHeight(p, screen) {
  const S = vec(p.lat, p.lon).map(v => v * R);
  const C = vec(p.int.sc[0], p.int.sc[1]).map(v => v * (R + p.int.sc[2]));
  const d = unit([C[0] - S[0], C[1] - S[1], C[2] - S[2]]);
  const sun = vec(...p.int.sun);
  const b = dot(S, d);
  for (let h = 0; h <= 600; h += 1) {
    const t = -b + Math.sqrt(b * b - R * R + (R + h) ** 2);
    const P = [S[0] + t * d[0], S[1] + t * d[1], S[2] + t * d[2]];
    const along = dot(P, sun);
    if (along >= 0 || Math.sqrt((R + h) ** 2 - along * along) >= R + screen) return { h, P };
  }
  return { h: NaN, P: S };
}

/** Terminator grid of one orbit: mean radiance, position and pixel indices per (SZA, azimuth) cell, gaps closed. */
function gridOrbit(orbit) {
  const { swaths, data } = loadOrbit(orbit);
  const frames = swaths.map(s => s.integrations.map(t => frame(...t.sun)));
  const sum = Array.from({ length: 6 }, () => new Float64Array(NX * NY)); // n, rad, x, y, z, mid
  const pix = new Int32Array(NX * NY).fill(-1);
  for (let q = 0; q < data.length / STRIDE; q++) {
    const p = q * STRIDE;
    const z = data[p];
    if (z < Z0 - 2) continue;
    const F = frames[data[p + 5]][data[p + 6]];
    const cen = vec(data[p + 2], data[p + 3]);
    const pc = psiOf(F, cen);
    const quad = [];
    for (let c = 0; c < 4; c++) {
      if (!Number.isFinite(data[p + 9 + 2 * c]) || !Number.isFinite(data[p + 10 + 2 * c])) continue;
      const v = vec(data[p + 9 + 2 * c], data[p + 10 + 2 * c]);
      const dps = ((psiOf(F, v) - pc + 540) % 360) - 180;
      quad.push([(Math.acos(dot(v, F.s)) / D - Z0) / ST, (pc + dps + 180) / ST]);
    }
    const put = (x, y) => {
      if (x < 0 || x >= NX) return;
      const i = (((y % NY) + NY) % NY) * NX + x;
      sum[0][i]++; sum[1][i] += data[p + 7]; sum[2][i] += cen[0]; sum[3][i] += cen[1]; sum[4][i] += cen[2]; sum[5][i] += data[p + 8];
      pix[i] = q;
    };
    let hit = false;
    if (quad.length === 4) {
      const mx = quad.reduce((a, v) => a + v[0], 0) / 4;
      const my = quad.reduce((a, v) => a + v[1], 0) / 4;
      quad.sort((a, b) => Math.atan2(a[1] - my, a[0] - mx) - Math.atan2(b[1] - my, b[0] - mx));
      const xs = quad.map(v => v[0]);
      const ys = quad.map(v => v[1]);
      const x0 = Math.floor(Math.min(...xs)), x1 = Math.ceil(Math.max(...xs));
      const y0 = Math.floor(Math.min(...ys)), y1 = Math.ceil(Math.max(...ys));
      if (x1 - x0 < 20 && y1 - y0 < 30) {
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const inside = quad.every((a, e) => {
              const b = quad[(e + 1) % 4];
              return (b[0] - a[0]) * (y + 0.5 - a[1]) - (b[1] - a[1]) * (x + 0.5 - a[0]) >= 0;
            });
            if (inside) { put(x, y); hit = true; }
          }
        }
      }
    }
    if (!hit) put(Math.floor((z - Z0) / ST), Math.floor((pc + 180) / ST));
  }

  // roll the azimuth so that the largest empty stretch lies at the edge of the strip
  const has = Array.from({ length: NY }, (_, y) => { for (let x = 25; x < NX; x++) if (sum[0][y * NX + x]) return true; return false; });
  let start = 0, gap = 0;
  for (let s = 0; s < NY; s++) {
    let l = 0;
    while (l < NY && !has[(s + l) % NY]) l++;
    if (l > gap) { gap = l; start = s; }
  }
  const y0 = (start + gap) % NY;
  const h = NY - gap;
  const rad = new Float32Array(NX * h).fill(NaN);
  const mid = new Float32Array(NX * h).fill(NaN);
  const pos = new Float32Array(NX * h * 3);
  const idx = new Int32Array(NX * h).fill(-1);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < NX; x++) {
      const i = ((y + y0) % NY) * NX + x;
      const c = y * NX + x;
      if (!sum[0][i]) continue;
      rad[c] = sum[1][i] / sum[0][i];
      mid[c] = sum[5][i] / sum[0][i];
      pos.set([sum[2][i] / sum[0][i], sum[3][i] / sum[0][i], sum[4][i] / sum[0][i]], c * 3);
      idx[c] = pix[i];
    }
  }
  for (let pass = 0; pass < 2; pass++) {
    const src = Float32Array.from(rad);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < NX; x++) {
        const c = y * NX + x;
        if (!Number.isNaN(src[c])) continue;
        const n = [];
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx, yy = y + dy;
            if (xx >= 0 && xx < NX && yy >= 0 && yy < h && !Number.isNaN(src[yy * NX + xx])) n.push(yy * NX + xx);
          }
        }
        if (n.length < 4) continue;
        rad[c] = n.reduce((a, k) => a + src[k], 0) / n.length;
        mid[c] = n.reduce((a, k) => a + mid[k], 0) / n.length;
        for (let k = 0; k < 3; k++) pos[c * 3 + k] = n.reduce((a, q) => a + pos[q * 3 + k], 0) / n.length;
        idx[c] = idx[n[0]];
      }
    }
  }
  return { swaths, data, h, y0, rad, mid, pos, idx };
}

/** Steps 3 and 4: background, candidate cells and their connected groups. */
function detect(orbit) {
  const g = gridOrbit(orbit);
  const { h, rad } = g;
  if (h < 8) return { g, sm: null, bg: null, found: [], groups: [] };
  const sm = new Float32Array(NX * h).fill(NaN);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < NX; x++) {
      if (Number.isNaN(rad[y * NX + x])) continue;
      const v = [];
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const yy = y + dy, xx = x + dx;
          if (yy >= 0 && yy < h && xx >= 0 && xx < NX && !Number.isNaN(rad[yy * NX + xx])) v.push(rad[yy * NX + xx]);
        }
      }
      if (v.length >= 8) sm[y * NX + x] = quantile(v, 0.5);
    }
  }
  const bg = new Float32Array(NX * h).fill(NaN);
  const flagged = new Uint8Array(NX * h);
  for (let y = 0; y < h; y++) {
    let low = Infinity;
    for (let x = X_BASE; x < NX; x++) {
      const c = y * NX + x;
      if (!Number.isNaN(sm[c])) low = Math.min(low, sm[c]);
      if (low === Infinity) continue;
      bg[c] = Math.max(low, 0);
      const r = sm[c];
      if (x >= X_MIN && r > MIN_RAD && r >= MIN_RATIO * Math.max(bg[c], 1) && r - bg[c] > 4 * Math.hypot(1.5, 0.08 * bg[c])) flagged[c] = 1;
    }
  }
  const seen = new Uint8Array(NX * h);
  const found = [];
  const groups = []; // the grid cells of each candidate, in the order of `found`
  for (let s = 0; s < NX * h; s++) {
    if (!flagged[s] || seen[s]) continue;
    const cells = [];
    const stack = [s];
    seen[s] = 1;
    while (stack.length) {
      const c = stack.pop();
      cells.push(c);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const x = (c % NX) + dx, y = Math.floor(c / NX) + dy;
          if (x < 0 || x >= NX || y < 0 || y >= h) continue;
          const n = y * NX + x;
          if (flagged[n] && !seen[n]) { seen[n] = 1; stack.push(n); }
        }
      }
    }
    if (cells.length < MIN_CELLS) continue;
    const xs = cells.map(c => c % NX), ys = cells.map(c => Math.floor(c / NX));
    if (Math.max(...xs) - Math.min(...xs) < 2 || Math.max(...ys) - Math.min(...ys) < 2) continue;
    found.push(describe(orbit, g, bg, cells));
    groups.push(cells);
  }
  return { g, sm, bg, found, groups };
}

function describe(orbit, g, bg, cells) {
  const { rad, mid, pos, idx, data, swaths } = g;
  const weight = cells.map(c => Math.max(rad[c] - bg[c], 0));
  const total = weight.reduce((a, v) => a + v, 0);
  const centre = [0, 1, 2].map(k => cells.reduce((a, c, i) => a + pos[c * 3 + k] * weight[i], 0) / total);
  const xs = cells.map(c => c % NX), ys = cells.map(c => Math.floor(c / NX));
  const sza = xs.map(x => Z0 + (x + 0.5) * ST);
  const excess = cells.map((c, i) => weight[i] / Math.hypot(1.5, 0.08 * bg[c]));
  const px = cells.filter(c => idx[c] >= 0).map(c => {
    const p = idx[c] * STRIDE;
    return { ema: data[p + 1], lat: data[p + 2], lon: data[p + 3], lt: data[p + 4], int: swaths[data[p + 5]].integrations[data[p + 6]], weight: Math.max(rad[c] - bg[c], 0) };
  });
  const geom = px.map(p => litHeight(p, 0));
  const screened = px.map(p => litHeight(p, SCREEN_KM));
  const core = px.reduce((best, p, i) => (p.weight > px[best].weight ? i : best), 0);
  const high = [0, 1, 2].map(k => px.reduce((a, p, i) => a + unit(geom[i].P)[k] * p.weight, 0));
  const [lat, lon] = latLon(centre);
  const [latH, lonH] = latLon(high);
  const lt = quantile(px.map(p => p.lt), 0.5);
  const utc = px.map(p => p.int.utc).sort()[Math.floor(px.length / 2)];
  const z = quantile(sza, 0.5);
  return {
    orbit,
    ellipse: ellipseOf(cells.map(c => unit([pos[c * 3], pos[c * 3 + 1], pos[c * 3 + 2]])), unit(centre), vec(...px[core].int.sun)),
    utc,
    lat: round(lat),
    lon: round(lon),
    lat_at_height: round(latH),
    lon_at_height: round(lonH),
    side: lt < 12 ? 'morning' : 'evening',
    local_time_h: round(lt),
    length_along_km: Math.round((Math.max(...ys) - Math.min(...ys) + 1) * ST * D * R * Math.sin(z * D)),
    width_across_km: Math.round((Math.max(...xs) - Math.min(...xs) + 1) * ST * D * R),
    area_thousand_km2: Math.round((cells.length * (ST * D * R) ** 2 * Math.sin(z * D)) / 1000),
    sza_min: round(Math.min(...sza)),
    sza_max: round(Math.max(...sza)),
    emission_angle_deg: Math.round(quantile(px.map(p => p.ema), 0.5)),
    min_height_km: Math.round(quantile(geom.map(v => v.h), 0.5)),
    min_height_far_edge_km: Math.round(quantile(geom.map(v => v.h), 0.9)),
    min_height_core_km: geom[core].h,
    min_height_screened_km: Math.round(quantile(screened.map(v => v.h), 0.5)),
    radiance_kR: Math.round(quantile(cells.map(c => rad[c]), 0.5)),
    contrast: round(quantile(cells.map(c => rad[c] / Math.max(bg[c], 1)), 0.5), 2),
    snr: round(quantile(excess, 0.5)),
    background_fraction: round(cells.reduce((a, c) => a + bg[c], 0) / cells.reduce((a, c) => a + rad[c], 0), 2),
    // about 0.08-0.12 as in the sunlit atmosphere: scattered sunlight, not nightglow or aurora
    ratio_205_270_to_295_312: round(quantile(cells.map(c => mid[c] / rad[c]), 0.5), 3)
  };
}

/** The box of the cells along (a) and across (b) the day/night boundary, as an ellipse 15% wider than it. */
function ellipseOf(points, centre, sun) {
  const toSun = unit(sun.map((v, k) => v - dot(sun, centre) * centre[k])); // across the boundary
  const along = cross(centre, toSun);
  const span = axis => {
    const v = points.map(p => R * dot(p, axis));
    const lo = Math.min(...v), hi = Math.max(...v);
    return { mid: (lo + hi) / 2, half: (hi - lo) / 2 + (ST * D * R) / 2 };
  };
  const a = span(along), b = span(toSun);
  const mid = unit(centre.map((v, k) => v + (a.mid * along[k] + b.mid * toSun[k]) / R));
  const [lat, lon] = latLon(mid);
  const east = [-Math.sin(lon * D), Math.cos(lon * D), 0];
  const north = cross(mid, east);
  const bearing = (Math.atan2(dot(along, east), dot(along, north)) / D + 360) % 180;
  return [round(lat, 2), round(lon, 2), Math.round(a.half * 1.15), Math.round(b.half * 1.15), Math.round(bearing)];
}

/** Equirectangular picture of one orbit's twilight strip, background removed. */
async function picture(orbit, file) {
  const { g, bg } = detect(orbit);
  const { h, rad, data, swaths } = g;
  const W = 1440, H = 720;
  const val = new Float32Array(W * H).fill(NaN);
  // every pixel is painted into the cells its corners span, with the background of its terminator-grid cell
  const frames = swaths.map(s => s.integrations.map(t => frame(...t.sun)));
  const sum = new Float64Array(W * H), n = new Uint32Array(W * H);
  for (let q = 0; q < data.length / STRIDE; q++) {
    const p = q * STRIDE;
    const z = data[p];
    const x = Math.floor((z - Z0) / ST);
    if (x < X_BASE || z > 112 || data[p + 1] > 82) continue; // the last 8 deg before the limb are only ragged blocks
    const F = frames[data[p + 5]][data[p + 6]];
    const y = (((Math.floor((psiOf(F, vec(data[p + 2], data[p + 3])) + 180) / ST) - g.y0) % NY) + NY) % NY;
    if (y >= h || Number.isNaN(bg[y * NX + x])) continue;
    const v = Math.max(data[p + 7] - bg[y * NX + x], 0);
    const lon = data[p + 3];
    const lats = [data[p + 2]], lons = [0];
    for (let c = 0; c < 4; c++) {
      if (!Number.isFinite(data[p + 9 + 2 * c])) continue;
      lats.push(data[p + 9 + 2 * c]);
      lons.push(((data[p + 10 + 2 * c] - lon + 540) % 360) - 180);
    }
    const la0 = Math.min(...lats), la1 = Math.max(...lats), lo0 = Math.min(...lons), lo1 = Math.max(...lons);
    const big = la1 - la0 > 4 || lo1 - lo0 > 20;
    const r0 = Math.floor((90 - (big ? data[p + 2] : la1)) * 4), r1 = big ? r0 : Math.floor((90 - la0) * 4);
    const c0 = Math.floor((lon + (big ? 0 : lo0) + 180) * 4), c1 = big ? c0 : Math.floor((lon + lo1 + 180) * 4);
    for (let r = Math.max(0, r0); r <= Math.min(H - 1, r1); r++) {
      for (let c = c0; c <= c1; c++) {
        const i = r * W + (((c % W) + W) % W);
        sum[i] += v; n[i]++;
      }
    }
  }
  for (let i = 0; i < W * H; i++) if (n[i]) val[i] = sum[i] / n[i];
  // smallest longitude window holding all observed columns (it may cross 180)
  const used = Array.from({ length: W }, (_, c) => { for (let r = 0; r < H; r++) if (n[r * W + c]) return true; return false; });
  let start = 0, gap = 0;
  for (let s = 0; s < W; s++) {
    let l = 0;
    while (l < W && !used[(s + l) % W]) l++;
    if (l > gap) { gap = l; start = s; }
  }
  const left = (start + gap) % W, width = W - gap;
  let top = H, bottom = 0;
  for (let i = 0; i < W * H; i++) if (n[i]) { const r = Math.floor(i / W); top = Math.min(top, r); bottom = Math.max(bottom, r); }
  const height = bottom - top + 1;
  const rgba = Buffer.alloc(width * height * 4);
  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      const v = val[(r + top) * W + ((c + left) % W)];
      if (Number.isNaN(v)) continue;
      const u = Math.round(255 * Math.sqrt(Math.min(1, v / STRETCH_KR)));
      rgba.set([u, u, u, 255], (r * width + c) * 4);
    }
  }
  await sharp(rgba, { raw: { width, height, channels: 4 } }).webp({ quality: 85, alphaQuality: 90 }).toFile(file);
  const west = -180 + left / 4;
  return { file: path.basename(file), width, height, extent: { west, east: west + width / 4, north: 90 - top / 4, south: 90 - (top + height) / 4 } };
}

async function main() {
  fs.mkdirSync(STORE, { recursive: true });
  fs.mkdirSync(OUT, { recursive: true });
  const groups = new Map();
  for (const f of fs.readdirSync(IN).filter(f => f.endsWith('.fits')).sort()) {
    const date = fileDate(f);
    if (date < FROM || date > TO) continue;
    const o = orbitOf(f);
    if (!groups.has(o)) groups.set(o, []);
    groups.get(o).push(f);
  }
  const orbits = [...groups.keys()].sort((a, b) => a - b);

  const workerArg = arg('worker', null);
  if (workerArg !== null) {
    orbits.filter((_, i) => i % WORKERS === Number(workerArg)).forEach(o => reduceOrbit(o, groups.get(o)));
    return;
  }
  await Promise.all(Array.from({ length: WORKERS }, (_, k) => new Promise((resolve, reject) => {
    const child = fork(fileURLToPath(import.meta.url), [...process.argv.slice(2), '--worker', String(k)]);
    child.on('exit', code => (code ? reject(new Error(`worker ${k} failed`)) : resolve()));
  })));

  const candidates = [];
  let ls = new Map();
  for (const o of orbits) {
    const { g, found } = detect(o);
    if (g.swaths.length) ls.set(o, g.swaths[0].ls);
    candidates.push(...found);
  }
  for (const c of candidates) {
    c.date = c.utc.match(/^(\d{4})\/(\d{3})/) ? new Date(Date.UTC(Number(c.utc.slice(0, 4)), 0, Number(c.utc.slice(5, 8)))).toISOString().slice(0, 10) : c.utc.slice(0, 10);
    c.utc = `${c.date}T${c.utc.match(/(\d\d:\d\d:\d\d)/)[1]}Z`;
    c.judged = 'unchecked';
    c.auto = c.emission_angle_deg <= 80 && c.contrast >= 1.65;
  }
  for (const [orbit, lat, lon, ok, note] of JUDGED) {
    const near = candidates
      .filter(c => c.orbit === orbit)
      .map(c => ({ c, d: Math.hypot(c.lat - lat, (((c.lon - lon + 540) % 360) - 180) * Math.cos(lat * D)) }))
      .sort((a, b) => a.d - b.d)[0];
    if (near && near.d < 6) { near.c.judged = ok ? 'yes' : 'no'; near.c.note = note; }
  }

  for (const c of candidates) if (NOT_SHIPPED.some(([o]) => o === c.orbit)) c.shipped = false;
  const accepted = candidates.filter(c => c.judged === 'yes' && c.shipped !== false).sort((a, b) => a.utc.localeCompare(b.utc));
  // pictures of an earlier run that are no longer listed must not stay behind
  for (const f of fs.readdirSync(OUT)) if (f.endsWith('.webp')) fs.rmSync(path.join(OUT, f));
  const dates = [];
  for (const date of [...new Set(accepted.map(c => c.date))]) {
    const detections = accepted.filter(c => c.date === date);
    const images = [];
    for (const o of [...new Set(detections.map(c => c.orbit))]) {
      const image = await picture(o, path.join(OUT, `${date}-o${o}.webp`));
      images.push({ orbit: o, ...image });
      for (const c of detections.filter(c => c.orbit === o)) c.image = image.file;
    }
    const l = ls.get(detections[0].orbit);
    dates.push({ date, mars_year: marsYear(date, l), ls: round(l), detections, images });
  }
  const index = {
    id: 'iuvs-twilight',
    title: 'MAVEN IUVS twilight clouds',
    generated: new Date().toISOString(),
    credit: 'NASA / MAVEN / IUVS (PDS Atmospheres, L1B apoapse MUV); processing: KMD Labs',
    source: 'https://doi.org/10.17189/1518946',
    notes: [
      'A catalogue checked by eye, not a complete survey: only clouds separated from the day side by darker sky are listed.',
      'Heights are lower limits from the geometry of sunlight and line of sight. min_height_km assumes only the solid planet casts the shadow; min_height_screened_km assumes the lowest 20 km also block the ultraviolet.',
      'Checked by eye by AI; no scientist has checked the detections.',
      'One further accepted candidate (2025-10-16) is deliberately left out as the least distinct.',
      `Pictures show brightness above the twilight glow only: 255 * sqrt((radiance - background) / ${STRETCH_KR} kR), 295-312 nm.`
    ],
    dates
  };
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index, null, 1));
  fs.writeFileSync(path.join(STORE, 'candidates.json'), JSON.stringify(candidates, null, 1));
  console.log(`${orbits.length} orbits, ${candidates.length} candidates, ${accepted.length} shipped, ${dates.length} dates -> ${OUT}`);
}

// The worked example of the introduction (build-how-figures.mjs) uses the same steps
export { reduceOrbit, detect, NX, ST, Z0, R, X_BASE, X_MIN, MIN_RAD, MIN_RATIO };
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
