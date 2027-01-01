#!/usr/bin/env node
/**
 * MRO Mars Climate Sounder (infrared limb sounder) -> daily gridded water-ice and dust columns, plus a
 * CO2 cloud-forming conditions index.
 *
 * Source: PDS Atmospheres node, MCS DDR v6 (`MROM_2xxx/DATA/YYYY/YYYYMM/YYYYMMDD/YYYYMMDDHH_DDR.TAB`, six
 * 4-hour files a day). Profile summary rows (DDR1, 77 columns) and the level rows that follow each of them
 * (DDR2, 15 columns: Pres [Pa], T [K], ...):
 *   L_s, LTST (fraction of a sol), Profile_lat, Profile_lon, Dust_column, H2Oice_column (-9999 = none).
 * MCS views the limb, so each profile represents a few hundred km along the line of sight. Daytime profiles
 * (~5:30 pm true solar time in late 2025) are splatted onto the 0.5 deg grid with a Gaussian footprint.
 *
 * MCS v6 publishes no CO2-ice retrievals for this period (CO2ice columns are all -9999), so the CO2 field is
 * the coldest margin to the CO2 frost point over the profile, T - Tfrost(p), Tfrost = 3182.48 /
 * (23.3494 - ln(p / 100 Pa)) (James et al. 1992): <= 0 K means CO2 can condense. Stored as the index
 * (3 K - min margin) / 6 K, clipped to 0..1. Ice and dust use daytime profiles (~5:30 pm); the CO2 index uses all
 * profiles, since CO2 freezes mostly at night and in polar night.
 * Writes day planes to scripts/.cache/planes/mcs/ (fields `ice`, `dust`, `co2`, and `ice_err`, `dust_err`: the
 * typical error of one retrieval, DDR1 Dust_column_err / H2Oice_column_err), used by build-datasets.mjs.
 * `--errors-only` adds the error planes to days already built, from the cached files alone (no network).
 * Usage: node scripts/fetch-mcs.mjs --from 2025-11-01 --to 2025-12-31 [--errors-only]
 */
import fs from 'node:fs';
import path from 'node:path';
import { CACHE, arg, cachedFile, dayRange, fetchBuf, flag, marsYear, pool } from './lib/util.mjs';
import { H, N, W, STEP, cellOf, hasDayPlanes, readDayPlanes, writeDayPlanes } from './lib/grid.mjs';

const BASE = 'https://atmos.nmsu.edu/PDS/data';
const FROM = arg('from', '2025-11-01');
const TO = arg('to', '2025-12-31');
const SIGMA_DEG = 1.6;
const MIN_WEIGHT = 0.25;
const DAY_LTST = [0.375, 0.79]; // 09:00 - 19:00 local true solar time

