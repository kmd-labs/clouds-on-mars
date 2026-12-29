/**
 * Disk (cap) and streak cloud detection on a km-aware equirectangular field. Candidates are the connected
 * components of the field at a ladder of thresholds; each is measured as an ellipse on the sphere and tested
 * against the Cloudspotting on Mars definitions (round and isolated = disk; long, narrow, straight, of even
 * width and darker on both sides = streak). Overlapping candidates are reduced to the best-scoring one.
 * The streak test is NOT SHIPPED (too many tapered, curved or embedded clouds pass); `build-shapes.mjs --streaks`
 * writes its candidates to the work directory for review.
 */
import { KM_PER_DEG } from './shapes-grid.mjs';

const median = a => (a.length ? (a.sort((x, y) => x - y), a[a.length >> 1]) : NaN);

/** Connected components (8-neighbour, wrapping in longitude) of F >= level within ok; calls fn(pixels) for each. */
function components(g, F, ok, cand, level, stamp, mark, maxPx, fn) {
  const { w, h } = g;
  const stack = [];
  for (const s of cand) {
    if (mark[s] === stamp || F[s] < level) continue;
    mark[s] = stamp;
    const px = [s];
    stack.push(s);
    while (stack.length) {
      const i = stack.pop();
      const x = i % w;
      const r = (i - x) / w;
      for (let dr = -1; dr <= 1; dr++) {
        const rr = r + dr;
        if (rr < 0 || rr >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const j = rr * w + ((x + dx + w) % w);
          if (mark[j] === stamp || !ok[j] || F[j] < level) continue;
          mark[j] = stamp;
          stack.push(j);
          px.push(j);
        }
      }
    }
    if (px.length <= maxPx) fn(px);
  }
}

/** Area-weighted ellipse of a pixel set, in a local km frame (x east, y north) about its centroid. */
export function ellipseOf(g, px) {
  const { w } = g;
  const x0 = px[0] % w;
  let sw = 0, sx = 0, sy = 0;
  const xs = new Float64Array(px.length);
  const ys = new Float64Array(px.length);
  for (let k = 0; k < px.length; k++) {
    const x = px[k] % w;
    const r = (px[k] - x) / w;
    let dx = x - x0;
    if (dx > w / 2) dx -= w;
    if (dx < -w / 2) dx += w;
    xs[k] = dx;
    ys[k] = g.lat[r];
    const c = g.cos[r];
    sw += c; sx += dx * c; sy += g.lat[r] * c;
  }
  const mx = sx / sw;
  const lat = sy / sw;
  const cl = Math.cos((lat * Math.PI) / 180);
  let sxx = 0, syy = 0, sxy = 0;
  for (let k = 0; k < px.length; k++) {
    const c = g.cos[(px[k] / w) | 0];
    xs[k] = (xs[k] - mx) * g.step * KM_PER_DEG * cl;
    ys[k] = (ys[k] - lat) * KM_PER_DEG;
    sxx += c * xs[k] * xs[k]; syy += c * ys[k] * ys[k]; sxy += c * xs[k] * ys[k];
  }
  sxx /= sw; syy /= sw; sxy /= sw;
  const t = (sxx + syy) / 2;
  const d = Math.hypot((sxx - syy) / 2, sxy);
  const a = 2 * Math.sqrt(t + d);
  const b = 2 * Math.sqrt(Math.max(1, t - d));
  const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy); // from east, counter-clockwise
  const bearing = ((90 - (theta * 180) / Math.PI) % 180 + 180) % 180;
  let lon = -180 + (x0 + mx + 0.5) * g.step;
  lon = ((lon + 540) % 360) - 180;
  return { lat, lon, a, b, bearing, theta, area: sw * g.dy * g.dy, xs, ys };
}

