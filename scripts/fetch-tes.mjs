#!/usr/bin/env node
/**
 * Mars Global Surveyor TES (thermal infrared, nadir) -> one month of daily water-ice and dust maps (`tes-my25`).
 *
 * Source: PDS Atmospheres node, bundle urn:nasa:pds:mgs_tes_atmos_dust-ice (Montabone, Smith, Wolff and Cantor 2023),
 * single IR retrievals, one fixed-width table per 30 deg of Ls. No login. About 40 MB for MY25 Ls 90-120.
 *   columns: SCLK OCK UTC LON(east, 0-360) LAT L_S LTST IR_CDOD IR_CDOD_UNC IR_CWIOD TSURF SPEC PSURF
 *   IR_CWIOD = water-ice ABSORPTION optical depth at 12.1 um, IR_CDOD = dust ABSORPTION optical depth at 9.3 um
 *   (scattering is not modelled). Daytime only (~2 pm local). IR_CDOD_UNC is the archive's uncertainty estimate for both.
 *
 * Gridding (per UTC day): retrievals with uncertainty <= MAX_UNC are averaged into every 0.5 deg cell whose centre is
 * within RADIUS_DEG (great circle) of them, weighted by exp(-d^2 / 2 sigma^2) / unc^2. TES saw about 12 narrow daytime
 * strips a day, 29 deg apart, so most of each map is empty and stays empty: no gap is filled, no other day is borrowed.
 * Negative single retrievals are kept in the average, as the user guide advises; a negative cell mean is stored as 0.
 * Polar caps: no TES cap edge is used; the MY34-36 seasonal envelope at the same Ls (lib/grid.mjs compositeCaps).
 *
 * Uncertainty (err.json, err-NN.bin.gz): per cell the same-weighted root mean square of the retrievals'
 * IR_CDOD_UNC, i.e. the typical error of one retrieval there, not divided by sqrt(n) (neighbouring retrievals share
 * systematic errors). `--errors-only` writes only those files and leaves the maps as they are.
 *
 * Usage: node scripts/fetch-tes.mjs [--errors-only] [--from 2001-01-01] [--to 2001-01-31] [--radius 1.5]
 * Writes src/assets/data/datasets/tes-my25/ and adds its entry to datasets/index.json
 * (build-datasets.mjs keeps entries it did not build).
 */
import fs from 'node:fs';
import path from 'node:path';
import { CACHE, ROOT, arg, cachedFile, dayRange, fetchBuf, flag, marsYear } from './lib/util.mjs';
import { writeErrors } from './lib/errors.mjs';
import { H, N, W, STEP, compositeCaps, latOfRow, lonOfCol, lsBin, readClimatology, writeDataset } from './lib/grid.mjs';
import { solarLongitude } from '../src/app/core/utils/mars-clock.ts';

const ID = 'tes-my25';
const FROM = arg('from', '2001-01-01');
const TO = arg('to', '2001-01-31');
const RADIUS = Number(arg('radius', 1.5));
const SIGMA = RADIUS / 2;
const MAX_UNC = Number(arg('max-unc', 0.1));
const BASE = 'https://atmos.nmsu.edu/PDS/data/PDS4/mgs_tes_atmos_dust-ice/data_IR_Aerosol_Optical_Depth';
/** Files covering the default month; add the neighbouring Ls ranges here to use other dates. */
const FILES = ['MY25/TES_COD_IR_MY25_Ls090_Ls120'];
const RAD = Math.PI / 180;

const byDay = new Map();
let lsDiffMax = 0;
let lsDiffSum = 0;
let lsN = 0;
let total = 0;
let dropped = 0;
for (const f of FILES) {
  const name = path.basename(f);
  await cachedFile(path.join(CACHE, 'tes', `${name}.xml`), () => fetchBuf(`${BASE}/${f}.xml`));
  const text = (await cachedFile(path.join(CACHE, 'tes', `${name}.dat`), () => fetchBuf(`${BASE}/${f}.dat`, { timeoutMs: 600_000 }))).toString('latin1');
  const lines = text.split('\n');
  if (!/^SCLK OCK UTC LON LAT L_S LTST IR_CDOD IR_CDOD_UNC IR_CWIOD/.test(lines[0])) throw new Error(`${name}: unexpected columns: ${lines[0]}`);
  for (let k = 1; k < lines.length; k++) {
    const c = lines[k].trim().split(/\s+/);
    if (c.length !== 13) continue;
    const date = c[2].slice(0, 10);
    if (date < FROM || date > TO) continue;
    total++;
    const [lon, lat, ls, dust, unc, ice] = [+c[3], +c[4], +c[5], +c[7], +c[8], +c[9]];
    if (k % 500 === 0) {
      const d = Math.abs(((solarLongitude(Date.parse(c[2])) - ls + 540) % 360) - 180);
      lsDiffMax = Math.max(lsDiffMax, d);
      lsDiffSum += d;
      lsN++;
    }
    if (!(unc > 0 && unc <= MAX_UNC) || !Number.isFinite(ice) || !Number.isFinite(dust)) {
      dropped++;
      continue;
    }
    if (!byDay.has(date)) byDay.set(date, []);
    byDay.get(date).push({ lat, lon, ls, ice, dust, unc, w: 1 / (unc * unc) });
  }
}
console.log(`${total} retrievals in ${FROM}..${TO}, ${dropped} dropped (uncertainty > ${MAX_UNC})`);
console.log(`Ls check, mars-clock.ts against the archive's L_S: mean ${(lsDiffSum / lsN).toFixed(4)} deg, max ${lsDiffMax.toFixed(4)} deg (${lsN} samples)`);

