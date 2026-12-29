/**
 * Input of the disk detector for the 2025 UV cloud index (MAVEN IUVS, Hope EXI): the 0.5 deg day planes of
 * fetch-iuvs.mjs / fetch-exi.mjs, masked with the surface-ice (`cap`) plane the app ships for the same day.
 * The index (1 = bare surface) is mapped to a pseudo optical depth F = (index - 1) * UV_SCALE so the MARCI
 * size and contrast rules apply.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { boxMean, dilate, erode, makeGrid } from './shapes-grid.mjs';
import { readDayPlanes } from './grid.mjs';

export const UV_SCALE = 0.25;
const UV_MAX_LAT = 65;

export function datasetMeta(root, id) {
  return JSON.parse(fs.readFileSync(path.join(root, 'src/assets/data/datasets', id, 'meta.json'), 'utf8'));
}

/** date -> Uint8Array cap bytes (fraction = byte / 200) from a shipped dataset. */
export function capPlanes(root, id) {
  const meta = datasetMeta(root, id);
  const n = meta.grid.width * meta.grid.height;
  const chunks = new Map();
  return date => {
    const f = meta.frames.find(x => x.date.slice(0, 10) === date);
    if (!f) return null;
    if (!chunks.has(f.chunk)) chunks.set(f.chunk, zlib.gunzipSync(fs.readFileSync(path.join(root, 'src/assets/data/datasets', id, meta.chunks[f.chunk].file))));
    const base = f.slot * meta.encoding.planes.length * n + meta.encoding.planes.indexOf('cap') * n;
    return chunks.get(f.chunk).subarray(base, base + n);
  };
}

export function uvFields(source, date, cap) {
  const day = readDayPlanes(source, date);
  if (!day) return null;
  const g = makeGrid(720);
  const uv = day.fields.uv;
  const seen = new Uint8Array(g.n), ice = new Uint8Array(g.n);
  for (let i = 0; i < g.n; i++) {
    if (Number.isFinite(uv[i])) seen[i] = 1;
    if (cap && cap[i] > 20 && cap[i] !== 255) ice[i] = 1;
  }
  const ok = erode(g, seen, 40);
  const nearIce = dilate(g, ice, 150);
  for (let i = 0; i < g.n; i++) if (nearIce[i] || Math.abs(g.lat[(i / g.w) | 0]) > UV_MAX_LAT) ok[i] = 0;
  const F0 = new Float32Array(g.n);
  for (let i = 0; i < g.n; i++) if (ok[i]) F0[i] = (uv[i] - 1) * UV_SCALE;
  const F = boxMean(g, F0, ok, 20).mean;
  const bg = boxMean(g, F0, ok, 160).mean;
  const HP = new Float32Array(g.n);
  for (let i = 0; i < g.n; i++) HP[i] = ok[i] ? F[i] - bg[i] : 0;
  return { g, F, HP, ok, raw: uv, date, ls: day.info.ls };
}
