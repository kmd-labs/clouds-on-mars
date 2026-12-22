/**
 * The shared map grid and on-disk formats every source is resampled to.
 *
 * Grid: 720 x 360 equirectangular, 0.5 deg cells, row 0 = north (89.75 N), col 0 = 179.75 W.
 *
 * Intermediate day planes (scripts/.cache/planes/<source>/): `<YYYY-MM-DD>.json` (date, ls, my, units)
 * plus one Float32 `.f32` file per field (NaN = no data). Builders read these to merge sources and to
 * build the climatology without re-reading the raw products.
 *
 * Shipped datasets (src/assets/data/datasets/<id>/): `meta.json` plus `chunk-NN.bin.gz`; each frame is
 * `planes.length` Uint8 planes of W*H bytes:
 *   value: 255 = no data, else value = byte * encoding.scale (physical units, see encoding.unit)
 *   cap:   polar surface-ice fraction, byte / 200 (option B: steady seasonal cap, observed edges)
 *   capd:  cap edge change over the last 10 days, (byte - 128) / 127 (+ growing, - retreating)
 *   dust:  optional, same encoding rule with encoding.dustScale
 *   co2:   optional, same encoding rule with encoding.co2Scale
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { CACHE, ROOT } from './util.mjs';

export const W = 720;
export const H = 360;
export const STEP = 0.5;
export const N = W * H;
/** Frames per chunk file. Small chunks keep the first frame and each playback step cheap (~0.6-1 MB). */
export const CHUNK = 8;

/** Grid cell of a lat/lon (lon in -180..180 or 0..360), or -1 outside. */
export function cellOf(lat, lon) {
  if (!(lat >= -90 && lat <= 90) || !Number.isFinite(lon)) return -1;
  let l = ((lon + 180) % 360 + 360) % 360; // 0..360 from 180 W
  const col = Math.min(W - 1, Math.floor(l / STEP));
  const row = Math.min(H - 1, Math.floor((90 - lat) / STEP));
  return row * W + col;
}
export const latOfRow = row => 90 - (row + 0.5) * STEP;
export const lonOfCol = col => -180 + (col + 0.5) * STEP;

// ------------------------------------------------------------------ day planes

const planeDir = source => path.join(CACHE, 'planes', source);

export function writeDayPlanes(source, date, info, fields) {
  const dir = planeDir(source);
  fs.mkdirSync(dir, { recursive: true });
  for (const [k, arr] of Object.entries(fields)) fs.writeFileSync(path.join(dir, `${date}.${k}.f32`), Buffer.from(arr.buffer));
  fs.writeFileSync(path.join(dir, `${date}.json`), JSON.stringify({ date, ...info, fields: Object.keys(fields) }));
}

export function hasDayPlanes(source, date) {
  return fs.existsSync(path.join(planeDir(source), `${date}.json`));
}

export function readDayPlanes(source, date) {
  const dir = planeDir(source);
  const jf = path.join(dir, `${date}.json`);
  if (!fs.existsSync(jf)) return null;
  const info = JSON.parse(fs.readFileSync(jf, 'utf8'));
  const fields = {};
  for (const k of info.fields) {
    const b = fs.readFileSync(path.join(dir, `${date}.${k}.f32`));
    fields[k] = new Float32Array(b.buffer, b.byteOffset, b.length / 4);
  }
  return { info, fields };
}

export function listDayPlanes(source) {
  const dir = planeDir(source);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).map(f => f.slice(0, 10)).sort();
}

// ------------------------------------------------------------------ climatology (built by build-climatology.mjs)

export const CLIM_BIN = 5; // deg Ls
export const lsBin = ls => Math.floor((((ls % 360) + 360) % 360) / CLIM_BIN);

export function readClimatology(bin) {
  const f = path.join(CACHE, 'planes', 'climatology', `ls${String(bin).padStart(2, '0')}.json`);
  if (!fs.existsSync(f)) return null;
  const d = readDayPlanes('climatology', `ls${String(bin).padStart(2, '0')}`);
  return d;
}

// ------------------------------------------------------------------ polar caps (option B: standard)

const climCache = new Map();
const capFreqOf = bin => {
  if (!climCache.has(bin)) climCache.set(bin, readClimatology(bin)?.fields.capFreq ?? null);
  return climCache.get(bin);
};

