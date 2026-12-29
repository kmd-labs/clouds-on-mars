/**
 * MARCI input for the cloud-shape detectors: one daily FITS at native 0.125 deg -> { g, tau, ok, ls, my, date }.
 * `ok` = observed, away from surface ice (POLARCAP dilated by CAP_MARGIN_KM), |lat| <= MAX_LAT and not within
 * EDGE_KM of a data gap (swath edges are dark and jagged).
 */
import fs from 'node:fs';
import zlib from 'node:zlib';
import { readFits, hdu, imageData } from './fits.mjs';
import { boxMean, dilate, erode, makeGrid } from './shapes-grid.mjs';

export const MARCI_W = 2880;
export const MAX_LAT = 65;
export const CAP_MARGIN_KM = 150;
export const EDGE_KM = 22;

const MONTHS = { JAN: '01', FEB: '02', MAR: '03', APR: '04', MAY: '05', JUN: '06', JUL: '07', AUG: '08', SEP: '09', OCT: '10', NOV: '11', DEC: '12' };

export function readMarci(file) {
  const hdus = readFits(zlib.gunzipSync(fs.readFileSync(file)));
  const cards = hdus[0].cards;
  const rawTau = imageData(hdu(hdus, 'TAUICE'));
  const rawCap = imageData(hdu(hdus, 'POLARCAP'));
  const g = makeGrid(MARCI_W);
  const tau = new Float32Array(g.n);
  const cap = new Uint8Array(g.n);
  const obs = new Uint8Array(g.n);
  for (let r = 0; r < g.h; r++) {
    const src = (g.h - 1 - r) * g.w; // FITS row 0 = south
    const o = r * g.w;
    for (let x = 0; x < g.w; x++) {
      const v = rawTau[src + x];
      if (!Number.isNaN(v)) { tau[o + x] = Math.max(0, v); obs[o + x] = 1; }
      if (rawCap[src + x] >= 1) cap[o + x] = 1;
    }
  }
  const m = /^(\d{4}) ([A-Z]{3}) (\d{1,2})/.exec((cards['DATE-OBS'] || '').trim());
  const date = m ? `${m[1]}-${MONTHS[m[2]]}-${m[3].padStart(2, '0')}` : null;
  return { g, tau, obs, cap, ls: Number(cards.LSUBS), my: Math.floor(Number(cards.MARSYEAR)), date };
}

export function usableMask(g, obs, cap, { maxLat = MAX_LAT, capKm = CAP_MARGIN_KM, edgeKm = EDGE_KM } = {}) {
  const nearCap = dilate(g, cap, capKm);
  const ok = erode(g, obs, edgeKm);
  for (let r = 0; r < g.h; r++) {
    const polar = Math.abs(g.lat[r]) > maxLat;
    for (let x = 0; x < g.w; x++) {
      const i = r * g.w + x;
      if (polar || nearCap[i] || !obs[i]) ok[i] = 0;
    }
  }
  return ok;
}

/**
 * Fixed surface residuals (crater rims, canyon floors, albedo edges) left in TAUICE: the mean over many
 * low-cloud-season days of the clipped small-scale detail (tau minus its TEMPLATE_KM box mean).
 */
export const TEMPLATE_KM = 90;
export const TEMPLATE_CLIP = 0.06;

export function detailOf(day) {
  const { g, tau } = day;
  const ok = usableMask(g, day.obs, day.cap, { maxLat: 75, capKm: 60, edgeKm: 15 });
  const { mean, frac } = boxMean(g, tau, ok, TEMPLATE_KM);
  const d = new Float32Array(g.n);
  for (let i = 0; i < g.n; i++) {
    if (!ok[i] || frac[i] < 0.6) ok[i] = 0;
    else d[i] = Math.max(-TEMPLATE_CLIP, Math.min(TEMPLATE_CLIP, tau[i] - mean[i]));
  }
  return { d, ok };
}
