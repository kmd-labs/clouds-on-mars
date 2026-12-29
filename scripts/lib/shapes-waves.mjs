/**
 * Gravity-wave fields: rows of parallel bands. Local square windows (WIN_KM, sampled in km on the sphere) of the
 * band-passed field are Fourier transformed; a window counts as wavy when one wavelength and direction holds a
 * large share of its power. Neighbouring wavy windows that agree in direction and wavelength form a wave field.
 */
import { boxMean, KM_PER_DEG } from './shapes-grid.mjs';

/** bearing of a wave field = propagation axis (normal to the crests); a = half extent along it, b = across it. */
export const WAVE_PARAMS = {
  minAbsLat: 30, maxAbsLat: 62,
  winKm: 240, strideKm: 80, sampleKm: 7.5, highpassKm: 24,
  minLambda: 18, maxLambda: 48, minAmp: 0.008, minPeak: 0.25, maxHalfCorr: -0.2, minFullCorr: 0.15,
  maxDirDiff: 20, maxLambdaRatio: 1.3, minWindows: 3, minValid: 0.97,
  maxSurfaceCorr: 0.3, maxRepeatCorr: 0.4
};

const NS = 32;
const NF = 64;

function fft(re, im, off, step) {
  for (let i = 1, j = 0; i < NF; i++) {
    let bit = NF >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const a = off + i * step, b = off + j * step;
      let t = re[a]; re[a] = re[b]; re[b] = t;
      t = im[a]; im[a] = im[b]; im[b] = t;
    }
  }
  for (let len = 2; len <= NF; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < NF; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = off + (i + k) * step, b = off + (i + k + len / 2) * step;
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti;
        re[a] += tr; im[a] += ti;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}

const hann = Float64Array.from({ length: NS }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / NS));

/** Dominant wave of a NS x NS patch: { peak, lambda (km), bearing (deg, propagation axis, 0..180) }. */
function spectrum(patch, p, re, im) {
  re.fill(0);
  im.fill(0);
  let m = 0, ws = 0;
  for (let y = 0; y < NS; y++) for (let x = 0; x < NS; x++) { const w = hann[x] * hann[y]; m += w * patch[y * NS + x]; ws += w; }
  m /= ws;
  for (let y = 0; y < NS; y++) for (let x = 0; x < NS; x++) re[y * NF + x] = (patch[y * NS + x] - m) * hann[x] * hann[y];
  for (let y = 0; y < NS; y++) fft(re, im, y * NF, 1);
  for (let x = 0; x < NF; x++) fft(re, im, x, NF);
  const size = NF * p.sampleKm;
  let total = 0, best = 0, bx = 0, by = 0;
  for (let y = 0; y < NF; y++) {
    const fy = y < NF / 2 ? y : y - NF;
    for (let x = 0; x <= NF / 2; x++) {
      const f = Math.hypot(x, fy);
      if (f < size / 160 || f > size / 16) continue;
      const i = y * NF + x;
      const e = re[i] * re[i] + im[i] * im[i];
      total += e;
      const lambda = size / f;
      if (e > best && lambda >= p.minLambda && lambda <= p.maxLambda) { best = e; bx = x; by = fy; }
    }
  }
  if (!best) return null;
  let near = 0;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    let x = bx + dx, fy = by + dy;
    if (x < 0) { x = -x; fy = -fy; }
    const f = Math.hypot(x, fy);
    if (dx * dx + dy * dy > 4 || f < size / 160 || f > size / 16) continue;
    const i = ((fy + NF) % NF) * NF + x;
    near += re[i] * re[i] + im[i] * im[i];
  }
  // patch rows run north -> south, so north component of the wave vector is -by
  const bearing = ((Math.atan2(bx, -by) * 180) / Math.PI + 180) % 180;
  return { peak: near / total, lambda: size / Math.hypot(bx, by), bearing };
}