/** Subsolar latitude (deg) for a solar longitude; Mars obliquity 25.19 deg. */
const subsolarLat = ls => (Math.asin(Math.sin((25.19 * Math.PI) / 180) * Math.sin((ls * Math.PI) / 180)) * 180) / Math.PI;

/** Seasonal cap envelope for any Ls: MY34-36 cap frequency, linearly interpolated between 5 deg bins. */
function seasonalCap(ls) {
  const x = (((ls % 360) + 360) % 360) / CLIM_BIN - 0.5; // bin centres at 2.5, 7.5, ... deg
  const b0 = ((Math.floor(x) % 72) + 72) % 72;
  const b1 = (b0 + 1) % 72;
  const t = x - Math.floor(x);
  const a = capFreqOf(b0);
  const b = capFreqOf(b1);
  const out = new Float32Array(N);
  if (a || b) for (let i = 0; i < N; i++) out[i] = (a ? a[i] : b[i]) * (1 - t) + (b ? b[i] : a[i]) * t;
  // Polar night: MARCI cannot see the surface, but with no sunlight it cools to the CO2 frost point and
  // the seasonal cap covers it. Cells poleward of 90 - |subsolar lat| in the winter hemisphere get ice.
  const dec = subsolarLat(ls);
  const nightEdge = 90 - Math.abs(dec);
  if (Math.abs(dec) > 1) {
    for (let row = 0; row < H; row++) {
      const lat = latOfRow(row);
      if (dec < 0 ? lat < nightEdge : lat > -nightEdge) continue;
      for (let col = 0; col < W; col++) out[row * W + col] = 1;
    }
  }
  return out;
}

/**
 * Polar caps (option B, the standard for every dataset): caps stay steady and only their edges move.
 *  1. Start from the seasonal envelope (MY34-36 cap frequency at this Ls, interpolated between bins), so a
 *     cap only shrinks or vanishes when the season does.
 *  2. In the edge band (envelope between 0.1 and 0.9) take the latest observation from the last
 *     `windowDays` days when the source observes caps (MARCI); the interior is never flickered by noise.
 *  3. Smooth each pixel over +-`smoothDays` days.
 * Returns per day { frac: cap fraction 0..1, change: frac minus frac `changeDays` earlier }.
 * `observedCap(day)` returns { cap: 0/1, seen: 0/1 } Float32 planes or null.
 */
export function compositeCaps(days, observedCap, { windowDays = 20, smoothDays = 5, changeDays = 10 } = {}) {
  // Daily caps as bytes (0..255) to keep 600+ days in memory
  const raw = [];
  const last = new Uint8Array(N);
  const lastT = new Float64Array(N).fill(-Infinity);
  for (const d of days) {
    const t = Date.parse(d.date);
    const obs = observedCap(d);
    if (obs) for (let i = 0; i < N; i++) if (obs.seen[i]) { last[i] = obs.cap[i] >= 0.5 ? 255 : 0; lastT[i] = t; }
    const env = seasonalCap(d.ls);
    const cap = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      const e = env[i];
      cap[i] = e > 0.1 && e < 0.9 && t - lastT[i] <= windowDays * 86400000 ? last[i] : Math.round(e * 255);
    }
    raw.push({ t, cap });
  }
  // Centred running mean over +-smoothDays (sliding window over the sorted days)
  const frac = [];
  const sum = new Float64Array(N);
  let lo = 0;
  let hi = -1;
  for (let k = 0; k < raw.length; k++) {
    while (hi + 1 < raw.length && raw[hi + 1].t - raw[k].t <= smoothDays * 86400000) {
      hi++;
      for (let i = 0; i < N; i++) sum[i] += raw[hi].cap[i];
    }
    while (raw[k].t - raw[lo].t > smoothDays * 86400000) {
      for (let i = 0; i < N; i++) sum[i] -= raw[lo].cap[i];
      lo++;
    }
    const n = hi - lo + 1;
    const f = new Uint8Array(N);
    for (let i = 0; i < N; i++) f[i] = Math.round(sum[i] / n);
    frac.push(f);
  }
  return frac.map((f, k) => {
    let ref = 0;
    for (let j = k; j >= 0; j--) if (raw[k].t - raw[j].t >= changeDays * 86400000) { ref = j; break; }
    const fr = new Float32Array(N);
    const change = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      fr[i] = f[i] / 255;
      change[i] = (f[i] - frac[ref][i]) / 255;
    }
    return { frac: fr, change };
  });
}