/** Local raster around a component: chamfer distance (km) from it, on the global pixels of its padded box. */
function localFrame(g, px, padKm) {
  const { w, h } = g;
  const x0 = px[0] % w;
  let xa = 0, xb = 0, ra = h, rb = 0;
  for (const i of px) {
    const x = i % w;
    const r = (i - x) / w;
    let dx = x - x0;
    if (dx > w / 2) dx -= w;
    if (dx < -w / 2) dx += w;
    if (dx < xa) xa = dx;
    if (dx > xb) xb = dx;
    if (r < ra) ra = r;
    if (r > rb) rb = r;
  }
  const mid = Math.round((ra + rb) / 2);
  const dxKm = g.dy * Math.max(0.2, g.cos[mid]);
  const pr = Math.ceil(padKm / g.dy);
  const pc = Math.ceil(padKm / dxKm);
  xa -= pc; xb += pc; ra = Math.max(0, ra - pr); rb = Math.min(h - 1, rb + pr);
  const lw = xb - xa + 1;
  const lh = rb - ra + 1;
  const idx = new Int32Array(lw * lh);
  for (let r = 0; r < lh; r++) for (let c = 0; c < lw; c++) idx[r * lw + c] = (r + ra) * w + ((((x0 + xa + c) % w) + w) % w);
  const dist = new Float32Array(lw * lh).fill(1e9);
  for (const i of px) {
    const x = i % w;
    const r = (i - x) / w;
    let c = x - x0 - xa;
    c = ((c % w) + w) % w;
    dist[(r - ra) * lw + c] = 0;
  }
  const dd = Math.hypot(dxKm, g.dy);
  const relax = (i, j, d) => { if (dist[j] + d < dist[i]) dist[i] = dist[j] + d; };
  for (let r = 0; r < lh; r++) for (let c = 0; c < lw; c++) {
    const i = r * lw + c;
    if (c) relax(i, i - 1, dxKm);
    if (r) { relax(i, i - lw, g.dy); if (c) relax(i, i - lw - 1, dd); if (c < lw - 1) relax(i, i - lw + 1, dd); }
  }
  for (let r = lh - 1; r >= 0; r--) for (let c = lw - 1; c >= 0; c--) {
    const i = r * lw + c;
    if (c < lw - 1) relax(i, i + 1, dxKm);
    if (r < lh - 1) { relax(i, i + lw, g.dy); if (c) relax(i, i + lw - 1, dd); if (c < lw - 1) relax(i, i + lw + 1, dd); }
  }
  return { idx, dist };
}

function measureDisk(g, F, ok, px, e, p) {
  const req = Math.sqrt(e.area / Math.PI);
  if (2 * req < p.minDiam || 2 * req > p.maxDiam) return null;
  if (e.a / e.b > p.maxElong) return null;
  const fill = e.area / (Math.PI * e.a * e.b);
  if (fill < p.minFill) return null;
  const ringW = Math.max(60, Math.min(180, 0.6 * req));
  const farW = ringW + Math.max(80, req);
  const { idx, dist } = localFrame(g, px, farW + 10);
  let farN = 0, farBright = 0;
  const farLim = [];
  const ring = [];
  let total = 0;
  const sector = [[], [], [], [], [], [], [], []];
  const c0x = e.lon, c0y = e.lat;
  for (let k = 0; k < idx.length; k++) {
    if (dist[k] > ringW && dist[k] <= farW && ok[idx[k]]) farLim.push(F[idx[k]]);
    if (!(dist[k] > 12 && dist[k] <= ringW)) continue;
    total++;
    const i = idx[k];
    if (!ok[i]) continue;
    ring.push(F[i]);
    const x = i % g.w;
    const dlon = ((((-180 + (x + 0.5) * g.step - c0x) % 360) + 540) % 360) - 180;
    const ang = Math.atan2(g.lat[(i - x) / g.w] - c0y, dlon * Math.cos((c0y * Math.PI) / 180));
    sector[Math.min(7, Math.floor(((ang + Math.PI) / (2 * Math.PI)) * 8))].push(F[i]);
  }
  if (!total || ring.length / total < p.minRingValid) return null;
  let inside = 0;
  for (const i of px) inside += F[i];
  inside /= px.length;
  const rm = median(ring);
  const contrast = inside - rm;
  if (contrast < p.minContrast || contrast / inside < p.minRel) return null;
  // How isolated: share of the ring, and worst octant of it, that is nearly as bright as the cloud
  const lim = inside - 0.4 * contrast;
  let bright = 0;
  for (const v of ring) if (v > lim) bright++;
  bright /= ring.length;
  if (bright > p.maxRingBright) return null;
  let open = 0;
  for (const s of sector) if (s.length && median(s) > lim) open++;
  if (open > p.maxOpenSectors) return null;
  for (const v of farLim) { farN++; if (v > lim) farBright++; }
  const far = farN ? farBright / farN : 0;
  if (far > p.maxFarBright) return null;
  const sharp = contrast / inside;
  const score = Math.min(1, contrast / 0.2) * 0.35 + Math.min(1, sharp / 0.6) * 0.3 + Math.max(0, 1 - bright / p.maxRingBright) * 0.2 + Math.max(0, Math.min(1, (fill - 0.8) / 0.2)) * 0.15;
  return { type: 'disk', lat: e.lat, lon: e.lon, a: e.a, b: e.b, bearing: e.bearing, score, contrast, fill, bright, far, sharp };
}

