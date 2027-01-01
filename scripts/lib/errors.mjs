/**
 * Uncertainty planes, shipped beside a dataset but apart from its values, so that nothing of them is read until
 * someone taps a place: `err.json` and `err-NN.bin.gz` (EIGHT days a piece, like the value chunks).
 *
 * One byte per 1 deg cell (360 x 180, north first, from 180 W): 0 = none, else 10^(lo + (q - 1) / perDecade) in the
 * units of the value. The step between two bytes is 3.7 %, so rounding moves an uncertainty by at most 1.8 % (it is
 * shown with two figures). A 1 deg cell is the root mean square of the 0.5 deg cells in it: the footprints the values
 * are made from are wider than that, so neighbours hardly differ.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { CHUNK, H, W } from './grid.mjs';

const LO = -4;
const PER_DECADE = 64;

const encode = e => (e > 0 ? Math.max(1, Math.min(255, Math.round((Math.log10(e) - LO) * PER_DECADE) + 1)) : 0);

/** 0.5 deg plane (NaN = none) -> 1 deg bytes. */
function coarse(a) {
  const out = new Uint8Array((W / 2) * (H / 2));
  for (let r = 0; r < H / 2; r++) {
    for (let c = 0; c < W / 2; c++) {
      let sum = 0;
      let n = 0;
      for (const i of [2 * r * W + 2 * c, 2 * r * W + 2 * c + 1, (2 * r + 1) * W + 2 * c, (2 * r + 1) * W + 2 * c + 1]) {
        if (Number.isFinite(a[i])) {
          sum += a[i] * a[i];
          n++;
        }
      }
      out[r * (W / 2) + c] = n ? encode(Math.sqrt(sum / n)) : 0;
    }
  }
  return out;
}

/** days: [{ date, err: [Float32, ...] }] in frame order; `species` says which plane belongs to which value. */
export function writeErrors(dir, species, days) {
  for (const f of fs.readdirSync(dir)) if (/^err(-\d+)?\.(bin\.gz|json)$/.test(f)) fs.rmSync(path.join(dir, f));
  const pieces = [];
  let total = 0;
  for (let c = 0; c * CHUNK < days.length; c++) {
    const part = days.slice(c * CHUNK, (c + 1) * CHUNK);
    const file = `err-${String(c).padStart(2, '0')}.bin.gz`;
    const gz = zlib.gzipSync(Buffer.concat(part.flatMap(d => d.err.map(coarse))), { level: 9 });
    fs.writeFileSync(path.join(dir, file), gz);
    total += gz.length;
    pieces.push({ file, dates: part.map(d => d.date) });
  }
  const planes = days[0].err.length;
  fs.writeFileSync(path.join(dir, 'err.json'), JSON.stringify({ grid: { width: W / 2, height: H / 2 }, lo: LO, perDecade: PER_DECADE, planes, species, pieces }));
  console.log(`  uncertainties ${path.basename(dir)}: ${pieces.length} pieces, ${(total / 1e6).toFixed(2)} MB`);
}