// ------------------------------------------------------------------ shipped dataset writer

const encode = (arr, scale) => {
  const out = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const v = arr ? arr[i] : NaN;
    out[i] = Number.isFinite(v) ? Math.max(0, Math.min(254, Math.round(v / scale))) : 255;
  }
  return out;
};

export const BASELINE_BIN = 5; // deg Ls

/**
 * Seasonal baseline: per Ls bin, the mean of the dataset's OWN observed values over every day whose Ls falls
 * in the bin (a single-year dataset gives a ~10-sol average, not a multi-year climatology), plus how many days
 * observed each cell. One file `baseline-NN.bin.gz` per bin (NN = bin number), holding the planes [value, count, <dust>, <co2>] of W*H bytes,
 * encoded like the frames (count = days observed, capped at 254; 255 = none).
 */
function writeBaseline(out, spec, days, extras, binDeg = spec.baselineBinDeg ?? BASELINE_BIN) {
  const fields = ['value', ...extras];
  const planes = ['value', 'count', ...extras];
  const byBin = new Map();
  for (const d of days) {
    const b = Math.floor((((d.ls % 360) + 360) % 360) / binDeg);
    if (!byBin.has(b)) byBin.set(b, []);
    byBin.get(b).push(d);
  }
  const order = [...byBin.keys()].sort((a, b) => a - b);
  const bins = [];
  let total = 0;
  order.forEach(b => {
    const ds = byBin.get(b);
    const bin = Buffer.alloc(N * planes.length);
    const base = 0;
    fields.forEach(k => {
      const sum = new Float64Array(N);
      const cnt = new Uint16Array(N);
      for (const d of ds) {
        const a = d[k];
        if (!a) continue;
        for (let i = 0; i < N; i++) if (Number.isFinite(a[i])) { sum[i] += a[i]; cnt[i]++; }
      }
      const mean = new Float32Array(N);
      for (let i = 0; i < N; i++) mean[i] = cnt[i] ? sum[i] / cnt[i] : NaN;
      const scale = k === 'value' ? spec.encoding.scale : spec.encoding[`${k}Scale`];
      bin.set(encode(mean, scale), base + planes.indexOf(k) * N);
      if (k === 'value') {
        const c = new Uint8Array(N);
        for (let i = 0; i < N; i++) c[i] = cnt[i] ? Math.min(254, cnt[i]) : 255;
        bin.set(c, base + N);
      }
    });
    const gz = zlib.gzipSync(bin, { level: 9 });
    const file = `baseline-${String(b).padStart(2, '0')}.bin.gz`;
    fs.writeFileSync(path.join(out, file), gz);
    total += gz.length;
    bins.push({ lsFrom: b * binDeg, lsTo: (b + 1) * binDeg, days: ds.length, file, bytes: gz.length });
  });
  console.log(`  baseline ${spec.id}: ${bins.length} bins of ${binDeg} deg, ${(total / 1e6).toFixed(2)} MB`);
  return { binDeg, bytes: total, planes, bins };
}

export const BASELINE30_HALF = 15; // days either side of the bin's centre date
const SMOOTH = [1, Math.exp(-0.5), Math.exp(-2)]; // Gaussian, sigma = 1 cell, radius 2 cells

/** Day number (UTC) of a YYYY-MM-DD[...] date string. */
const dayNum = s => Date.parse(`${String(s).slice(0, 10)}T00:00:00Z`) / 864e5;
const isoOf = n => new Date(Math.round(n) * 864e5).toISOString().slice(0, 10);

/**
 * Count-weighted Gaussian smoothing of `mean` (NaN = empty) by observation counts `cnt`: longitude periodic, no wrap over the poles.
 * Observed cells get the weighted mean of their neighbours' observed values; an empty cell is filled only when it sits in a
 * run of at most 2 empty cells (along a row or a column) bounded by observed cells, so nothing grows into unobserved areas.
 * Returns { out: Float32Array, filled: Uint8Array (1 = hole filled) }.
 */
