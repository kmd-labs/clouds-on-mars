#!/usr/bin/env node
/**
 * Emirates Mars Mission (Hope) EXI full-disk images -> daily gridded UV cloud index.
 *
 * Source: EMM Science Data Center (free account in .env, see scripts/lib/emm-client.mjs), EXI L2a
 * calibrated images, 2048 x 1536, filter F320 (320 nm: water-ice clouds bright over a UV-dark surface).
 * Each file carries per-pixel geometry (LAT, LONG, INA incidence, EMA emission, HEIGHT > 0 = ray misses the disk (stored scaled, so test < 0.5 km)),
 * so projecting onto the 0.5 deg grid is a direct scatter, no SPICE needed.
 *
 * Cloud index: brightness divided by the image's own median brightness for the same viewing geometry
 * (bins of cos incidence x cos emission over the |lat| < 50 disk). This removes illumination and the UV
 * limb brightening (longer atmospheric path near the disk edge) that would otherwise read as cloud.
 * 1 = typical surface for that geometry; clouds and ice reach 1.5-3.
 * Limit: 1 is relative to the image itself, so haze spread over the whole disk is normalised away.
 * Several images a day (different local times and sub-spacecraft longitudes) are merged per pixel,
 * weighted toward near-nadir, well-lit views.
 *
 * Writes day planes to scripts/.cache/planes/exi/ (field `uv`), used by build-datasets.mjs.
 * Usage: node scripts/fetch-exi.mjs --from 2025-11-01 --to 2025-12-31 [--filter f320]
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createClient } from './lib/emm-client.mjs';
import { CACHE, ROOT, arg, dayRange, pool } from './lib/util.mjs';
import { readFits, hdu, imageData } from './lib/fits.mjs';
import { N, cellOf, hasDayPlanes, writeDayPlanes } from './lib/grid.mjs';

const FROM = arg('from', '2025-11-01');
const TO = arg('to', '2025-12-31');
const FILTER = arg('filter', 'f320');
const MAX_INA = 75;
const MAX_EMA = 68;
const GEO_BINS = 10; // per axis, over cos(angle) in [0.2, 1]
const MIN_BIN_SAMPLES = 80;

const emm = await createClient({ envPath: path.join(ROOT, '.env') });
const days = dayRange(FROM, TO);
const end = new Date(Date.parse(TO + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
const files = (await emm.listScience({ instrument: 'exi', levels: ['l2a'], start: FROM, end }))
  .filter(f => f.file_name.includes(`_${FILTER}_`))
  .sort((a, b) => a.timetag.localeCompare(b.timetag));
console.log(`EXI ${FILTER} ${FROM}..${TO}: ${files.length} images`);

const geoBin = mu => Math.max(0, Math.min(GEO_BINS - 1, Math.floor(((mu - 0.2) / 0.8) * GEO_BINS)));

function projectImage(gz) {
  const hdus = readFits(zlib.gunzipSync(gz));
  const sci = imageData(hdu(hdus, 'SCI'));
  const lat = imageData(hdu(hdus, 'LAT'));
  const lon = imageData(hdu(hdus, 'LONG'));
  const ina = imageData(hdu(hdus, 'INA'));
  const ema = imageData(hdu(hdus, 'EMA'));
  const height = imageData(hdu(hdus, 'HEIGHT'));
  const n = sci.length;
  const mui = new Float32Array(n);
  const mue = new Float32Array(n);
  const ok = new Uint8Array(n);
  // Reference brightness per (incidence, emission) bin from the low-latitude disk
  const samples = Array.from({ length: GEO_BINS * GEO_BINS }, () => []);
  const all = [];
  for (let i = 0; i < n; i++) {
    if (!(height[i] < 0.5 && ina[i] < MAX_INA && ema[i] < MAX_EMA && sci[i] > 0)) continue;
    ok[i] = 1;
    mui[i] = Math.cos((ina[i] * Math.PI) / 180);
    mue[i] = Math.cos((ema[i] * Math.PI) / 180);
    if (Math.abs(lat[i]) < 50 && (i & 3) === 0) {
      samples[geoBin(mui[i]) * GEO_BINS + geoBin(mue[i])].push(sci[i]);
      if ((i & 31) === 0) all.push(sci[i] / mui[i]);
    }
  }
  if (all.length < 300) return null;
  const ref = samples.map(s => {
    if (s.length < MIN_BIN_SAMPLES) return NaN;
    s.sort((x, y) => x - y);
    return s[s.length >> 1];
  });
  const sum = new Float64Array(N);
  const wsum = new Float64Array(N);
  for (let i = 0; i < n; i++) {
    if (!ok[i]) continue;
    const r = ref[geoBin(mui[i]) * GEO_BINS + geoBin(mue[i])];
    // Geometry bins without enough low-latitude reference pixels are skipped: a fallback normalisation
    // there produced bright rectangular artefacts near the disk edge
    if (!Number.isFinite(r)) continue;
    const idx = sci[i] / r;
    const c = cellOf(lat[i], lon[i]);
    if (c < 0) continue;
    const w = mue[i] * mui[i];
    sum[c] += idx * w;
    wsum[c] += w;
  }
  return { sum, wsum, ls: Number(hdus[0].cards.LSUBS), my: Number(hdus[0].cards.MARSYEAR) };
}

const byDay = new Map();
for (const f of files) {
  const d = f.timetag.slice(0, 10);
  if (!byDay.has(d)) byDay.set(d, []);
  byDay.get(d).push(f);
}

let done = 0;
await pool(days, 2, async date => {
  if (hasDayPlanes('exi', date)) return;
  const list = byDay.get(date) ?? [];
  if (!list.length) return console.warn(`  ${date}: no ${FILTER} images`);
  const sum = new Float64Array(N);
  const wsum = new Float64Array(N);
  const ls = [];
  let my = 0;
  for (const f of list) {
    const file = path.join(CACHE, 'exi', f.file_name);
    try {
      if (!fs.existsSync(file)) {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        await emm.download(f, path.dirname(file));
      }
      const p = projectImage(fs.readFileSync(file));
      if (!p) continue;
      for (let i = 0; i < N; i++) if (p.wsum[i]) { sum[i] += p.sum[i]; wsum[i] += p.wsum[i]; }
      ls.push(p.ls);
      my = p.my;
    } catch (e) {
      console.warn(`  ${f.file_name}: ${e.message}`);
    }
  }
  if (!ls.length) return;
  const uv = new Float32Array(N).fill(NaN);
  for (let i = 0; i < N; i++) if (wsum[i] > 0.05) uv[i] = sum[i] / wsum[i];
  writeDayPlanes('exi', date, { ls: ls.reduce((a, b) => a + b, 0) / ls.length, my, images: ls.length, units: { uv: 'relative_uv_brightness' } }, { uv });
  if (++done % 5 === 0) console.log(`  ${done} days`);
});
console.log('EXI done');
