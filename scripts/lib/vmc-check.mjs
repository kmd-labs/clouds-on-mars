/**
 * How far a SPICE placement can be trusted for one frame. None of this moves the picture: surface patches against
 * the albedo mosaic, the planet's edge against the predicted limb, and the older solution from the picture itself
 * (reg-<id>.json, vmc-match.mjs) where there is one.
 */
import fs from 'node:fs';
import path from 'node:path';
import { CACHE, W, H } from './vmc-io.mjs';
import { RAD, dot, unit, sun, observer, projector, CX, CY } from './vmc-geom.mjs';
import { loadFrame, highPass, samples, patchOffsets, median, correlate } from './vmc-match.mjs';
import { limbOffsets } from './vmc-limb.mjs';

const RM_KM = 3389.5;

/** Share of the sunlit disc (incidence under 70 deg) that is black in the frame: lines that never arrived. */
function missingShare(frame, view, s) {
  const pos = view.obs.pos, rows = view.rows;
  let n = 0, black = 0;
  for (let y = 4; y < H - 4; y += 4) for (let x = 4; x < W - 4; x += 4) {
    // ray of this pixel in IAU_MARS, to the mean sphere
    const c = [(x - CX) / view.f, (y - CY) / view.f, 1];
    const ray = [0, 1, 2].map(k => c[0] * rows[0][k] + c[1] * rows[1][k] + c[2] * rows[2][k]);
    const len = Math.hypot(...ray), dir = ray.map(v => v / len);
    const b = dot(pos, dir), disc = b * b - (dot(pos, pos) - (0.97 * RM_KM) ** 2);
    if (disc <= 0 || b > 0) continue;
    const t = -b - Math.sqrt(disc);
    const p = pos.map((v, k) => v + t * dir[k]), m = Math.hypot(...p);
    if (dot(p, s.v) / m < Math.cos(70 * RAD)) continue;
    n++;
    if (frame.lum[y * W + x] < 6) black++;
  }
  return n ? black / n : 1;
}

export function check(p, view, elev, albedo) {
  const frame = loadFrame(p.id);
  const pts = samples(p, view.obs, sun(p.utc), elev, albedo);
  const fit = pts.filter(q => q.use);
  const hp = highPass(frame, view.limb);
  const patches = fit.length >= 500 ? patchOffsets(fit, hp, view.proj) : [];
  const km = patches.map(x => x.km).sort((a, b) => a - b);
  const limb = limbOffsets(frame.lum, view);
  // the older placement, solved from the picture alone: how far apart the two put the same ground (median)
  const file = path.join(CACHE, `reg-${p.id}.json`);
  const old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  let matcherKm = null;
  if (old?.pose) {
    const a = projector(observer(p), old.pose), qa = [0, 0], qb = [0, 0], apart = [];
    const kmPerPx = (view.dist - RM_KM) / view.f;
    for (let i = 0; i < fit.length; i += 40) {
      const q = fit[i], n = unit(q.lat, q.lon);
      if (a(n[0] * q.r, n[1] * q.r, n[2] * q.r, qa) && view.proj(n[0] * q.r, n[1] * q.r, n[2] * q.r, qb)) apart.push(Math.hypot(qa[0] - qb[0], qa[1] - qb[1]) * kmPerPx);
    }
    if (apart.length) matcherKm = median(apart);
  }
  return {
    corr: fit.length >= 500 ? correlate(fit, hp, view.proj) : 0,
    patches: km.length,
    residualKm: km.length ? median(km) : null,
    residualP90Km: km.length ? km[Math.floor((km.length - 1) * 0.9)] : null,
    offsets: patches,
    limbPoints: limb.length,
    limbOffsetPx: limb.length ? median(limb) : null,
    limbSpreadPx: limb.length ? median(limb.map(v => Math.abs(v - median(limb)))) : null,
    missing: missingShare(frame, view, sun(p.utc)),
    matcherKm
  };
}

/** Why a frame cannot be shipped, or null: it must be complete, and something independent must agree with SPICE. */
export function rejection(c) {
  if (c.missing > MAX_MISSING) return `incomplete frame: ${Math.round(100 * c.missing)}% of the sunlit disc is missing`;
  if (surfaceVerified(c) || limbVerified(c)) return null;
  return 'no independent check of the placement: neither surface markings nor the planet edge';
}
export const MAX_MISSING = 0.05;
export const surfaceVerified = c => c.patches >= 4 && c.residualKm <= 50;
export const limbVerified = c => c.limbPoints >= 60 && Math.abs(c.limbOffsetPx) <= 3 && c.limbSpreadPx <= 1.5;