function smoothWeighted(mean, cnt) {
  const num = new Float32Array(N);
  const den = new Float32Array(N);
  for (let i = 0; i < N; i++) if (cnt[i]) { num[i] = mean[i] * cnt[i]; den[i] = cnt[i]; }
  const pass = (src, horizontal) => {
    const dst = new Float32Array(N);
    for (let r = 0; r < H; r++) {
      for (let c = 0; c < W; c++) {
        let a = 0;
        for (let k = -2; k <= 2; k++) {
          let rr = r;
          let cc = c;
          if (horizontal) cc = (c + k + W) % W;
          else { rr = r + k; if (rr < 0 || rr >= H) continue; }
          a += SMOOTH[Math.abs(k)] * src[rr * W + cc];
        }
        dst[r * W + c] = a;
      }
    }
    return dst;
  };
  const sn = pass(pass(num, true), false);
  const sd = pass(pass(den, true), false);
  // Holes: empty runs of length <= 2 bounded on both ends by observed cells
  const hole = new Uint8Array(N);
  const markRuns = (len, at) => {
    for (let line = 0; line < (len === W ? H : W); line++) {
      const idx = j => at(line, j);
      let j = 0;
      while (j < len) {
        if (cnt[idx(j)]) { j++; continue; }
        let e = j;
        while (e < len && !cnt[idx(e)]) e++;
        const run = e - j;
        const before = j > 0 ? cnt[idx(j - 1)] : len === W ? cnt[idx(len - 1)] : 0;
        const after = e < len ? cnt[idx(e)] : len === W ? cnt[idx(0)] : 0;
        if (run <= 2 && before && after && !(j === 0 && e === len)) for (let q = j; q < e; q++) hole[idx(q)] = 1;
        j = e;
      }
    }
  };
  markRuns(W, (r, j) => r * W + j);
  markRuns(H, (c, j) => j * W + c);
  const out = new Float32Array(N).fill(NaN);
  const filled = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if ((cnt[i] || hole[i]) && sd[i] > 0) {
      out[i] = sn[i] / sd[i];
      if (!cnt[i]) filled[i] = 1;
    }
  }
  return { out, filled, weight: sd };
}

/**
 * 30-day seasonal baseline: for every 5 deg Ls bin of `writeBaseline`, the mean of all of the dataset's observations dated within
 * +-15 days of the bin's centre date (mean date of the bin's frames), lightly smoothed in space (see smoothWeighted).
 * Same file layout as the 10-day bins ([value, count, <dust>, <co2>]); `count` = days observing the cell before smoothing
 * (a filled hole gets the rounded mean weight of its neighbours, at least 1). Files `baseline30-NN.bin.gz`.
 */
function writeBaseline30(out, spec, days, extras, binDeg = spec.baselineBinDeg ?? BASELINE_BIN) {
  const fields = ['value', ...extras];
  const planes = ['value', 'count', ...extras];
  const lsBinOf = d => Math.floor((((d.ls % 360) + 360) % 360) / binDeg);
  const byBin = new Map();
  for (const d of days) {
    const b = lsBinOf(d);
    if (!byBin.has(b)) byBin.set(b, []);
    byBin.get(b).push(d);
  }
  const order = [...byBin.keys()].sort((a, b) => a - b);
  const bins = [];
  let total = 0;
  for (const b of order) {
    const own = byBin.get(b);
    const centre = own.reduce((a, d) => a + dayNum(d.date), 0) / own.length;
    const win = days.filter(d => Math.abs(dayNum(d.date) - centre) <= BASELINE30_HALF);
    const bin = Buffer.alloc(N * planes.length);
    for (const k of fields) {
      const sum = new Float64Array(N);
      const cnt = new Uint16Array(N);
      for (const d of win) {
        const a = d[k];
        if (!a) continue;
        for (let i = 0; i < N; i++) if (Number.isFinite(a[i])) { sum[i] += a[i]; cnt[i]++; }
      }
      const mean = new Float32Array(N);
      for (let i = 0; i < N; i++) mean[i] = cnt[i] ? sum[i] / cnt[i] : NaN;
      const { out: sm, filled, weight } = smoothWeighted(mean, cnt);
      const scale = k === 'value' ? spec.encoding.scale : spec.encoding[`${k}Scale`];
      bin.set(encode(sm, scale), planes.indexOf(k) * N);
      if (k === 'value') {
        const c = new Uint8Array(N);
        for (let i = 0; i < N; i++) {
          if (cnt[i]) c[i] = Math.min(254, cnt[i]);
          else if (filled[i]) c[i] = Math.max(1, Math.min(254, Math.round(weight[i] / 4)));
          else c[i] = 255;
        }
        bin.set(c, N);
      }
    }
    const gz = zlib.gzipSync(bin, { level: 9 });
    const file = `baseline30-${String(b).padStart(2, '0')}.bin.gz`;
    fs.writeFileSync(path.join(out, file), gz);
    total += gz.length;
    bins.push({
      lsFrom: b * binDeg,
      lsTo: (b + 1) * binDeg,
      days: win.length,
      date: isoOf(centre),
      dateFrom: isoOf(centre - BASELINE30_HALF),
      dateTo: isoOf(centre + BASELINE30_HALF),
      file,
      bytes: gz.length
    });
  }
  console.log(`  baseline30 ${spec.id}: ${bins.length} bins, ${(total / 1e6).toFixed(2)} MB`);
  return { binDeg, windowDays: 2 * BASELINE30_HALF, smoothing: { sigmaCells: 1, radiusCells: 2 }, bytes: total, planes, bins };
}