function measureStreak(g, P, ok, px, e, p, F) {
  // P = the field the candidate was cut from (band-passed); F = the absolute field, used for the flank tests
  const len = 2 * e.a;
  if (len < p.minLen || e.a / e.b < p.minElong) return null;
  // Spine and width in bins along the major axis
  const ux = Math.cos(e.theta), uy = Math.sin(e.theta);
  const us = new Float64Array(px.length), vs = new Float64Array(px.length);
  let u0 = 1e9, u1 = -1e9;
  for (let k = 0; k < px.length; k++) {
    us[k] = e.xs[k] * ux + e.ys[k] * uy;
    vs[k] = -e.xs[k] * uy + e.ys[k] * ux;
    if (us[k] < u0) u0 = us[k];
    if (us[k] > u1) u1 = us[k];
  }
  const nb = Math.max(6, Math.min(16, Math.round((u1 - u0) / 50)));
  const bl = (u1 - u0) / nb;
  const bn = new Float64Array(nb), bv = new Float64Array(nb), ba = new Float64Array(nb);
  for (let k = 0; k < px.length; k++) {
    const q = Math.min(nb - 1, Math.floor((us[k] - u0) / bl));
    const c = g.cos[(px[k] / g.w) | 0];
    bn[q] += c; bv[q] += c * vs[k]; ba[q] += c * g.dy * g.dy;
  }
  const inner = [];
  for (let q = 1; q < nb - 1; q++) {
    if (!bn[q]) return null;
    inner.push({ u: u0 + (q + 0.5) * bl, v: bv[q] / bn[q], w: ba[q] / bl });
  }
  const width = e.area / (u1 - u0);
  if (width > p.maxWidth || (u1 - u0) / width < p.minAspect) return null;
  const wm = inner.reduce((s, q) => s + q.w, 0) / inner.length;
  const cv = Math.sqrt(inner.reduce((s, q) => s + (q.w - wm) ** 2, 0) / inner.length) / wm;
  if (cv > p.maxWidthCv) return null;
  const mu = inner.reduce((s, q) => s + q.u, 0) / inner.length;
  const mv = inner.reduce((s, q) => s + q.v, 0) / inner.length;
  const slope = inner.reduce((s, q) => s + (q.u - mu) * (q.v - mv), 0) / inner.reduce((s, q) => s + (q.u - mu) ** 2, 0);
  let dev = 0;
  for (const q of inner) dev = Math.max(dev, Math.abs(q.v - mv - slope * (q.u - mu)));
  if (dev > p.maxBend * Math.max(40, width)) return null;
  // Both flanks darker, all along
  const { idx, dist } = localFrame(g, px, p.flankTo + 20);
  const side = [[], []];
  let total = 0, valid = 0, endN = 0, endGap = 0;
  const endV = [];
  const cl = Math.cos((e.lat * Math.PI) / 180);
  for (let k = 0; k < idx.length; k++) {
    if (!(dist[k] > p.flankFrom && dist[k] <= p.flankTo)) continue;
    const i = idx[k];
    const x = i % g.w;
    const dlon = ((((-180 + (x + 0.5) * g.step - e.lon) % 360) + 540) % 360) - 180;
    const ex = dlon * KM_PER_DEG * cl, ey = (g.lat[(i - x) / g.w] - e.lat) * KM_PER_DEG;
    const u = ex * ux + ey * uy;
    const v = -ex * uy + ey * ux;
    const beyond = u < u0 ? u0 - u : u > u1 ? u - u1 : 0;
    if (beyond > 20 && Math.abs(v - mv) < Math.max(40, width)) {
      if (!ok[i]) { endGap++; continue; }
      endN++;
      endV.push(F[i]);
      continue;
    }
    if (u < u0 + bl || u > u1 - bl) continue;
    total++;
    if (!ok[i]) continue;
    valid++;
    side[-ex * uy + ey * ux > mv ? 0 : 1].push(F[i]);
  }
  if (!total || valid / total < p.minRingValid) return null;
  let inside = 0;
  for (const i of px) inside += F[i];
  inside /= px.length;
  const flank = Math.max(median(side[0]), median(side[1]));
  const contrast = inside - flank;
  if (!(contrast >= p.minContrast) || contrast / inside < p.minRel) return null;
  const all = side[0].concat(side[1]);
  let bright = 0;
  for (const v of all) if (v > inside - 0.5 * contrast) bright++;
  bright /= all.length || 1;
  if (bright > p.maxFlankBright) return null;
  // It must end: not run on into more cloud beyond either end, and not be cut off by a gap
  let on = 0;
  for (const v of endV) if (v > inside - 0.5 * contrast) on++;
  if (endGap > 0.15 * (endN + endGap) || on > p.maxEndBright * endN) return null;
  const score = Math.min(1, contrast / 0.1) * 0.3 + Math.min(1, (u1 - u0) / width / 10) * 0.25 + Math.max(0, 1 - cv / p.maxWidthCv) * 0.2 + Math.max(0, 1 - bright / p.maxFlankBright) * 0.25;
  return { type: 'streak', lat: e.lat, lon: e.lon, a: (u1 - u0) / 2, b: width / 2, bearing: e.bearing, score, contrast, cv, bright, rel: contrast / inside };
}

