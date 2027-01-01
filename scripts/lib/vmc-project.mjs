/** Display view and equirectangular (north up, -180..180) projection of one registered frame. */
import { W, H } from './vmc-io.mjs';
import { RAD, RM, dot, unit, sun, bicubic } from './vmc-geom.mjs';
import { loadFrame } from './vmc-match.mjs';

/** Sampling of the footprint maps in data/vmc (outline, minimap, overlap statistics), pixels per degree. */
export const PPD = 5;
export const MAX_EMISSION = 65;
export const MAX_INCIDENCE = 80;
/**
 * Wider emission limits for single images, only where the extra strip holds a cloud that can be read and
 * compared with the other instruments (not where it only adds limb haze). Placement is less exact out there.
 */
export const WIDE_EMISSION = {
  '20251113-2034': 77 // the cloud over Elysium Mons (25N 147E), also in EXI and IUVS that day
};
/** Limb haze: up to HAZE of a veil of brightness VEIL (share of the image's peak) is removed towards the limb. */
export const HAZE = 0.3;
export const VEIL = 0.8;
export const HAZE_FROM = 50;
export const HAZE_TO = 75;

/**
 * Cleaned linear RGB: sky level subtracted, the documented line artifact (row 2.5 x exposure) and the few
 * saturated pixels (NaN) and the 2 px border filled from their neighbours. Nothing else is filtered or sharpened.
 */
export function cleanFrame(p, view) {
  const { rgb } = loadFrame(p.id);
  const v = Float32Array.from(rgb);
  const line = Math.round(2.5 * p.exp);
  for (const y of [line - 1, line, line + 1]) {
    if (y % 2 === 0 || y < 1 || y >= H - 1) continue;
    // only where the row really stands out from both neighbours
    let d = 0;
    for (let x = 0; x < W * 3; x++) d += Math.abs(v[y * W * 3 + x] - (v[(y - 1) * W * 3 + x] + v[(y + 1) * W * 3 + x]) / 2) || 0;
    if (d / (W * 3) > 4) for (let x = 0; x < W * 3; x++) v[y * W * 3 + x] = (v[(y - 1) * W * 3 + x] + v[(y + 1) * W * 3 + x]) / 2;
  }
  let holes = [];
  for (let i = 0; i < v.length; i++) if (!(v[i] >= 0)) holes.push(i);
  const saturated = holes.length / v.length;
  while (holes.length) {
    const fill = [];
    for (const i of holes) {
      const n = [i - 3, i + 3, i - W * 3, i + W * 3].map(k => v[k]).filter(x => x >= 0);
      if (n.length) fill.push([i, n.reduce((a, b) => a + b) / n.length]);
    }
    if (!fill.length) break;
    for (const [i, x] of fill) v[i] = x;
    holes = holes.filter(i => !(v[i] >= 0));
  }
  // the outer 2 px are unreliable after debayering (EAICD): repeat the nearest inner pixel
  const inner = (x, n) => Math.max(2, Math.min(n - 3, x));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (x === inner(x, W) && y === inner(y, H)) continue;
    for (let c = 0; c < 3; c++) v[(y * W + x) * 3 + c] = v[(inner(y, H) * W + inner(x, W)) * 3 + c];
  }
  const sky = [[], [], []];
  for (let y = 20; y < H - 3; y += 3) for (let x = 3; x < W - 3; x += 3) {
    if (!view.limb.inside(x, y, 1.15)) for (let c = 0; c < 3; c++) sky[c].push(v[(y * W + x) * 3 + c]);
  }
  const floor = sky.map(a => (a.length > 200 ? a.sort((x, y) => x - y)[a.length >> 1] : 0));
  for (let i = 0; i < v.length; i++) v[i] = Math.max(0, v[i] - floor[i % 3]);
  return { v, saturated };
}

const percentile = (a, q) => [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) * q)];

/** One gain for all three channels: the camera's colour balance is kept. */
export function viewImage(v) {
  const peak = percentile(v.filter((_, i) => i % 5 === 0), 0.997);
  return Buffer.from(Uint8Array.from(v, x => Math.round(255 * Math.pow(Math.min(1, x / peak), 0.9))));
}