/**
 * days: [{ date, ls, my, value: Float32, dust?: Float32, co2?: Float32, cap: Uint8, extra?: {} }] sorted by date.
 * spec: { id, title, encoding: { scale, unit, displayMax, <dust|co2>Scale?, <dust|co2>Unit?, <dust|co2>DisplayMax? } }
 */
export function writeDataset(spec, days) {
  const out = path.join(ROOT, 'src/assets/data/datasets', spec.id);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const extras = ['dust', 'co2'].filter(k => days.some(d => d[k]));
  const planes = ['value', 'cap', 'capd', ...extras];
  const meta = {
    ...spec,
    generated: new Date().toISOString(),
    grid: { width: W, height: H, step: STEP, lon0: -180 + STEP / 2, lat0: 90 - STEP / 2, rowOrder: 'north-first' },
    encoding: { noData: 255, planes, ...spec.encoding },
    chunks: [],
    frames: []
  };
  for (let c = 0; c * CHUNK < days.length; c++) {
    const part = days.slice(c * CHUNK, (c + 1) * CHUNK);
    const file = `chunk-${String(c).padStart(2, '0')}.bin.gz`;
    const bin = Buffer.alloc(part.length * N * planes.length);
    part.forEach((d, i) => {
      const base = i * N * planes.length;
      bin.set(encode(d.value, spec.encoding.scale), base);
      const cap = new Uint8Array(N);
      const capd = new Uint8Array(N).fill(128);
      if (d.cap) {
        for (let k = 0; k < N; k++) {
          cap[k] = Math.round(Math.max(0, Math.min(1, d.cap.frac[k])) * 200);
          capd[k] = Math.round(128 + Math.max(-1, Math.min(1, d.cap.change[k])) * 127);
        }
      }
      bin.set(cap, base + N);
      bin.set(capd, base + 2 * N);
      extras.forEach((k, e) => bin.set(encode(d[k], spec.encoding[`${k}Scale`]), base + (3 + e) * N));
    });
    const gz = zlib.gzipSync(bin, { level: 9 });
    fs.writeFileSync(path.join(out, file), gz);
    meta.chunks.push({ file, frames: part.length, bytes: gz.length });
    part.forEach((d, i) => {
      let valid = 0;
      let sum = 0;
      for (let k = 0; k < N; k++) if (Number.isFinite(d.value[k])) { valid++; sum += d.value[k]; }
      meta.frames.push({
        id: d.id ?? d.date,
        date: d.date,
        ls: +d.ls.toFixed(2),
        my: d.my,
        coverage: +(valid / N).toFixed(3),
        mean: valid ? +(sum / valid).toFixed(4) : null,
        chunk: meta.chunks.length - 1,
        slot: i,
        ...(d.extra ?? {})
      });
    });
  }
  meta.baseline = writeBaseline(out, spec, days, extras);
  meta.baseline30 = writeBaseline30(out, spec, days, extras);
  fs.writeFileSync(path.join(out, 'meta.json'), JSON.stringify(meta));
  const total = meta.chunks.reduce((a, c) => a + c.bytes, 0);
  console.log(`dataset ${spec.id}: ${meta.frames.length} frames, ${(total / 1e6).toFixed(1)} MB`);
  return meta;
}
