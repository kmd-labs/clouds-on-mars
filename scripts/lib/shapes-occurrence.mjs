/**
 * The 2 deg occurrence grid: which cells a detector could have seen on a day, which lie inside a detected
 * shape, and the accumulation over days into Ls bins. Grid: 180 x 90, col 0 = 180..178 W, row 0 = north.
 */
import { boxMean, KM_PER_DEG } from './shapes-grid.mjs';

export const OW = 180;
export const OH = 90;
export const ON = OW * OH;
export const LS_BINS = 12;
export const MIN_DAYS = 10;
export const NO_DATA = 255;

/**
 * Cells where a shape could have been detected: at least half of the cell's pixels have `minFrac` usable data
 * within +-radiusKm (the disk detector needs an observed ring around the cloud, the wave detector a nearly
 * full window).
 */
export function analysable(g, ok, radiusKm, minFrac, minAbsLat = 0) {
  const all = new Uint8Array(g.n).fill(1);
  const { mean } = boxMean(g, Float32Array.from(ok), all, radiusKm);
  const n = new Uint16Array(ON);
  const f = g.w / OW;
  for (let i = 0; i < g.n; i++) {
    if (ok[i] && mean[i] >= minFrac) n[Math.floor(Math.floor(i / g.w) / f) * OW + Math.floor((i % g.w) / f)]++;
  }
  const out = new Uint8Array(ON);
  for (let c = 0; c < ON; c++) {
    const lat = 89 - 2 * Math.floor(c / OW);
    out[c] = n[c] * 2 >= f * f && Math.abs(lat) >= minAbsLat ? 1 : 0;
  }
  return out;
}

/** Cells whose centre lies inside any of the ellipses [{ lat, lon, a, b, bearing }]. */
export function covered(list) {
  const out = new Uint8Array(ON);
  for (const d of list) {
    const cl = Math.cos((d.lat * Math.PI) / 180);
    const t = (d.bearing * Math.PI) / 180;
    for (let c = 0; c < ON; c++) {
      const lat = 89 - 2 * Math.floor(c / OW);
      const y = (lat - d.lat) * KM_PER_DEG;
      if (Math.abs(y) > Math.max(d.a, d.b)) continue;
      const lon = -179 + 2 * (c % OW);
      const x = (((((lon - d.lon) % 360) + 540) % 360) - 180) * KM_PER_DEG * cl;
      const u = x * Math.sin(t) + y * Math.cos(t);
      const v = x * Math.cos(t) - y * Math.sin(t);
      if ((u / d.a) ** 2 + (v / d.b) ** 2 <= 1) out[c] = 1;
    }
  }
  return out;
}

/**
 * days: [{ ls, can: Uint8Array, inside: Uint8Array }] -> Buffer of 13 bins (12 x 30 deg Ls, then the whole
 * year), each [share, days]: share byte / 254 (255 = fewer than MIN_DAYS analysable days), days capped at 254.
 */
export function occurrence(days) {
  const bins = LS_BINS + 1;
  const hit = Array.from({ length: bins }, () => new Uint16Array(ON));
  const can = Array.from({ length: bins }, () => new Uint16Array(ON));
  const perBin = new Array(bins).fill(0);
  for (const d of days) {
    for (const b of [Math.floor((((d.ls % 360) + 360) % 360) / (360 / LS_BINS)), LS_BINS]) {
      perBin[b]++;
      for (let c = 0; c < ON; c++) {
        if (!d.can[c]) continue;
        can[b][c]++;
        if (d.inside[c]) hit[b][c]++;
      }
    }
  }
  const out = Buffer.alloc(bins * 2 * ON);
  for (let b = 0; b < bins; b++) {
    for (let c = 0; c < ON; c++) {
      out[b * 2 * ON + c] = can[b][c] >= MIN_DAYS ? Math.round((hit[b][c] / can[b][c]) * 254) : NO_DATA;
      out[b * 2 * ON + ON + c] = Math.min(254, can[b][c]);
    }
  }
  return { bytes: out, perBin, hit, can };
}
