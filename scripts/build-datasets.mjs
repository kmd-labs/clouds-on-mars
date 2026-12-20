#!/usr/bin/env node
/**
 * Turn the cached day planes (fetch-marci-clouds / fetch-exi / fetch-mcs) into the datasets the app ships:
 *
 *   marci-my36  MRO MARCI water-ice optical depth, MY36 (archive)
 *   exi-2025    Hope EXI 320 nm cloud index, Nov-Dec 2025
 *   mcs-2025    MRO MCS infrared water-ice + dust columns and CO2 cloud-forming index, Nov-Dec 2025
 *   iuvs-2025   MAVEN IUVS mid-UV cloud index, the last month of the mission (Nov 6 - Dec 5, 2025)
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
import { ROOT } from './lib/util.mjs';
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
    return { date, ...p.info, fields: p.fields };
  });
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
    group: spec.group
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

// MAVEN IUVS: same relative-brightness index as EXI (fetch-iuvs normalises by a fitted surface model)
const iuvs = load('iuvs').map(d => ({
  date: d.date,
  ls: d.ls,
  my: d.my,
  value: d.fields.uv.map(exiIndex),
  extra: { images: d.orbits }
}));
finish(
  {
    id: 'iuvs-2025',
    group: 'recent',
    title: 'MAVEN IUVS · UV cloud index · last month (Nov–Dec 2025)',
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

// Quantile mapping MCS ice -> EXI index (distributions over the whole period, |lat| < 70)
if (exi.length && mcs.length) {
  const exiVals = [];
  for (const d of exi) for (let i = 40 * W; i < N - 40 * W; i += 5) if (Number.isFinite(d.value[i])) exiVals.push(d.value[i]);
  const exiSorted = Float32Array.from(exiVals).sort();
  const Q = 200;
  const qMcs = Array.from({ length: Q + 1 }, (_, k) => percentile(mcsSorted, k / Q));
  const qExi = Array.from({ length: Q + 1 }, (_, k) => percentile(exiSorted, k / Q));
  const mapIce = v => {
    if (!Number.isFinite(v)) return NaN;
    let k = 0;
    while (k < Q && qMcs[k + 1] <= v) k++;
    if (k >= Q) return qExi[Q];
    const t = (v - qMcs[k]) / Math.max(1e-9, qMcs[k + 1] - qMcs[k]);
    return qExi[k] + t * (qExi[k + 1] - qExi[k]);
  };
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
      extra: { exiShare: +(fromExi / N).toFixed(3), mcsShare: +(fromMcs / N).toFixed(3) }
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

const order = ['mix-2025', 'exi-2025', 'mcs-2025', 'iuvs-2025', 'marci-my36'];
manifest.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify({ generated: new Date().toISOString(), default: manifest[0]?.id, datasets: manifest }, null, 1));
console.log(`index: ${manifest.map(m => m.id).join(', ')}`);
