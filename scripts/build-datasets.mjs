#!/usr/bin/env node
/**
 * Turn the cached day planes (fetch-marci-clouds / fetch-exi / fetch-mcs) into the datasets the app ships:
 *
 *   marci-my36  MRO MARCI water-ice optical depth, MY36 (archive)
 *   exi-2025    Hope EXI 320 nm cloud index, Nov-Dec 2025
 *   mcs-2025    MRO MCS infrared water-ice + dust columns and CO2 cloud-forming index, Nov-Dec 2025
 *   iuvs-2025   MAVEN IUVS mid-UV cloud index, the last two months of the mission (Oct 1 - Dec 5, 2025; no data Nov 5-6)
 *   mix-uv-2025 Mix UV: EXI + IUVS (same mid-UV physics), IUVS quantile-mapped onto the EXI scale; the map is
 *               fitted only on cells both observed on the same date, then applied to every IUVS day (IUVS
 *               alone before EXI starts on 2025-11-06)
 *   mix-2025    merged cloud index: EXI where it saw the surface that day, else MCS mapped onto the EXI
 *               scale by quantile matching over the whole period; dust and CO2 index from MCS
 *
 * Polar caps follow option B for every dataset (see lib/grid.mjs compositeCaps): a steady seasonal cap
 * (MY34-36) whose edges follow recent observations where the source has them, plus a 10-day edge-change plane.
 * Each dataset also records `climGain` = mean(value) / mean(climatology tau) over co-located pixels, so
 * the app can draw the climatology (gap modes D and E) in the dataset's own units.
 *
 * Writes src/assets/data/datasets/<id>/ and src/assets/data/datasets/index.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, marsYear } from './lib/util.mjs';
import { writeErrors } from './lib/errors.mjs';
import { N, W, compositeCaps, listDayPlanes, lsBin, readClimatology, readDayPlanes, writeDataset } from './lib/grid.mjs';

const OUT = path.join(ROOT, 'src/assets/data/datasets');
const manifest = [];

const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];

/** mean(value) / mean(clim tau) over pixels both have, |lat| < 60, sampled every 7th cell. */
function climGain(days, field = 'value') {
  let v = 0;
  let c = 0;
  for (const d of days) {
    const clim = readClimatology(lsBin(d.ls))?.fields.tau;
    if (!clim) continue;
    for (let i = 60 * W; i < N - 60 * W; i += 7) {
      if (Number.isFinite(d[field][i]) && Number.isFinite(clim[i])) {
        v += d[field][i];
        c += clim[i];
      }
    }
  }
  const g = v / c;
  return Number.isFinite(g) && g > 0 ? +g.toFixed(4) : null;
}

function load(source) {
  return listDayPlanes(source).map(date => {
    const p = readDayPlanes(source, date);
    // Mars Year from the date and the day's own Ls, so labels agree across datasets whatever each fetch
    // script wrote (the MARCI FITS MARSYEAR flips to MY37 a few days before Ls 360).
    return { date, ...p.info, my: marsYear(date, p.info.ls), fields: p.fields };
  });
}

/** Landing-page figures per dataset (so the app need not fetch every meta.json just for statistics). */
function datasetStats(meta) {
  const f = meta.frames;
  let missingDays = 0;
  for (let i = 1; i < f.length; i++) {
    const d = (Date.parse(f[i].date.slice(0, 10)) - Date.parse(f[i - 1].date.slice(0, 10))) / 86400000;
    if (d > 1) missingDays += d - 1;
  }
  const cells = meta.grid.width * meta.grid.height;
  const valid = f.reduce((a, x) => a + Math.round(x.coverage * cells), 0);
  return {
    days: f.length,
    missingDays,
    meanCoverage: f.reduce((a, x) => a + x.coverage, 0) / f.length,
    validCells: valid,
    missingCells: f.length * cells - valid,
    images: f.reduce((a, x) => a + (x.images ?? 0), 0),
    profiles: f.reduce((a, x) => a + (x.profiles ?? 0), 0)
  };
}

