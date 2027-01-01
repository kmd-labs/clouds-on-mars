/** Surface matching of one VMC frame against the albedo mosaic: solves roll, mirror, centre, scale. */
import fs from 'node:fs';
import path from 'node:path';
import { CACHE, W, H, readFits } from './vmc-io.mjs';
import { RAD, RM, F0, dot, unit, sun, observer, projector, bilinear, nelderMead } from './vmc-geom.mjs';
import { fitLimb } from './vmc-limb.mjs';

export const KM_DEG = (RM * Math.PI) / 180;
/** Used only for the independent landmark check: their surroundings are never part of the fit. */
export const LANDMARKS = [['Olympus Mons', 18.65, 226.2], ['Ascraeus Mons', 11.9, 255.9], ['Pavonis Mons', 1.5, 247], ['Arsia Mons', -8.3, 239.9], ['Elysium Mons', 25, 147],
  ['Alba Mons', 40.5, 250.4], ['Lyot crater', 50.5, 29.3], ['Mie crater', 48.2, 139.7], ['Milankovic crater', 54.5, 213.3]];
const HELD_KM = 450;

export function loadFrame(id) {
  const rgb = readFits(fs.readFileSync(path.join(CACHE, id + '.fit')));
  const lum = new Float32Array(W * H), red = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    let s = 0;
    for (let c = 0; c < 3; c++) { const x = rgb[i * 3 + c]; s += x >= 0 ? x : 255; }
    lum[i] = s / 3;
    red[i] = rgb[i * 3] >= 0 ? rgb[i * 3] : NaN;
  }
  return { rgb, lum, red };
}

/** Masked Gaussian-like blur (three box passes) of an image. */
function blurMasked(v, ok, r) {
  const n = W * H;
  let a = Float32Array.from(v, (x, i) => (ok[i] ? x : 0)), m = Float32Array.from(ok);
  const pass = (src, horizontal) => {
    const out = new Float32Array(n);
    const [outer, inner, so, si] = horizontal ? [H, W, W, 1] : [W, H, 1, W];
    for (let o = 0; o < outer; o++) {
      let s = 0;
      for (let k = 0; k <= r && k < inner; k++) s += src[o * so + k * si];
      for (let k = 0; k < inner; k++) {
        out[o * so + k * si] = s / (2 * r + 1);
        if (k + r + 1 < inner) s += src[o * so + (k + r + 1) * si];
        if (k - r >= 0) s -= src[o * so + (k - r) * si];
      }
    }
    return out;
  };
  for (let i = 0; i < 2; i++) { a = pass(pass(a, true), false); m = pass(pass(m, true), false); }
  return a.map((x, i) => (m[i] > 1e-6 ? x / m[i] : 0));
}

/** Image detail (red channel over its local mean); NaN outside the usable disc. */
function highPass(frame, limb) {
  // a fitted circle { px, py, r }, or the limb cone of a SPICE view
  const onDisc = limb.inside ? (x, y) => limb.inside(x, y, 0.975) : (x, y) => Math.hypot(x - limb.px, y - limb.py) < limb.r * 0.975;
  const peak = [...frame.lum.filter((_, i) => i % 11 === 0)].sort((a, b) => a - b)[Math.floor((W * H) / 11 * 0.99)];
  const ok = new Uint8Array(W * H);
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
    const i = y * W + x;
    ok[i] = frame.red[i] > 0.1 * peak && onDisc(x, y) ? 1 : 0;
  }
  const bg = blurMasked(frame.red, ok, 9);
  return Float32Array.from(frame.red, (x, i) => (ok[i] && bg[i] > 0 ? Math.max(-0.2, Math.min(0.2, x / bg[i] - 1)) : NaN));
}