/** Is the centre of q inside the ellipse of p (semi-axis a along its bearing)? */
export function contains(p, q) {
  const cl = Math.cos((((p.lat + q.lat) / 2) * Math.PI) / 180);
  const x = (((((q.lon - p.lon) % 360) + 540) % 360) - 180) * KM_PER_DEG * cl;
  const y = (q.lat - p.lat) * KM_PER_DEG;
  const t = ((90 - p.bearing) * Math.PI) / 180;
  const u = x * Math.cos(t) + y * Math.sin(t);
  const v = -x * Math.sin(t) + y * Math.cos(t);
  return (u / p.a) ** 2 + (v / p.b) ** 2 < 1;
}

/** Do two detections cover the same cloud? (either centre inside the other's ellipse) */
export const overlaps = (p, q) => contains(p, q) || contains(q, p);

export function suppress(list) {
  const out = [];
  for (const d of list.sort((x, y) => y.score - x.score)) if (!out.some(o => overlaps(o, d))) out.push(d);
  return out;
}

function ladder(from, to, ratio) {
  const out = [];
  for (let v = from; v <= to; v *= ratio) out.push(v);
  return out;
}

/** All accepted candidates of one kind on field F. */
export function scan(g, F, ok, kind, p, abs = F) {
  const levels = ladder(p.levelFrom, p.levelTo, p.levelRatio);
  const cand = [];
  for (let i = 0; i < g.n; i++) if (ok[i] && F[i] >= levels[0]) cand.push(i);
  const mark = new Uint16Array(g.n);
  const maxPx = Math.ceil(p.maxArea / (g.dy * g.dy * 0.4));
  const minPx = Math.floor(p.minArea / (g.dy * g.dy));
  const found = [];
  const measure = kind === 'disk' ? measureDisk : measureStreak;
  let stamp = 0;
  for (const level of levels) {
    components(g, F, ok, cand, level, ++stamp, mark, maxPx, px => {
      if (px.length < minPx) return;
      const e = ellipseOf(g, px);
      if (e.area < p.minArea || e.area > p.maxArea) return;
      const d = measure(g, F, ok, px, e, p, abs);
      if (d) found.push(d);
    });
  }
  return suppress(found).filter(d => d.score >= (p.minScore ?? 0));
}

export const DISK_PARAMS = {
  levelFrom: 0.07, levelTo: 0.9, levelRatio: 1.12,
  minArea: 12000, maxArea: 650000, minDiam: 150, maxDiam: 900,
  maxElong: 2.0, minFill: 0.85, minContrast: 0.07, minRel: 0.35,
  minRingValid: 0.85, maxRingBright: 0.12, maxOpenSectors: 0, maxFarBright: 0.15, minScore: 0.7
};

export const STREAK_PARAMS = {
  levelFrom: 0.02, levelTo: 0.3, levelRatio: 1.25,
  minArea: 4000, maxArea: 250000, minLen: 280, minElong: 4, minAspect: 5, maxWidth: 140,
  maxWidthCv: 0.27, maxBend: 0.45, minContrast: 0.06, minRel: 0.5, minRingValid: 0.95, maxEndBright: 0.06, maxFlankBright: 0.015, flankFrom: 25, flankTo: 220
};