function grid(points) {
  const ice = new Float64Array(N);
  const dust = new Float64Array(N);
  const den = new Float64Array(N);
  const var_ = new Float64Array(N);
  for (const p of points) {
    const r0 = Math.max(0, Math.floor((90 - p.lat - RADIUS) / STEP));
    const r1 = Math.min(H - 1, Math.floor((90 - p.lat + RADIUS) / STEP));
    for (let row = r0; row <= r1; row++) {
      const lat = latOfRow(row);
      const span = Math.min(180, RADIUS / Math.max(0.02, Math.cos(lat * RAD)));
      const col0 = Math.floor((((p.lon - span + 180) % 360) + 360) % 360 / STEP);
      const nCol = Math.min(W, Math.ceil((2 * span) / STEP) + 1);
      for (let q = 0; q < nCol; q++) {
        const col = (col0 + q) % W;
        const dLon = ((((lonOfCol(col) - p.lon) % 360) + 540) % 360) - 180;
        const cosd = Math.sin(lat * RAD) * Math.sin(p.lat * RAD) + Math.cos(lat * RAD) * Math.cos(p.lat * RAD) * Math.cos(dLon * RAD);
        const d = Math.acos(Math.min(1, cosd)) / RAD;
        if (d > RADIUS) continue;
        const i = row * W + col;
        const w = p.w * Math.exp(-(d * d) / (2 * SIGMA * SIGMA));
        ice[i] += w * p.ice;
        dust[i] += w * p.dust;
        den[i] += w;
        var_[i] += w * p.unc * p.unc;
      }
    }
  }
  const mean = a => Float32Array.from(a, (v, i) => (den[i] ? Math.max(0, v / den[i]) : NaN));
  const err = Float32Array.from(var_, (v, i) => (den[i] ? Math.sqrt(v / den[i]) : NaN));
  return { value: mean(ice), dust: mean(dust), err: [err] };
}

const days = dayRange(FROM, TO)
  .filter(date => byDay.has(date))
  .map(date => {
    const pts = byDay.get(date);
    const ls = pts.reduce((a, p) => a + p.ls, 0) / pts.length;
    return { date, ls, my: marsYear(date, ls), ...grid(pts), extra: { profiles: pts.length } };
  });
if (!days.length) throw new Error('no TES retrievals in the date range');
const writeTesErrors = () => writeErrors(path.join(ROOT, 'src/assets/data/datasets', ID), { h2o: 0, dust: 0 }, days);
if (flag('errors-only')) {
  writeTesErrors();
  process.exit(0);
}

const caps = compositeCaps(days, () => null);
days.forEach((d, i) => (d.cap = caps[i]));

/** mean(value) / mean(climatology tau) over co-located cells, |lat| < 60 (as build-datasets.mjs). */
let v = 0;
let c = 0;
for (const d of days) {
  const clim = readClimatology(lsBin(d.ls))?.fields.tau;
  if (!clim) continue;
  for (let i = 60 * W; i < N - 60 * W; i += 7) if (Number.isFinite(d.value[i]) && Number.isFinite(clim[i])) { v += d.value[i]; c += clim[i]; }
}
const climGain = c > 0 ? +(v / c).toFixed(4) : null;

const title = 'MGS TES · infrared ice & dust · Jan 2001';
const meta = writeDataset(
  {
    id: ID,
    group: 'archive',
    title,
    sources: ['tes'],
    climGain,
    encoding: {
      scale: 0.003,
      unit: 'τ ice (IR absorption, 12.1 µm)',
      displayMax: 0.25,
      kind: 'tau-ir',
      dustScale: 0.003,
      dustUnit: 'τ dust (IR absorption, 9.3 µm)',
      dustDisplayMax: 0.4
    }
  },
  days
);
writeTesErrors();

// ---- manifest entry (same figures as build-datasets.mjs)
const file = path.join(ROOT, 'src/assets/data/datasets/index.json');
if (fs.existsSync(file)) {
  const index = JSON.parse(fs.readFileSync(file, 'utf8'));
  const f = meta.frames;
  let missingDays = 0;
  for (let i = 1; i < f.length; i++) missingDays += Math.max(0, (Date.parse(f[i].date) - Date.parse(f[i - 1].date)) / 86400000 - 1);
  const valid = f.reduce((a, x) => a + Math.round(x.coverage * N), 0);
  const entry = {
    id: ID,
    title,
    from: f[0].date,
    to: f[f.length - 1].date,
    frames: f.length,
    group: 'archive',
    sameDaysOnly: true,
    stats: {
      days: f.length,
      missingDays,
      meanCoverage: f.reduce((a, x) => a + x.coverage, 0) / f.length,
      validCells: valid,
      missingCells: f.length * N - valid,
      images: 0,
      profiles: f.reduce((a, x) => a + x.profiles, 0)
    }
  };
  index.datasets = [...index.datasets.filter(d => d.id !== ID), entry];
  fs.writeFileSync(file, JSON.stringify(index, null, 1));
}
console.log(`${ID}: ${days.length} days, Ls ${days[0].ls.toFixed(2)}..${days.at(-1).ls.toFixed(2)}, MY ${days[0].my}, climGain ${climGain}`);
