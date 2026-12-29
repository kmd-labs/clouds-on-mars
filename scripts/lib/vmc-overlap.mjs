/** Same-day overlap with the EXI and IUVS day composites, and the nearest EXI image in time. */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { ROOT } from './vmc-io.mjs';
import { PPD } from './vmc-project.mjs';

export const SETS = { exi: 'exi-2025', iuvs: 'iuvs-2025' };
const cache = {};

/** Value plane (720 x 360, 0.5 deg, north first, 255 = no data) of one dataset day, or null. */
export function dayValues(source, date) {
  const dir = path.join(ROOT, 'src/assets/data/datasets', SETS[source]);
  const meta = (cache[source] ??= JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')));
  const f = meta.frames.find(x => x.date === date);
  if (!f) return null;
  const chunk = (cache[source + f.chunk] ??= zlib.gunzipSync(fs.readFileSync(path.join(dir, meta.chunks[f.chunk].file))));
  const size = 720 * 360, step = chunk.length / meta.chunks[f.chunk].frames; // value is the first plane of a frame
  return chunk.subarray(f.slot * step, f.slot * step + size);
}

/** Area-weighted share of the VMC footprint (alpha > 0.5) that the day composite also observed. */
export function overlapShare(values, alpha) {
  let all = 0, seen = 0;
  const W2 = 360 * PPD;
  for (let k = 0; k < alpha.length; k++) {
    if (alpha[k] < 128) continue;
    const lat = 90 - (Math.floor(k / W2) + 0.5) / PPD, lon = -180 + ((k % W2) + 0.5) / PPD;
    const w = Math.cos((lat * Math.PI) / 180);
    all += w;
    if (values[Math.floor((90 - lat) * 2) * 720 + Math.floor((lon + 180) * 2)] !== 255) seen += w;
  }
  return all ? +(seen / all).toFixed(2) : 0;
}

let exiTimes = null;
export function nearestExi(utc) {
  if (!exiTimes) {
    const dir = path.join(ROOT, 'scripts/.cache/exi');
    exiTimes = !fs.existsSync(dir) ? [] : fs.readdirSync(dir).flatMap(file => {
      const m = /^emm_exi_l2a_(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)_.*\.fits/.exec(file);
      return m ? [{ file, t: Date.UTC(m[1], m[2] - 1, m[3], m[4], m[5], m[6]) }] : [];
    });
  }
  const t = Date.parse(utc + 'Z');
  const best = exiTimes.reduce((a, b) => (!a || Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a), null);
  return best && { file: best.file, utc: new Date(best.t).toISOString().slice(0, 19), minutesFromVmc: Math.round((best.t - t) / 60000) };
}