const ramp = (x, from, to) => { const t = Math.max(0, Math.min(1, (x - from) / (to - from))); return t * t * (3 - 2 * t); };

/**
 * Inverse-mapped RGBA projection with MOLA relief, one interpolation from the camera frame to the grid. Illumination: values are multiplied by
 * sqrt(cos 45 / cos incidence), clamped to 0.8..1.8. Limb haze: from 50 to 75 deg emission a growing share of a
 * uniform veil is subtracted and white kept at white (a mild contrast stretch; no detail is added).
 */
export function projectFrame(p, view, v, elev, { maxEmission = MAX_EMISSION, ppd = PPD, sample = bicubic } = {}) {
  // the soft edge is wider where the limit is wider
  const feather = maxEmission > MAX_EMISSION ? 10 : 8;
  const { obs, proj } = view, s = sun(p.utc);
  const W2 = 360 * ppd, H2 = 180 * ppd;
  const ch = [0, 1, 2].map(c => Float32Array.from({ length: W * H }, (_, i) => v[i * 3 + c]));
  const val = new Float32Array(W2 * H2 * 3), haze = new Float32Array(W2 * H2), alpha = new Uint8Array(W2 * H2), q = [0, 0], lit = [];
  let x0 = W2, x1 = -1, y0 = H2, y1 = -1;
  for (let y = 0; y < H2; y++) {
    const lat = 90 - (y + 0.5) / ppd;
    for (let x = 0; x < W2; x++) {
      const lon = -180 + (x + 0.5) / ppd;
      const n = unit(lat, lon);
      const mu0 = dot(n, s.v);
      if (mu0 < Math.cos(MAX_INCIDENCE * RAD) || dot(n, obs.pos) < RM) continue;
      const r = elev(lat, lon);
      const w = [obs.pos[0] - n[0] * r, obs.pos[1] - n[1] * r, obs.pos[2] - n[2] * r];
      const mu = dot(w, n) / Math.hypot(...w);
      if (mu < Math.cos(maxEmission * RAD)) continue;
      if (!proj(n[0] * r, n[1] * r, n[2] * r, q)) continue;
      if (q[0] < 2 || q[1] < 2 || q[0] > W - 3 || q[1] > H - 3) continue;
      const edge = Math.min(q[0] - 2, q[1] - 2, W - 3 - q[0], H - 3 - q[1]);
      const e = Math.acos(Math.min(1, mu)) / RAD, i = Math.acos(Math.min(1, mu0)) / RAD;
      const a = (1 - ramp(e, maxEmission - feather, maxEmission)) * (1 - ramp(i, MAX_INCIDENCE - 10, MAX_INCIDENCE)) * ramp(edge, 0, 8);
      if (a <= 0) continue;
      const k = y * W2 + x;
      const gain = Math.max(0.8, Math.min(1.8, Math.sqrt(Math.SQRT1_2 / mu0)));
      for (let c = 0; c < 3; c++) val[k * 3 + c] = sample(ch[c], W, H, q[0], q[1]) * gain;
      alpha[k] = Math.round(a * 255);
      haze[k] = HAZE * VEIL * ramp(e, HAZE_FROM, HAZE_TO);
      if ((x + y) % 7 === 0) lit.push(val[k * 3], val[k * 3 + 1], val[k * 3 + 2]);
      if (alpha[k] > 2) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    }
  }
  const peak = percentile(lit, 0.995);
  const width = x1 - x0 + 1, height = y1 - y0 + 1;
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const k = (y + y0) * W2 + x + x0, o = (y * width + x) * 4;
    if (!alpha[k]) continue;
    for (let c = 0; c < 3; c++) data[o + c] = Math.round(255 * Math.pow(Math.max(0, Math.min(1, (val[k * 3 + c] / peak - haze[k]) / (1 - haze[k]))), 0.9));
    data[o + 3] = alpha[k];
  }
  const extent = { west: -180 + x0 / ppd, east: -180 + (x1 + 1) / ppd, north: 90 - y0 / ppd, south: 90 - (y1 + 1) / ppd };
  return { data, width, height, extent, alpha, peak };
}