/** Map samples visible from the spacecraft and lit well enough, with the albedo detail expected there. */
export function samples(p, obs, s, elev, albedo, { maxE = 68, maxI = 76, step = 0.35 } = {}) {
  const out = [];
  const marks = LANDMARKS.map(([, la, lo]) => unit(la, lo));
  for (let lat = -60 + step / 2; lat < 86; lat += step) {
    const dl = step / Math.cos(lat * RAD);
    for (let lon = dl / 2; lon < 360; lon += dl) {
      const n = unit(lat, lon);
      if (dot(n, s.v) < Math.cos(maxI * RAD)) continue;
      const r = elev(lat, lon);
      const w = [obs.pos[0] - n[0] * r, obs.pos[1] - n[1] * r, obs.pos[2] - n[2] * r];
      const cosE = dot(w, n) / Math.hypot(...w);
      if (cosE < Math.cos(maxE * RAD)) continue;
      const x = (((lon + 180) % 360) / 360) * albedo.w - 0.5, y = ((90 - lat) / 180) * albedo.h - 0.5;
      const a = bilinear(albedo.fine, albedo.w, albedo.h, x, y), b = bilinear(albedo.coarse, albedo.w, albedo.h, x, y);
      if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
      out.push({
        lat, lon, n, r, ref: Math.max(-0.3, Math.min(0.3, a / b - 1)),
        // the polar ice of the mosaic is seasonal, so it is not used
        use: lat < 62 && !marks.some(m => dot(n, m) > Math.cos(HELD_KM / RM)),
        cell: (Math.floor(lat / 12) + Math.floor((lon * Math.cos(lat * RAD)) / 12)) & 1
      });
    }
  }
  return out;
}

export function correlate(pts, hp, proj, shift) {
  let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
  const q = [0, 0];
  for (const s of pts) {
    let [a, b, c] = s.n;
    if (shift) {
      const v = unit(s.lat + shift[0] / KM_DEG, s.lon + shift[1] / KM_DEG / Math.cos(s.lat * RAD));
      [a, b, c] = v;
    }
    if (!proj(a * s.r, b * s.r, c * s.r, q)) continue;
    const x = bilinear(hp, W, H, q[0], q[1]);
    if (!Number.isFinite(x)) continue;
    n++; sx += x; sy += s.ref; sxx += x * x; syy += s.ref * s.ref; sxy += x * s.ref;
  }
  if (n < 80) return 0;
  const d = Math.sqrt((sxx - (sx * sx) / n) * (syy - (sy * sy) / n));
  return d > 0 ? ((sxy - (sx * sy) / n) / d) * Math.min(1, (2 * n) / pts.length) : 0;
}

/** Roll that best explains the shading alone (Lambert), independent of any surface marking. */
function illuminationRoll(frame, limb, obs, s, pose) {
  const pts = [];
  for (let lat = -50; lat < 90; lat += 2) for (let lon = 0; lon < 360; lon += 2 / Math.max(0.1, Math.cos(lat * RAD))) {
    const n = unit(lat, lon);
    const w = [obs.pos[0] - n[0] * RM, obs.pos[1] - n[1] * RM, obs.pos[2] - n[2] * RM];
    if (dot(w, n) / Math.hypot(...w) > Math.cos(70 * RAD)) pts.push({ n, r: RM, lat, lon, ref: Math.max(0, dot(n, s.v)) });
  }
  const lum = Float32Array.from(frame.lum, (x, i) => (Math.hypot((i % W) - limb.px, Math.floor(i / W) - limb.py) < limb.r ? x : NaN));
  let best = [-2, 0];
  for (let roll = 0; roll < 360; roll += 1) {
    const c = correlate(pts, lum, projector(obs, { ...pose, roll }));
    if (c > best[0]) best = [c, roll];
  }
  return best[1];
}

/** Patch offsets (km) on the held-out cells: where does the image detail really fit the mosaic? */
export function patchOffsets(pts, hp, proj, size = 14) {
  const groups = new Map();
  for (const p of pts) {
    const k = Math.floor(p.lat / size) + ':' + Math.floor((p.lon * Math.cos((Math.floor(p.lat / size) + 0.5) * size * RAD)) / size);
    (groups.get(k) ?? groups.set(k, []).get(k)).push(p);
  }
  const out = [];
  for (const g of groups.values()) {
    if (g.length < 500) continue;
    const sd = Math.sqrt(g.reduce((a, p) => a + p.ref * p.ref, 0) / g.length);
    if (sd < 0.025) continue;
    let best = [-1, 0, 0];
    for (let dy = -240; dy <= 240; dy += 30) for (let dx = -240; dx <= 240; dx += 30) {
      const c = correlate(g, hp, proj, [dy, dx]);
      if (c > best[0]) best = [c, dy, dx];
    }
    for (let dy = best[1] - 20, y0 = best[1], x0 = best[2]; dy <= y0 + 20; dy += 10) for (let dx = x0 - 20; dx <= x0 + 20; dx += 10) {
      const c = correlate(g, hp, proj, [dy, dx]);
      if (c > best[0]) best = [c, dy, dx];
    }
    if (best[0] < 0.4 || Math.abs(best[1]) >= 240 || Math.abs(best[2]) >= 240) continue;
    // below the 10 km search step: vertex of a parabola through the peak and its neighbours
    const [, by, bx] = best;
    const sub = at => {
      const m = at(-10), p = at(10), d = m - 2 * best[0] + p;
      return d < 0 ? Math.max(-5, Math.min(5, (5 * (m - p)) / d)) : 0;
    };
    const dy = by + sub(s => correlate(g, hp, proj, [by + s, bx])), dx = bx + sub(s => correlate(g, hp, proj, [by, bx + s]));
    const c = g.reduce((a, p) => [a[0] + p.n[0], a[1] + p.n[1], a[2] + p.n[2]], [0, 0, 0]);
    out.push({
      lat: g[0].lat, lon: g[0].lon, c: best[0], dy, dx, km: Math.hypot(dy, dx),
      // patch centre and mean surface radius, for the camera calibration
      centre: { lat: Math.atan2(c[2], Math.hypot(c[0], c[1])) / RAD, lon: Math.atan2(c[1], c[0]) / RAD, r: g.reduce((a, p) => a + p.r, 0) / g.length }
    });
  }
  return out;
}