function finish(spec, days, observedCap = () => null) {
  if (!days.length) return console.warn(`${spec.id}: no days, skipped`);
  const caps = compositeCaps(days, observedCap);
  days.forEach((d, i) => (d.cap = caps[i]));
  const meta = writeDataset({ ...spec, climGain: climGain(days) }, days);
  manifest.push({
    id: spec.id,
    title: spec.title,
    from: days[0].date,
    to: days[days.length - 1].date,
    frames: meta.frames.length,
    group: spec.group,
    stats: datasetStats(meta)
  });
}

// ------------------------------------------------------------------ MARCI MY36
{
  const days = load('marci').map(d => ({
    id: d.id,
    date: d.dateTime ?? d.date,
    ls: d.ls,
    my: d.my,
    value: d.fields.tau,
    capObs: { cap: d.fields.cap, seen: d.fields.seen }
  }));
  finish(
    {
      id: 'marci-my36',
      group: 'archive',
      title: 'MRO MARCI · water-ice clouds · MY36',
      sources: ['marci'],
      encoding: { scale: 0.003, unit: 'τ ice (320 nm)', displayMax: 0.6, kind: 'tau' }
    },
    days,
    d => d.capObs
  );
}

// ------------------------------------------------------------------ EXI / MCS / mix (Nov-Dec 2025)
// fetch-exi normalises each pixel by the median brightness for its viewing geometry, so a cloud-free
// surface sits at ~1.0 (period p50 1.02, p75 1.12); clouds and ice reach 1.3-5.
const EXI_REF = 1.0;
const EXI_SPAN = 1.2; // brightness above the reference that maps to index 1
const exiIndex = uv => (Number.isFinite(uv) ? Math.max(0, Math.min(1.27, (uv - EXI_REF) / EXI_SPAN)) : NaN);

const exi = load('exi').map(d => ({
  date: d.date,
  ls: d.ls,
  my: d.my,
  value: d.fields.uv.map(exiIndex),
  extra: { images: d.images }
}));
finish(
  {
    id: 'exi-2025',
    group: 'recent',
    title: 'Hope EXI · UV cloud index · Nov–Dec 2025',
    sources: ['exi'],
    encoding: { scale: 0.005, unit: 'UV cloud index', displayMax: 1, kind: 'index' }
  },
  exi
);

// MAVEN IUVS: same relative-brightness index as EXI (fetch-iuvs normalises by a fitted surface model).
// That fit rejects pixels more than 15% above the model, so clear surface sits above 1 (standalone p50 index
// 0.045 vs EXI 0.010). Divide each day by its median over valid cells with |lat| < 50 (rows 80..279 of the
// 0.5° grid, row 0 = north) to put the clear-surface baseline at 1, as for EXI.
function medianBaseline(uv) {
  const vals = [];
  for (let i = 80 * W; i < 280 * W; i++) if (Number.isFinite(uv[i])) vals.push(uv[i]);
  if (vals.length < 500) return 1;
  const s = Float32Array.from(vals).sort();
  return s[s.length >> 1] > 0 ? s[s.length >> 1] : 1;
}
const iuvs = load('iuvs').map(d => {
  const base = medianBaseline(d.fields.uv);
  return {
    date: d.date,
    ls: d.ls,
    my: d.my,
    value: d.fields.uv.map(v => exiIndex(v / base)),
    extra: { images: d.orbits }
  };
});
finish(
  {
    id: 'iuvs-2025',
    group: 'recent',
    title: 'MAVEN IUVS · UV cloud index · last two months (Oct–Dec 2025)',
    sources: ['iuvs'],
    encoding: { scale: 0.005, unit: 'UV cloud index (IUVS)', displayMax: 1, kind: 'index' }
  },
  iuvs
);

