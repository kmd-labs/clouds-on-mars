/**
 * Equirectangular grids in kilometres for the cloud-shape detectors (scripts/build-shapes.mjs).
 * A grid is { w, h, step } covering the globe, row 0 = north, col 0 = 180 W. Distances are taken on the
 * sphere with cos-latitude scaling of longitude, so windows and sizes are in km, never in map pixels.
 */
export const R_MARS = 3389.5;
export const KM_PER_DEG = (R_MARS * Math.PI) / 180;

export function makeGrid(w) {
  const h = w / 2;
  const step = 360 / w;
  const lat = new Float64Array(h);
  const cos = new Float64Array(h);
  for (let r = 0; r < h; r++) {
    lat[r] = 90 - (r + 0.5) * step;
    cos[r] = Math.cos((lat[r] * Math.PI) / 180);
  }
  return { w, h, step, n: w * h, lat, cos, dy: step * KM_PER_DEG };
}

/** Half-width in columns of a window of radius `km` in row r. */
const colRadius = (g, r, km) => Math.max(1, Math.min(g.w >> 3, Math.round(km / (g.dy * Math.max(0.05, g.cos[r])))));

/**
 * Normalised box mean of `v` over a (2 km x 2 km) window, using only cells where `ok` is set.
 * Returns { mean, frac } (frac = share of the window that is ok).
 */
export function boxMean(g, v, ok, km) {
  const { w, h } = g;
  const sum = new Float32Array(g.n);
  const cnt = new Float32Array(g.n);
  const tot = new Float32Array(h);
  for (let r = 0; r < h; r++) {
    const k = colRadius(g, r, km);
    const o = r * w;
    let s = 0, c = 0;
    for (let x = -k; x <= k; x++) {
      const i = o + ((x + w) % w);
      if (ok[i]) { s += v[i]; c++; }
    }
    const inv = 1 / (2 * k + 1);
    for (let x = 0; x < w; x++) {
      sum[o + x] = s * inv;
      cnt[o + x] = c * inv;
      let a = x + k + 1; if (a >= w) a -= w;
      let b = x - k; if (b < 0) b += w;
      if (ok[o + a]) { s += v[o + a]; c++; }
      if (ok[o + b]) { s -= v[o + b]; c--; }
    }
  }
  const ky = Math.max(1, Math.round(km / g.dy));
  const mean = new Float32Array(g.n);
  const frac = new Float32Array(g.n);
  const s = new Float64Array(w);
  const c = new Float64Array(w);
  let rows = 0;
  const add = (r, sign) => {
    const o = r * w;
    for (let x = 0; x < w; x++) { s[x] += sign * sum[o + x]; c[x] += sign * cnt[o + x]; }
    rows += sign;
  };
  for (let r = 0; r < ky && r < h; r++) add(r, 1);
  for (let r = 0; r < h; r++) {
    if (r + ky < h) add(r + ky, 1);
    if (r - ky - 1 >= 0) add(r - ky - 1, -1);
    const o = r * w;
    for (let x = 0; x < w; x++) {
      frac[o + x] = c[x] / rows;
      mean[o + x] = c[x] > 1e-6 ? s[x] / c[x] : 0;
    }
  }
  return { mean, frac };
}

/** Erode a 0/1 mask by `km` (square window). */
export function erode(g, ok, km) {
  const off = new Uint8Array(g.n);
  for (let i = 0; i < g.n; i++) off[i] = ok[i] ? 0 : 1;
  const near = dilate(g, off, km);
  const out = new Uint8Array(g.n);
  for (let i = 0; i < g.n; i++) out[i] = near[i] ? 0 : 1;
  return out;
}

/** Dilate a 0/1 mask by `km` (square window). */
export function dilate(g, on, km) {
  const ones = new Uint8Array(g.n).fill(1);
  const { mean } = boxMean(g, Float32Array.from(on), ones, km);
  const out = new Uint8Array(g.n);
  for (let i = 0; i < g.n; i++) out[i] = mean[i] > 1e-5 ? 1 : 0;
  return out;
}