export const median = a => (a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : NaN);

export function register(p, elev, albedo) {
  const frame = loadFrame(p.id);
  const limb = fitLimb(frame.lum, p.dist);
  if (!limb) return { fail: 'no usable limb' };
  if (Math.abs(limb.r - F0 * Math.tan(Math.asin((RM + 40) / p.dist))) > 0.08 * limb.r) return { fail: 'limb fit inconsistent with the distance' };
  const s = sun(p.utc), obs = observer(p);
  const all = samples(p, obs, s, elev, albedo);
  const fit = all.filter(q => q.use);
  const coarse = fit.filter((_, i) => i % 3 === 0);
  if (fit.length < 1500) return { fail: 'too little lit surface in view' };
  const hp = highPass(frame, limb);
  const base = { px: limb.px, py: limb.py, f: F0, k1: 0 };
  // exhaustive roll search, both handednesses
  const found = [];
  for (const mirror of [false, true]) for (let roll = 0; roll < 360; roll += 2) found.push({ roll, mirror, c: correlate(coarse, hp, projector(obs, { ...base, roll, mirror })) });
  found.sort((a, b) => b.c - a.c);
  const top = found[0];
  const rival = found.find(q => q.mirror !== top.mirror || Math.abs(((q.roll - top.roll + 540) % 360) - 180) > 15);
  const refine = pts => {
    const cost = ([roll, px, py, f, k1]) => -correlate(pts, hp, projector(obs, { px, py, f, k1: k1 / 100, roll, mirror: top.mirror }))
      // weak priors: the limb centre, the instrument focal length and little distortion
      + 0.0004 * ((px - limb.px) ** 2 + (py - limb.py) ** 2) / 9 + 0.002 * ((f - F0) / 20) ** 2 + 0.002 * (k1 / 8) ** 2;
    let x = [top.roll, limb.px, limb.py, F0, 0];
    for (const k of [1, 0.4]) x = nelderMead(cost, x, [3 * k, 4 * k, 4 * k, 12 * k, 5 * k], 260).x;
    const [roll, px, py, f, k1] = x;
    return { px, py, f, k1: k1 / 100, roll: (roll + 360) % 360, mirror: top.mirror };
  };
  // cross-check: fit on one half of a checkerboard, measure offsets on the other half
  const held = [];
  for (const half of [0, 1]) {
    const q = refine(fit.filter(v => v.cell === half));
    held.push(...patchOffsets(fit.filter(v => v.cell !== half), hp, projector(obs, q), 14));
  }
  const pose = refine(fit);
  const proj = projector(obs, pose);
  const patches = patchOffsets(fit, hp, proj);
  return {
    pose, limb, corr: correlate(fit, hp, proj), rivalRatio: Math.min(99, top.c / Math.max(1e-6, rival.c)),
    illumRoll: illuminationRoll(frame, limb, obs, s, pose),
    residualKm: median(patches.map(v => v.km)), heldOutKm: median(held.map(v => v.km)), patches: patches.length, heldPatches: held.length,
    heldOutP90Km: [...held.map(v => v.km)].sort((a, b) => a - b)[Math.floor(held.length * 0.9)],
    offsets: patches
  };
}
export { highPass };