// ---- which PDS volume holds which month (one volume per month, numbered upward)
async function volumeIndex() {
  const file = path.join(CACHE, 'mcs', 'volumes.json');
  const known = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  const need = [...new Set(dayRange(FROM, TO).map(d => d.slice(0, 7).replace('-', '')))];
  if (need.every(m => known[m])) return known;
  // MROM_2239 held Jul 2026; scan a window around the needed months
  for (let v = 2215; v <= 2245; v++) {
    const vol = `MROM_${v}`;
    if (Object.values(known).includes(vol)) continue;
    try {
      const years = (await fetchBuf(`${BASE}/${vol}/DATA/`, { tries: 1 })).toString().match(/href="(20\d\d)\//g) || [];
      for (const y of years.map(s => s.slice(6, 10))) {
        const months = (await fetchBuf(`${BASE}/${vol}/DATA/${y}/`)).toString().match(/href="(20\d{4})\//g) || [];
        for (const m of months) known[m.slice(6, 12)] = vol;
      }
    } catch {
      /* volume does not exist yet */
    }
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(known, null, 1));
  return known;
}

const frostPoint = pa => 3182.48 / (23.3494 - Math.log(pa / 100));

function parseDDR(text) {
  const out = [];
  let cur = null;
  for (const line of text.split('\n')) {
    if (line.charCodeAt(0) !== 48 /* '0' */ || line[1] !== ',') continue;
    const f = line.split(',');
    const num = i => {
      const v = Number(f[i]);
      return v <= -9998 ? NaN : v;
    };
    if (f.length === 77) {
      cur = { ls: num(4), ltst: num(11), lat: num(12), lon: num(13), dust: num(25), dustErr: num(26), ice: num(29), iceErr: num(30), co2Margin: Infinity };
      out.push(cur);
    } else if (f.length === 15 && cur) {
      // DDR2 level row of the preceding profile: Pres [Pa], T [K]
      const p = num(1);
      const t = num(2);
      if (p > 0 && t > 0) cur.co2Margin = Math.min(cur.co2Margin, t - frostPoint(p));
    }
  }
  for (const p of out) p.co2 = Number.isFinite(p.co2Margin) ? Math.max(0, Math.min(1, (3 - p.co2Margin) / 6)) : NaN;
  return out;
}

/** `errKey`: also return, per cell, the same-weighted root mean square of the retrievals' own errors (not divided by
 *  sqrt(n): neighbouring retrievals share their systematic errors, so averaging does not earn a smaller one). */
function splat(profiles, key, errKey) {
  const sum = new Float64Array(N);
  const wsum = new Float64Array(N);
  const esum = new Float64Array(N);
  const ew = new Float64Array(N);
  const r = Math.ceil((3 * SIGMA_DEG) / STEP);
  for (const p of profiles) {
    const v = p[key];
    if (!Number.isFinite(v) || !Number.isFinite(p.lat)) continue;
    const c0 = cellOf(p.lat, p.lon);
    if (c0 < 0) continue;
    const row0 = Math.floor(c0 / W);
    const col0 = c0 % W;
    const coslat = Math.max(0.15, Math.cos((p.lat * Math.PI) / 180));
    const rc = Math.min(W / 2, Math.ceil(r / coslat));
    for (let dr = -r; dr <= r; dr++) {
      const row = row0 + dr;
      if (row < 0 || row >= H) continue;
      for (let dc = -rc; dc <= rc; dc++) {
        const col = (((col0 + dc) % W) + W) % W;
        const dy = dr * STEP;
        const dx = dc * STEP * coslat;
        const w = Math.exp(-(dx * dx + dy * dy) / (2 * SIGMA_DEG * SIGMA_DEG));
        if (w < 0.01) continue;
        const i = row * W + col;
        sum[i] += v * w;
        wsum[i] += w;
        if (errKey && p[errKey] > 0) {
          esum[i] += p[errKey] ** 2 * w;
          ew[i] += w;
        }
      }
    }
  }
  const out = new Float32Array(N).fill(NaN);
  for (let i = 0; i < N; i++) if (wsum[i] >= MIN_WEIGHT) out[i] = sum[i] / wsum[i];
  if (!errKey) return out;
  const err = new Float32Array(N).fill(NaN);
  for (let i = 0; i < N; i++) if (wsum[i] >= MIN_WEIGHT && ew[i]) err[i] = Math.sqrt(esum[i] / ew[i]);
  return [out, err];
}

/** The day's four planes of ice and dust: values and errors. */
function columns(profiles) {
  const [ice, iceErr] = splat(profiles, 'ice', 'iceErr');
  const [dust, dustErr] = splat(profiles, 'dust', 'dustErr');
  return { ice, dust, ice_err: iceErr, dust_err: dustErr };
}
const daytime = p => p.ltst >= DAY_LTST[0] && p.ltst <= DAY_LTST[1];

if (flag('errors-only')) {
  for (const date of dayRange(FROM, TO).filter(d => hasDayPlanes('mcs', d))) {
    const dir = path.join(CACHE, 'mcs', date.slice(0, 7).replace('-', ''));
    const names = fs.readdirSync(dir).filter(n => n.startsWith(date.replaceAll('-', '')) && n.endsWith('_DDR.TAB')).sort();
    const { ice, dust, ice_err, dust_err } = columns(names.flatMap(n => parseDDR(fs.readFileSync(path.join(dir, n), 'latin1'))).filter(daytime));
    // The errors belong to the values only if the same files give the same values
    const old = readDayPlanes('mcs', date);
    for (const [k, a] of [['ice', ice], ['dust', dust]]) {
      if (!Buffer.from(a.buffer).equals(Buffer.from(old.fields[k].buffer, old.fields[k].byteOffset, old.fields[k].byteLength))) throw new Error(`${date}: cached files no longer give the ${k} plane`);
    }
    const { date: _, fields, ...info } = old.info;
    writeDayPlanes('mcs', date, info, { ...old.fields, ice_err, dust_err });
  }
  console.log('MCS error planes done');
  process.exit(0);
}

const vols = await volumeIndex();
const days = dayRange(FROM, TO).filter(d => !hasDayPlanes('mcs', d));
console.log(`MCS ${FROM}..${TO}: ${days.length} days to build`);

// 1. list each day's 4-hour files
const perDay = new Map();
await pool(days, 6, async date => {
  const ym = date.slice(0, 7).replace('-', '');
  const vol = vols[ym];
  if (!vol) return console.warn(`  ${date}: no PDS volume yet`);
  const dir = `${BASE}/${vol}/DATA/${date.slice(0, 4)}/${ym}/${date.replaceAll('-', '')}/`;
  try {
    const names = [...new Set((await fetchBuf(dir)).toString().match(/\d{10}_DDR\.TAB/g) || [])];
    perDay.set(date, names.map(name => ({ name, url: dir + name, file: path.join(CACHE, 'mcs', name.slice(0, 6), name) })));
  } catch (e) {
    console.warn(`  ${date}: ${e.message}`);
  }
});

// 2. download every file in parallel (the server gives ~0.7 MB/s per connection; files are ~20 MB)
const all = [...perDay.values()].flat();
let got = 0;
await pool(all, Number(arg('concurrency', 8)), async f => {
  try {
    await cachedFile(f.file, () => fetchBuf(f.url));
  } catch (e) {
    console.warn(`  ${f.name}: ${e.message}`);
  }
  if (++got % 25 === 0) console.log(`  downloaded ${got}/${all.length}`);
});

// 3. grid each day
for (const [date, list] of [...perDay.entries()].sort()) {
  const profiles = [];
  for (const f of list) if (fs.existsSync(f.file)) profiles.push(...parseDDR(fs.readFileSync(f.file, 'latin1')));
  const day = profiles.filter(daytime);
  const ls = profiles.map(p => p.ls).filter(Number.isFinite);
  if (!day.length || list.some(f => !fs.existsSync(f.file))) {
    console.warn(`  ${date}: incomplete (${list.filter(f => fs.existsSync(f.file)).length}/${list.length} files), skipped`);
    continue;
  }
  writeDayPlanes(
    'mcs',
    date,
    { ls: ls.reduce((a, b) => a + b, 0) / ls.length, my: marsYear(date), profiles: day.length, units: { ice: 'tau_ice_IR', dust: 'tau_dust_IR', co2: 'co2_condensation_index' } },
    { ...columns(day), co2: splat(profiles, 'co2') }
  );
}
console.log('MCS done');