const mcsRaw = load('mcs');
const mcsVals = [];
const dustVals = [];
for (const d of mcsRaw) {
  for (let i = 0; i < N; i += 5) {
    if (Number.isFinite(d.fields.ice[i])) mcsVals.push(d.fields.ice[i]);
    if (Number.isFinite(d.fields.dust[i])) dustVals.push(d.fields.dust[i]);
  }
}
const mcsSorted = Float32Array.from(mcsVals).sort();
const dustSorted = Float32Array.from(dustVals).sort();
const iceMax = +(percentile(mcsSorted, 0.97) || 0.05).toFixed(3);
const dustMax = +(percentile(dustSorted, 0.97) || 0.1).toFixed(3);
const mcs = mcsRaw.map(d => ({
  date: d.date,
  ls: d.ls,
  my: d.my,
  value: d.fields.ice,
  dust: d.fields.dust,
  co2: d.fields.co2,
  extra: { profiles: d.profiles }
}));
finish(
  {
    id: 'mcs-2025',
    group: 'recent',
    title: 'MRO MCS · infrared ice & dust · Nov–Dec 2025',
    sources: ['mcs'],
    encoding: {
      scale: 0.0004,
      unit: 'τ ice (IR, column)',
      displayMax: iceMax,
      kind: 'tau-ir',
      dustScale: 0.002,
      dustUnit: 'τ dust (IR, column)',
      dustDisplayMax: dustMax,
      co2Scale: 0.005,
      co2Unit: 'CO₂ condensation index',
      co2DisplayMax: 1
    }
  },
  mcs
);
// Uncertainties of the columns, in their own files (the value files above do not depend on them)
if (mcsRaw.length && mcsRaw.every(d => d.fields.ice_err)) {
  writeErrors(path.join(OUT, 'mcs-2025'), { h2o: 0, dust: 1 }, mcsRaw.map(d => ({ date: d.date, err: [d.fields.ice_err, d.fields.dust_err] })));
} else console.warn('mcs-2025: no error planes, run `node scripts/fetch-mcs.mjs --errors-only`');

/** Sorted sample of a dataset's values over |lat| < 70 (every 5th cell). */
function sortedValues(days, field = 'value') {
  const vals = [];
  for (const d of days) for (let i = 40 * W; i < N - 40 * W; i += 5) if (Number.isFinite(d[field]?.[i])) vals.push(d[field][i]);
  return Float32Array.from(vals).sort();
}

/** Quantile mapping: a value's percentile in `from` becomes the same percentile of `to`. */
function quantileMap(fromSorted, toSorted, Q = 200) {
  const qa = Array.from({ length: Q + 1 }, (_, k) => percentile(fromSorted, k / Q));
  const qb = Array.from({ length: Q + 1 }, (_, k) => percentile(toSorted, k / Q));
  return v => {
    if (!Number.isFinite(v)) return NaN;
    let k = 0;
    while (k < Q && qa[k + 1] <= v) k++;
    if (k >= Q) return qb[Q];
    const t = (v - qa[k]) / Math.max(1e-9, qa[k + 1] - qa[k]);
    return qb[k] + t * (qb[k + 1] - qb[k]);
  };
}

const share = n => +(n / N).toFixed(3);
const exiSorted = exi.length ? sortedValues(exi) : null;

// Merged EXI + MCS: EXI where it observed, else MCS mapped onto the EXI scale
if (exi.length && mcs.length) {
  const mapIce = quantileMap(mcsSorted, exiSorted);
  const byDate = new Map();
  for (const d of mcs) byDate.set(d.date, { mcs: d });
  for (const d of exi) byDate.set(d.date, { ...(byDate.get(d.date) ?? {}), exi: d });
  const mix = [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, { exi: e, mcs: m }]) => {
    const value = new Float32Array(N).fill(NaN);
    let fromExi = 0;
    let fromMcs = 0;
    for (let i = 0; i < N; i++) {
      if (e && Number.isFinite(e.value[i])) {
        value[i] = e.value[i];
        fromExi++;
      } else if (m && Number.isFinite(m.value[i])) {
        value[i] = mapIce(m.value[i]);
        fromMcs++;
      }
    }
    return {
      date,
      ls: (e ?? m).ls,
      my: (e ?? m).my,
      value,
      dust: m?.dust,
      co2: m?.co2,
      extra: { shares: { EXI: share(fromExi), MCS: share(fromMcs) } }
    };
  });
  finish(
    {
      id: 'mix-2025',
      group: 'recent',
      title: 'Merged · Hope EXI + MRO MCS · Nov–Dec 2025',
      sources: ['exi', 'mcs'],
      encoding: {
        scale: 0.005,
        unit: 'cloud index (merged)',
        displayMax: 1,
        kind: 'index',
        dustScale: 0.002,
        dustUnit: 'τ dust (IR, column, MCS)',
        dustDisplayMax: dustMax,
        co2Scale: 0.005,
        co2Unit: 'CO₂ condensation index (MCS)',
        co2DisplayMax: 1
      }
    },
    mix
  );
}