/** Correlation of the patch with itself shifted by `lag` samples along the wave vector (bilinear). */
function lagCorr(patch, s, lag) {
  const t = (s.bearing * Math.PI) / 180;
  const dx = Math.sin(t) * lag, dy = -Math.cos(t) * lag;
  let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0, n = 0;
  for (let y = 0; y < NS; y++) {
    const yy = y + dy;
    if (yy < 0 || yy > NS - 1) continue;
    const y0 = Math.min(NS - 2, Math.floor(yy)), fy = yy - y0;
    for (let x = 0; x < NS; x++) {
      const xx = x + dx;
      if (xx < 0 || xx > NS - 1) continue;
      const x0 = Math.min(NS - 2, Math.floor(xx)), fx = xx - x0;
      const i = y0 * NS + x0;
      const b = (patch[i] * (1 - fx) + patch[i + 1] * fx) * (1 - fy) + (patch[i + NS] * (1 - fx) + patch[i + NS + 1] * fx) * fy;
      const a = patch[y * NS + x];
      sa += a; sb += b; saa += a * a; sbb += b * b; sab += a * b; n++;
    }
  }
  return (sab - (sa * sb) / n) / Math.sqrt(Math.max(1e-12, (saa - (sa * sa) / n) * (sbb - (sb * sb) / n)));
}

/** Samples of field A on the window's km raster centred at (lat, lon); returns the share of unusable cells. */
function sample(g, A, ok, lat, lon, p, out) {
  let bad = 0;
  for (let y = 0; y < NS; y++) {
    const la = lat + ((NS / 2 - 0.5 - y) * p.sampleKm) / KM_PER_DEG;
    const r = Math.floor((90 - la) / g.step);
    const dlon = p.sampleKm / (KM_PER_DEG * Math.cos((la * Math.PI) / 180));
    for (let x = 0; x < NS; x++) {
      const lo = lon + (x - NS / 2 + 0.5) * dlon;
      const i = r * g.w + (((Math.floor((lo + 180) / g.step) % g.w) + g.w) % g.w);
      if (ok && !ok[i]) { bad++; out[y * NS + x] = 0; } else out[y * NS + x] = A[i];
    }
  }
  return bad / (NS * NS);
}

function corr(a, b) {
  const n = a.length;
  let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
  for (let i = 0; i < n; i++) { sa += a[i]; sb += b[i]; saa += a[i] * a[i]; sbb += b[i] * b[i]; sab += a[i] * b[i]; }
  return (sab - (sa * sb) / n) / Math.sqrt(Math.max(1e-12, (saa - (sa * sa) / n) * (sbb - (sb * sb) / n)));
}

export function wavyWindows({ g, F, ok, template }, p = WAVE_PARAMS) {
  // Band-passed surface template: windows over rugged fixed detail (canyons, crater fields) are not trusted
  const all = new Uint8Array(g.n).fill(1);
  const tLow = boxMean(g, template, all, p.highpassKm).mean;
  const T = new Float32Array(g.n);
  for (let i = 0; i < g.n; i++) T[i] = template[i] - tLow[i];
  const low = boxMean(g, F, ok, p.highpassKm).mean;
  const B = new Float32Array(g.n);
  for (let i = 0; i < g.n; i++) B[i] = ok[i] ? F[i] - low[i] : 0;
  const re = new Float64Array(NF * NF), im = new Float64Array(NF * NF), patch = new Float64Array(NS * NS), other = new Float64Array(NS * NS);
  const out = [];
  const maxLatStep = p.strideKm / KM_PER_DEG;
  for (let lat = -p.maxAbsLat; lat <= p.maxAbsLat; lat += maxLatStep) {
    const lonStep = maxLatStep / Math.cos((lat * Math.PI) / 180);
    for (let lon = -180; lon < 180 - lonStep / 2; lon += lonStep) {
      if (sample(g, B, ok, lat, lon, p, patch) > 1 - p.minValid) continue;
      let sum = 0, sq = 0;
      for (const v of patch) { sum += v; sq += v * v; }
      const amp = Math.sqrt(Math.max(0, sq / patch.length - (sum / patch.length) ** 2));
      if (amp < p.minAmp) continue;
      const s = spectrum(patch, p, re, im);
      if (!s || s.peak < p.minPeak) continue;
      // Periodic, not just striped: the patch must anticorrelate with itself half a wavelength along the
      // propagation axis and correlate again one wavelength along it
      const half = lagCorr(patch, s, s.lambda / 2 / p.sampleKm);
      const full = lagCorr(patch, s, s.lambda / p.sampleKm);
      if (half > p.maxHalfCorr || full < p.minFullCorr) continue;
      // Fixed surface detail (canyon walls, crater fields) showing through
      sample(g, T, null, lat, lon, p, other);
      const surf = Math.abs(corr(patch, other));
      if (surf > p.maxSurfaceCorr) continue;
      // Instrument striping repeats from one orbit swath to the next, weather does not
      let repeat = 0;
      for (const side of [-1, 1]) for (let d = 26; d <= 29; d += g.step) {
        if (sample(g, B, ok, lat, lon + side * d, p, other) > 0.25) continue;
        repeat = Math.max(repeat, corr(patch, other));
      }
      if (repeat > p.maxRepeatCorr) continue;
      out.push({ lat, lon, amp, half, full, surf, repeat, ...s });
    }
  }
  return out;
}

