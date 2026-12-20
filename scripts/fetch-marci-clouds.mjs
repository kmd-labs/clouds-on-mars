#!/usr/bin/env node
/**
 * MRO MARCI daily water-ice cloud maps (MSSS / SSI, Wolff et al. 2019, Icarus 332, 24-49,
 * https://asimov.msss.com/mro_marci_iceclouds/) -> day planes + multi-year seasonal climatology.
 *
 * Source: one gzipped FITS per day, 2880 x 1440 simple-cylindrical (0.125 deg/px, lon -180..180 E,
 * FITS row 1 = south) with TAUICE (water-ice optical depth, 320 nm), LTST and POLARCAP (0/1) extensions.
 *
 * 1. Downloads the requested Mars Years into scripts/.cache/marci/ (re-runs only fetch missing days).
 * 2. Writes 0.5 deg day planes (fields `tau`, `cap`, `seen`) to scripts/.cache/planes/marci/ for --planes MYs.
 * 3. With --climatology, averages every cached day into 5 deg Ls bins -> scripts/.cache/planes/climatology/
 *    (fields `tau` mean, `n` days observed, `capFreq` share of observed days with surface ice) and ships
 *    src/assets/data/climatology/ls-NN.bin.gz (tau byte * 0.003, then capFreq byte / 254).
 *
 * Usage: node scripts/fetch-marci-clouds.mjs --my 34,35,36 --planes 36 --climatology
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { CACHE, ROOT, arg, cachedFile, fetchBuf, flag, pool } from './lib/util.mjs';
import { readFits, hdu, imageData } from './lib/fits.mjs';
import { CLIM_BIN, H, N, W, lsBin, writeDayPlanes } from './lib/grid.mjs';

const BASE = 'https://asimov.msss.com/mro_marci_iceclouds/docs/cld_daily';
const MARS_YEARS = String(arg('my', '36')).split(',').map(Number);
const PLANES_FOR = new Set(String(arg('planes', '36')).split(',').filter(Boolean).map(Number));
const CLIMATOLOGY = flag('climatology');
const CONCURRENCY = Number(arg('concurrency', 4));
const SRC_W = 2880;
const SRC_H = 1440;
const FACTOR = SRC_W / W;
const MIN_VALID = 0.25; // share of source pixels in a 4x4 block that must be valid

const MONTHS = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };
function parseDateObs(s) {
  const m = /^(\d{4}) ([A-Z]{3}) (\d{1,2}) (\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)$/.exec(s.trim());
  if (!m) return null;
  const sec = Number(m[6]);
  return new Date(Date.UTC(+m[1], MONTHS[m[2]], +m[3], +m[4], +m[5], Math.floor(sec), Math.round((sec % 1) * 1000)));
}

/** One daily map at 0.5 deg: tau (NaN = none), cap (0/1), seen (1 where the surface was observed). */
export function processMarciDay(gz) {
  const hdus = readFits(zlib.gunzipSync(gz));
  const prim = hdus[0].cards;
  const tau = imageData(hdu(hdus, 'TAUICE'));
  const cap = imageData(hdu(hdus, 'POLARCAP'));
  const tauOut = new Float32Array(N).fill(NaN);
  const capOut = new Float32Array(N);
  const seen = new Float32Array(N);
  const block = FACTOR * FACTOR;
  for (let oy = 0; oy < H; oy++) {
    const srcY0 = (H - 1 - oy) * FACTOR; // output row 0 = north; FITS row 0 = south
    for (let ox = 0; ox < W; ox++) {
      let s = 0, c = 0, capN = 0;
      for (let dy = 0; dy < FACTOR; dy++) {
        const row = (srcY0 + dy) * SRC_W + ox * FACTOR;
        for (let dx = 0; dx < FACTOR; dx++) {
          const v = tau[row + dx];
          if (!Number.isNaN(v)) { s += v; c++; }
          if (cap[row + dx] >= 1) capN++;
        }
      }
      const o = oy * W + ox;
      if (c >= block * MIN_VALID) {
        tauOut[o] = Math.max(0, s / c);
        seen[o] = 1;
      }
      // The cap test runs on observed pixels; treat a flagged block as observed too
      if (capN * 2 >= block) { capOut[o] = 1; seen[o] = 1; }
    }
  }
  const date = parseDateObs(prim['DATE-OBS'] || '');
  return { date: date ? date.toISOString() : null, ls: Number(prim.LSUBS), my: Math.floor(Number(prim.MARSYEAR)), tau: tauOut, cap: capOut, seen };
}

