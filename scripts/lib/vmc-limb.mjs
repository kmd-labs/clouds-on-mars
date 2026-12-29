/** Planet centre from the lit limb: perspective projection of a sphere, outliers (terminator, clouds) rejected. */
import { W, H } from './vmc-io.mjs';
import { CX, CY, F0, RM, nelderMead, bilinear } from './vmc-geom.mjs';

/** Sharp limbs first; close-range frames have a soft, hazy limb that needs a wider edge span. */
export function fitLimb(lum, dist) {
  for (const d of [2, 5, 8]) {
    const fit = fitAt(lum, dist, d);
    if (fit) return fit;
  }
  return null;
}

function fitAt(lum, dist, d) {
  const r0 = F0 * Math.tan(Math.asin((RM + 30) / dist));
  const peak = [...lum.filter((_, i) => i % 11 === 0)].sort((a, b) => a - b)[Math.floor((lum.length / 11) * 0.99)];
  // edge points: strong gradient on the boundary between sky and disc; the gradient points into the disc
  const pts = [];
  const e = d + 1;
  for (let y = e; y < H - e; y++) {
    for (let x = e; x < W - e; x++) {
      const i = y * W + x;
      const gx = lum[i + d] - lum[i - d], gy = lum[i + d * W] - lum[i - d * W];
      const g = Math.hypot(gx, gy);
      if (g < 0.12 * peak) continue;
      const out = lum[i - d * Math.round(gx / g) - d * W * Math.round(gy / g)];
      if (out < 0.12 * peak) pts.push([x, y, gx / g, gy / g]);
    }
  }
  // Hough vote for the centre: each edge point votes r0 along its gradient
  const acc = new Map();
  for (const [x, y, gx, gy] of pts) {
    for (let r = r0 * 0.96; r <= r0 * 1.04; r += 2) {
      const k = Math.round((x + gx * r) / 4) + ',' + Math.round((y + gy * r) / 4);
      acc.set(k, (acc.get(k) || 0) + 1);
    }
  }
  if (!acc.size) return null;
  let [cx, cy] = [...acc].sort((a, b) => b[1] - a[1])[0][0].split(',').map(v => v * 4);
  let r = r0;
  // sub-pixel limb points along radii, refit, repeat
  let limb = [];
  for (const [win, tol] of [[8 * d, 2.5 * d], [4 * d, 1.25 * d], [3 * d, 0.75 * d]]) {
    limb = [];
    for (let a = 0; a < 360; a += 0.75) {
      const ca = Math.cos((a * Math.PI) / 180), sa = Math.sin((a * Math.PI) / 180);
      let best = 0, at = NaN;
      for (let t = r - win; t <= r + win; t += 0.5) {
        const inner = bilinear(lum, W, H, cx + ca * (t - d), cy + sa * (t - d));
        const outer = bilinear(lum, W, H, cx + ca * (t + d), cy + sa * (t + d));
        const g = inner - outer;
        if (g > best && outer < 0.35 * peak) { best = g; at = t; }
      }
      if (best > 0.15 * peak) limb.push([cx + ca * at, cy + sa * at]);
    }
    if (limb.length < 60) return null;
    const res = (p, [px, py, rr]) => {
      // ray angle from the centre direction, as pixels
      const a = [(p[0] - CX) / F0, (p[1] - CY) / F0, 1], c = [(px - CX) / F0, (py - CY) / F0, 1];
      const cos = (a[0] * c[0] + a[1] * c[1] + 1) / Math.hypot(...a) / Math.hypot(...c);
      return (Math.acos(Math.min(1, cos)) - Math.atan(rr / F0)) * F0;
    };
    const cost = q => limb.reduce((s, p) => s + Math.min(tol, Math.abs(res(p, q))), 0);
    const best = nelderMead(cost, [cx, cy, r], [4, 4, 4], 300).x;
    [cx, cy, r] = best;
  }
  const inl = limb.filter(p => Math.abs(Math.hypot(p[0] - cx, p[1] - cy) - r) < 4);
  return { px: cx, py: cy, r, n: inl.length };
}