const axisDiff = (a, b) => { const d = Math.abs(a - b) % 180; return Math.min(d, 180 - d); };

export function waveFields(windows, p = WAVE_PARAMS) {
  // Every latitude is searched (the striped-day test needs the tropics); only mid-latitude fields are reported

  const seen = new Uint8Array(windows.length);
  const out = [];
  const near = (a, b) => {
    const x = ((((b.lon - a.lon) % 360) + 540) % 360 - 180) * KM_PER_DEG * Math.cos((a.lat * Math.PI) / 180);
    const y = (b.lat - a.lat) * KM_PER_DEG;
    return x * x + y * y <= (1.6 * p.strideKm) ** 2;
  };
  for (let s = 0; s < windows.length; s++) {
    if (seen[s]) continue;
    seen[s] = 1;
    const group = [windows[s]];
    for (let k = 0; k < group.length; k++) {
      const a = group[k];
      for (let j = 0; j < windows.length; j++) {
        const b = windows[j];
        if (seen[j] || Math.abs(a.lat - b.lat) > 3 || !near(a, b)) continue;
        if (axisDiff(a.bearing, b.bearing) > p.maxDirDiff || Math.max(a.lambda, b.lambda) / Math.min(a.lambda, b.lambda) > p.maxLambdaRatio) continue;
        seen[j] = 1;
        group.push(b);
      }
    }
    if (group.length < p.minWindows) continue;
    // Propagation axis: peak-weighted mean of the doubled angles
    let cx = 0, cy = 0, sw = 0, peak = 0, lambda = 0, half = 0, full = 0, amp = 0, lat = 0, dl = 0;
    for (const w of group) {
      cx += w.peak * Math.cos((w.bearing * Math.PI) / 90);
      cy += w.peak * Math.sin((w.bearing * Math.PI) / 90);
      sw += w.peak;
      peak += w.peak;
      lambda += w.lambda;
      half += w.half;
      full += w.full;
      amp += w.amp;
      lat += w.lat;
      dl += ((((w.lon - group[0].lon) % 360) + 540) % 360) - 180;
    }
    const bearing = ((Math.atan2(cy, cx) * 90) / Math.PI + 180) % 180;
    lat /= group.length;
    let lon = group[0].lon + dl / group.length;
    lon = ((lon + 540) % 360) - 180;
    const t = (bearing * Math.PI) / 180;
    let along = 0, across = 0;
    for (const w of group) {
      const x = ((((w.lon - lon) % 360) + 540) % 360 - 180) * KM_PER_DEG * Math.cos((lat * Math.PI) / 180);
      const y = (w.lat - lat) * KM_PER_DEG;
      along += (x * Math.sin(t) + y * Math.cos(t)) ** 2;
      across += (x * Math.cos(t) - y * Math.sin(t)) ** 2;
    }
    // Extent: filled-ellipse axes of the window centres, padded by half a stride on each side
    const a = 2 * Math.sqrt(along / group.length) + p.strideKm;
    const b = 2 * Math.sqrt(across / group.length) + p.strideKm;
    out.push({ type: 'wave', lat, lon, a, b, bearing, score: peak / group.length, lambda: lambda / group.length, n: group.length, surf: Math.max(...group.map(w => w.surf)), repeat: Math.max(...group.map(w => w.repeat)), half: half / group.length, full: full / group.length, amp: amp / group.length });
  }
  return out;
}

/**
 * Days with instrument striping (seen in MY34 around Ls 33 and Ls 176) give "waves" all over the disk, also in
 * the tropics. Real wave days have at most a couple of low-latitude fields, so such a day is not analysed.
 */
export const STRIPED_DAY = { maxLat: 30, fields: 3 };
export const stripedDay = fields => fields.filter(f => Math.abs(f.lat) < STRIPED_DAY.maxLat).length >= STRIPED_DAY.fields;

/** Wave fields of one day, or null when the day is striped. */
export function detectWaves(day, p = WAVE_PARAMS) {
  const fields = waveFields(wavyWindows(day, p), p);
  if (stripedDay(fields)) return null;
  return fields.filter(f => Math.abs(f.lat) >= p.minAbsLat);
}