// ---------------------------------------------------------------- climatology accumulators
const bins = 360 / CLIM_BIN;
const acc = CLIMATOLOGY
  ? Array.from({ length: bins }, () => ({ sum: new Float32Array(N), n: new Uint16Array(N), capN: new Uint16Array(N), seenN: new Uint16Array(N), days: 0 }))
  : null;

for (const my of MARS_YEARS) {
  const html = (await fetchBuf(`${BASE}/my${my}/clouds_index_my${my}.html`)).toString('utf8');
  const names = [...new Set(html.match(/cld_\d{4}_\d{3}_\d{3}\.fits\.gz/g) || [])].sort();
  const wantPlanes = PLANES_FOR.has(my);
  console.log(`MY${my}: ${names.length} days${wantPlanes ? ' (+ day planes)' : ''}${CLIMATOLOGY ? ' (+ climatology)' : ''}`);
  let done = 0;
  await pool(names, CONCURRENCY, async name => {
    let gz;
    try {
      gz = await cachedFile(path.join(CACHE, 'marci', name), () => fetchBuf(`${BASE}/my${my}/${name}`));
    } catch (e) {
      return console.warn(`  skip ${name}: ${e.message}`);
    }
    if (++done % 100 === 0) console.log(`  ${done}/${names.length}`);
    if (!wantPlanes && !CLIMATOLOGY) return;
    const d = processMarciDay(gz);
    if (!d.date) return;
    if (wantPlanes) {
      writeDayPlanes('marci', d.date.slice(0, 10), { ls: d.ls, my: d.my, id: name.replace('.fits.gz', ''), dateTime: d.date }, { tau: d.tau, cap: d.cap, seen: d.seen });
    }
    if (acc) {
      const a = acc[lsBin(d.ls)];
      a.days++;
      for (let i = 0; i < N; i++) {
        if (!Number.isNaN(d.tau[i])) { a.sum[i] += d.tau[i]; a.n[i]++; }
        if (d.seen[i]) { a.seenN[i]++; if (d.cap[i]) a.capN[i]++; }
      }
    }
  });
}

if (acc) {
  const outDir = path.join(ROOT, 'src/assets/data/climatology');
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  const index = [];
  acc.forEach((a, b) => {
    const tau = new Float32Array(N).fill(NaN);
    const capFreq = new Float32Array(N);
    const n = new Float32Array(N);
    const bytes = Buffer.alloc(2 * N);
    for (let i = 0; i < N; i++) {
      n[i] = a.n[i];
      if (a.n[i] >= 2) tau[i] = a.sum[i] / a.n[i];
      if (a.seenN[i]) capFreq[i] = a.capN[i] / a.seenN[i];
      bytes[i] = Number.isNaN(tau[i]) ? 255 : Math.min(254, Math.round(tau[i] / 0.003));
      bytes[N + i] = Math.round(capFreq[i] * 254);
    }
    const key = `ls${String(b).padStart(2, '0')}`;
    writeDayPlanes('climatology', key, { ls: b * CLIM_BIN + CLIM_BIN / 2, days: a.days, years: MARS_YEARS }, { tau, capFreq, n });
    const file = `ls-${String(b).padStart(2, '0')}.bin.gz`;
    fs.writeFileSync(path.join(outDir, file), zlib.gzipSync(bytes, { level: 9 }));
    index.push({ bin: b, lsFrom: b * CLIM_BIN, lsTo: (b + 1) * CLIM_BIN, days: a.days, file });
  });
  fs.writeFileSync(
    path.join(outDir, 'index.json'),
    JSON.stringify({
      source: 'MRO MARCI water-ice optical depth, MSSS/SSI (Wolff et al. 2019)',
      years: MARS_YEARS,
      binDeg: CLIM_BIN,
      grid: { width: W, height: H },
      encoding: { tauScale: 0.003, noData: 255, capFreqScale: 1 / 254, planes: ['tau', 'capFreq'] },
      bins: index
    })
  );
  console.log(`climatology: ${bins} bins from MY${MARS_YEARS.join(', ')}`);
}
console.log('MARCI done');