// Mix UV: Hope EXI + MAVEN IUVS, the same physics (mid-UV brightness of ice). IUVS is quantile-mapped onto
// the EXI scale; where both observed a cell the two are averaged, weighted toward EXI's finer pixels.
// The map is fitted only on cells observed by both instruments on the same date (IUVS covers Oct 2025, when
// EXI has no data, and the two sample different areas), then applied to every IUVS day.
if (exi.length && iuvs.length) {
  const exiByDate = new Map(exi.map(d => [d.date, d]));
  const a = [];
  const b = [];
  for (const v of iuvs) {
    const e = exiByDate.get(v.date);
    if (!e) continue;
    for (let i = 40 * W; i < N - 40 * W; i += 3) {
      if (Number.isFinite(v.value[i]) && Number.isFinite(e.value[i])) {
        a.push(v.value[i]);
        b.push(e.value[i]);
      }
    }
  }
  console.log(`mix-uv: quantile map fitted on ${a.length} co-observed cells`);
  const mapIuvs = a.length >= 2000 ? quantileMap(Float32Array.from(a).sort(), Float32Array.from(b).sort()) : quantileMap(sortedValues(iuvs.filter(d => exiByDate.has(d.date))), exiSorted);
  const byDate = new Map();
  for (const d of exi) byDate.set(d.date, { exi: d });
  for (const d of iuvs) byDate.set(d.date, { ...(byDate.get(d.date) ?? {}), iuvs: d });
  const mixUv = [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, { exi: e, iuvs: v }]) => {
      const value = new Float32Array(N).fill(NaN);
      let fromExi = 0;
      let fromIuvs = 0;
      for (let i = 0; i < N; i++) {
        const a = e ? e.value[i] : NaN;
        const b = v ? mapIuvs(v.value[i]) : NaN;
        const ha = Number.isFinite(a);
        const hb = Number.isFinite(b);
        if (ha && hb) value[i] = 0.65 * a + 0.35 * b;
        else if (ha) value[i] = a;
        else if (hb) value[i] = b;
        if (ha) fromExi++;
        if (hb) fromIuvs++;
      }
      return {
        date,
        ls: (e ?? v).ls,
        my: (e ?? v).my,
        value,
        extra: { shares: { EXI: share(fromExi), IUVS: share(fromIuvs) } }
      };
    });
  finish(
    {
      id: 'mix-uv-2025',
      group: 'recent',
      title: 'Mix UV · Hope EXI + MAVEN IUVS · Oct–Dec 2025',
      sources: ['exi', 'iuvs'],
      encoding: { scale: 0.005, unit: 'UV cloud index (EXI + IUVS)', displayMax: 1, kind: 'index' }
    },
    mixUv
  );
}

const order = ['mix-2025', 'mix-uv-2025', 'exi-2025', 'mcs-2025', 'iuvs-2025', 'marci-my36'];
manifest.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
// The app opens the MARCI archive by default (aphelion season); the recent merged data stays first in the list
const defaultId = manifest.some(m => m.id === 'marci-my36') ? 'marci-my36' : manifest[0]?.id;
// Datasets this script does not build (e.g. tes-my25, from fetch-tes.mjs) keep their entries, after its own
const indexFile = path.join(OUT, 'index.json');
const before = fs.existsSync(indexFile) ? JSON.parse(fs.readFileSync(indexFile, 'utf8')).datasets : [];
const others = before.filter(d => !order.includes(d.id) && fs.existsSync(path.join(OUT, d.id, 'meta.json')));
const datasets = [...manifest, ...others];
fs.writeFileSync(indexFile, JSON.stringify({ generated: new Date().toISOString(), default: defaultId, datasets }, null, 1));
console.log(`index: ${datasets.map(m => m.id).join(', ')}`);
