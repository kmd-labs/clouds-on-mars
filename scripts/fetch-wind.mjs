#!/usr/bin/env node
/**
 * NOT USED BY THE APP: the wind layer takes its data from fetch-openmars-wind.mjs.
 *
 * Modelled winds, first version: NASA Ames Mars Climate Modeling Center (MCMC) FV3-based Mars GCM,
 * reference simulation "Beta Output Release 1" (2023), one full Mars year (the 6th simulated year).
 *
 *   Citation: NASA Ames Mars Climate Modeling Center (2023). NASA Ames Mars Climate Modeling Center Beta Output
 *             Release 1. NASA Advanced Supercomputing (NAS) Division. https://doi.org/10.25966/rjgg-r639
 *   Model:    FV3-based Mars GCM (NOAA/GFDL cubed-sphere dynamical core + Ames Mars physics, c48, ~1.9 deg),
 *             Haberle et al. (2019), Icarus 333, 130-164, https://doi.org/10.1016/j.icarus.2019.03.026.
 *             Dust: prescribed "background" climatology (minimum of MY29-34), no dust storms; so this is a
 *             TYPICAL / climatological wind, not the wind of any observed day.
 *   Files:    https://data.nas.nasa.gov/legacygcm/fv3betaout1/fv3betaout1/ (US-government data, free to reuse)
 *             03340.atmos_average.nc  4.2 GB  netCDF-4, 5-day means on the 56 native hybrid layers, 2 x 2 deg
 *             03340.fixed.nc          0.3 MB  netCDF-3, hybrid coefficients ak/bk at the 57 layer interfaces
 *   The server ignores HTTP Range requests, so the files can only be fetched whole (about 1-2 MB/s).
 *
 * What is extracted (ucomp = eastward wind, vcomp = northward wind, m/s):
 *   sfc  the LOWEST MODEL LAYER of atmos_average.nc (mid-layer, a few tens of metres above the ground; the exact
 *        mean thickness is computed from ps, temp and pfull below and written to index.json),
 *   cld  25 km ABOVE THE LOCAL GROUND, from the same file: for every record and column the layer heights are
 *        integrated upward from the ground with the hypsometric equation, dz = (R T / g) ln(p_lower / p_upper), with
 *        interface pressures p = ak + bk * ps (fixed.nc), and u, v are interpolated linearly in height between the two
 *        layer mid-points around 25 km. Same reference as the Cloud heights (MCS) view, whose heights are above the
 *        local surface; the water-ice clouds there peak at about 20-30 km.
 * Averaging: both files are 5-day means of the full model output, so each record is already a SOL MEAN (all local
 * times of the day, no diurnal cycle; thermal tides average out). Records are grouped by their areocentric
 * longitude Ls (variable `areo`) into 72 bins of 5 deg and averaged. No local-time (15 h) product is made: the
 * diurnal files are 30-45 GB each.
 * Regridding: the 2 x 2 deg grid is resampled (bilinear, longitude periodic) to 3 x 3 deg NODES: lon -180..177 (120),
 * lat -90..90 (61). The two pole rows are copied from the rows next to them (a lon/lat wind is undefined at a pole).
 *
 * Output src/assets/data/wind/ (a few MB at most):
 *   index.json   { source, citation, model, levels, grid, bins, order, ... }
 *   wind.bin.gz  int8, gzip. Order [bin 0..71][level sfc, cld][component u (east), v (north)][lat 0..60 (S to N)][lon 0..119].
 *                value = round(m/s / scale): sfc scale 0.25 m/s (clipped at +-31.75), cld scale 1 m/s (clipped at +-127).
 * Usage: node scripts/fetch-wind.mjs [--no-download]    (needs the devDependency h5wasm)
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import h5wasm from 'h5wasm/node';
import { NetCDFReader } from 'netcdfjs';
import { CACHE, flag } from './lib/util.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(CACHE, 'wind');
const OUT = path.join(ROOT, 'src', 'assets', 'data', 'wind');
const BASE = 'https://data.nas.nasa.gov/legacygcm/fv3betaout1/fv3betaout1/';
const F_NATIVE = '03340.atmos_average.nc';
const F_FIXED = '03340.fixed.nc';

const NB = 72;
const LS_STEP = 360 / NB;
const STEP = 3;
const NLON = 360 / STEP;
const NLAT = 180 / STEP + 1;
const CLOUD_ALT_M = 25000;
const SCALE = { sfc: 0.25, cld: 1 };
const R_GAS = 191.8; // J/kg/K, CO2 atmosphere
const G = 3.72;

async function remoteSize(name) {
  const r = await fetch(BASE + name, { headers: { Range: 'bytes=0-0' } });
  const m = /\/(\d+)$/.exec(r.headers.get('content-range') ?? '');
  await r.body?.cancel();
  if (m) return Number(m[1]);
  const len = Number(r.headers.get('content-length'));
  if (len > 1) return len;
  throw new Error(`cannot find the size of ${name}`);
}

async function download(name) {
  const file = path.join(DIR, name);
  if (flag('no-download')) {
    if (!fs.existsSync(file)) throw new Error(`${file} is missing`);
    return file;
  }
  const size = await remoteSize(name);
  if (fs.existsSync(file) && fs.statSync(file).size === size) return file;
  console.log(`downloading ${name} (${(size / 1e6).toFixed(0)} MB; the server gives ~1-2 MB/s)`);
  const tmp = `${file}.part`;
  const r = await fetch(BASE + name);
  if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
  await pipeline(Readable.fromWeb(r.body), fs.createWriteStream(tmp));
  if (fs.statSync(tmp).size !== size) throw new Error(`${name}: incomplete download`);
  fs.renameSync(tmp, file);
  return file;
}

await h5wasm.ready;
fs.mkdirSync(DIR, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });
const files = { native: await download(F_NATIVE), fixed: await download(F_FIXED) };

const open = f => new h5wasm.File(f, 'r');
const vec = (f, name) => Float64Array.from(f.get(name).value);
const isFill = x => !Number.isFinite(x) || Math.abs(x) > 1e20;
const mod = (a, n) => ((a % n) + n) % n;

/** Ls bin of every time record (variable `areo`, degrees). */
function binsOf(f) {
  const areo = Array.from(f.get('areo').value, Number);
  const ls = areo.map(a => mod(a, 360));
  return { ls, bin: ls.map(a => Math.floor(a / LS_STEP) % NB) };
}

function inspect(f, label) {
  console.log(`${label}: ${f.keys().join(', ')}`);
  for (const k of ['ucomp', 'vcomp', 'areo', 'time']) {
    const d = f.get(k);
    if (d) console.log(`  ${k} shape [${d.shape}] dtype ${d.dtype}`);
  }
}

/**
 * Accumulate one level into per-bin sums on the native grid.
 * `slab(t)` returns { u, v } as Float64Array(nlat*nlon) for time record t.
 */
function accumulate(nT, bin, nCells, slab) {
  const sum = { u: Array.from({ length: NB }, () => new Float64Array(nCells)), v: Array.from({ length: NB }, () => new Float64Array(nCells)) };
  const cnt = Array.from({ length: NB }, () => new Float64Array(nCells));
  const nrec = new Array(NB).fill(0);
  for (let t = 0; t < nT; t++) {
    const { u, v } = slab(t);
    const b = bin[t];
    nrec[b]++;
    for (let k = 0; k < nCells; k++) {
      if (isFill(u[k]) || isFill(v[k])) continue;
      sum.u[b][k] += u[k];
      sum.v[b][k] += v[k];
      cnt[b][k]++;
    }
    if (t % 20 === 0) process.stdout.write(`\r  record ${t + 1}/${nT}`);
  }
  process.stdout.write('\n');
  return { sum, cnt, nrec };
}

/** Per-bin mean on the native grid, then bilinear to the 3-degree nodes. Returns Float32Array[NB][2][NLAT*NLON]. */
function toNodes(acc, lat, lon) {
  const nlat = lat.length;
  const nlon = lon.length;
  const dLon = lon[1] - lon[0];
  const out = [];
  for (let b = 0; b < NB; b++) {
    const comps = [];
    for (const c of ['u', 'v']) {
      const mean = new Float64Array(nlat * nlon);
      for (let k = 0; k < mean.length; k++) mean[k] = acc.cnt[b][k] ? acc.sum[c][b][k] / acc.cnt[b][k] : 0;
      const grid = new Float32Array(NLAT * NLON);
      for (let j = 0; j < NLAT; j++) {
        const la = Math.max(-87, Math.min(87, -90 + j * STEP)); // pole rows copy the rows next to them
        // native lat is ascending or descending: find the bracketing pair
        let j1 = 0;
        while (j1 < nlat - 2 && (lat[j1 + 1] - la) * (lat[nlat - 1] - lat[0]) < 0) j1++;
        const tj = Math.max(0, Math.min(1, (la - lat[j1]) / (lat[j1 + 1] - lat[j1])));
        for (let i = 0; i < NLON; i++) {
          const lo = mod(-180 + i * STEP - lon[0], 360) / dLon;
          const i0 = Math.floor(lo) % nlon;
          const i1 = (i0 + 1) % nlon;
          const ti = lo - Math.floor(lo);
          const at = (jj, ii) => mean[jj * nlon + ii];
          grid[j * NLON + i] =
            at(j1, i0) * (1 - ti) * (1 - tj) + at(j1, i1) * ti * (1 - tj) + at(j1 + 1, i0) * (1 - ti) * tj + at(j1 + 1, i1) * ti * tj;
        }
      }
      comps.push(grid);
    }
    out.push(comps);
  }
  return out;
}

// ---- surface layer (atmos_average.nc)
const fn = open(files.native);
inspect(fn, 'atmos_average');
const latN = vec(fn, fn.get('lat') ? 'lat' : 'grid_yt');
const lonN = vec(fn, fn.get('lon') ? 'lon' : 'grid_xt');
const pfull = vec(fn, 'pfull');
const { ls: lsN, bin: binN } = binsOf(fn);
const nT = lsN.length;
const uN = fn.get('ucomp');
const vN = fn.get('vcomp');
const nLev = uN.shape[1];
if (uN.shape[0] !== nT || uN.shape[2] !== latN.length || uN.shape[3] !== lonN.length) throw new Error(`unexpected ucomp shape ${uN.shape}`);
// the lowest layer is the one with the highest pressure
const kLow = pfull[0] > pfull[nLev - 1] ? 0 : nLev - 1;
console.log(`native: ${nT} records, Ls ${lsN[0].toFixed(1)}..${lsN[nT - 1].toFixed(1)}, lowest layer index ${kLow} (pfull ${pfull[kLow].toFixed(1)} Pa), lat ${latN[0]}..${latN[latN.length - 1]}, lon ${lonN[0]}..${lonN[lonN.length - 1]}`);

// mean thickness (height of the lowest layer's mid-point above the ground) from ps, temp, pfull
let dzSum = 0;
let dzN = 0;
{
  const ps = fn.get('ps');
  const temp = fn.get('temp');
  for (let t = 0; t < nT; t += Math.max(1, Math.floor(nT / 12))) {
    const p = ps.slice([[t, t + 1], [], []]);
    const T = temp.slice([[t, t + 1], [kLow, kLow + 1], [], []]);
    for (let k = 0; k < p.length; k++) {
      if (isFill(p[k]) || isFill(T[k])) continue;
      dzSum += ((R_GAS * T[k]) / G) * Math.log(p[k] / pfull[kLow]);
      dzN++;
    }
  }
}
const sfcHeightM = dzSum / dzN;
console.log(`lowest layer mid-point: ~${sfcHeightM.toFixed(0)} m above the ground (mean)`);

console.log('surface level ...');
const accSfc = accumulate(nT, binN, latN.length * lonN.length, t => ({
  u: uN.slice([[t, t + 1], [kLow, kLow + 1], [], []]),
  v: vN.slice([[t, t + 1], [kLow, kLow + 1], [], []])
}));

// ---- cloud level: 25 km above the local ground, from the native layers
const fx = new NetCDFReader(fs.readFileSync(files.fixed));
const ak = Float64Array.from(fx.getDataVariable('ak'));
const bk = Float64Array.from(fx.getDataVariable('bk'));
if (ak.length !== nLev + 1) throw new Error(`ak has ${ak.length} interfaces for ${nLev} layers`);
// interface i (0..nLev) and layer k sit between interfaces k and k+1; find which end is the ground (bk = 1)
const groundAtEnd = bk[nLev] > bk[0];
console.log(`hybrid coordinate: ${nLev} layers, ground interface ${groundAtEnd ? nLev : 0} (bk ${bk[groundAtEnd ? nLev : 0]})`);
const psN = fn.get('ps');
const tN = fn.get('temp');
const nCellsN = latN.length * lonN.length;
let cldMissing = 0;
console.log('cloud level (25 km above the ground) ...');
const accCld = accumulate(nT, binN, nCellsN, t => {
  const ps = psN.slice([[t, t + 1], [], []]);
  const T = tN.slice([[t, t + 1], [], [], []]);
  const U = uN.slice([[t, t + 1], [], [], []]);
  const V = vN.slice([[t, t + 1], [], [], []]);
  const u = new Float64Array(nCellsN).fill(NaN);
  const v = new Float64Array(nCellsN).fill(NaN);
  for (let c = 0; c < nCellsN; c++) {
    const p0 = ps[c];
    if (isFill(p0)) continue;
    let zLow = 0; // height of the current layer's lower interface above the ground
    let prevZ = NaN;
    let prevK = -1;
    for (let n = 0; n < nLev; n++) {
      // layers from the ground up
      const k = groundAtEnd ? nLev - 1 - n : n;
      const iLow = groundAtEnd ? k + 1 : k;
      const iUp = groundAtEnd ? k : k + 1;
      const pLow = ak[iLow] + bk[iLow] * p0;
      const pUp = ak[iUp] + bk[iUp] * p0;
      const Tk = T[k * nCellsN + c];
      if (!(pUp > 0) || !(pLow > pUp) || isFill(Tk)) break;
      const H = (R_GAS * Tk) / G;
      const pMid = 0.5 * (pLow + pUp);
      const zMid = zLow + H * Math.log(pLow / pMid);
      if (zMid >= CLOUD_ALT_M) {
        if (prevK < 0) break;
        const w = (CLOUD_ALT_M - prevZ) / (zMid - prevZ);
        const ua = U[prevK * nCellsN + c], ub = U[k * nCellsN + c];
        const va = V[prevK * nCellsN + c], vb = V[k * nCellsN + c];
        if (!isFill(ua) && !isFill(ub) && !isFill(va) && !isFill(vb)) {
          u[c] = ua + (ub - ua) * w;
          v[c] = va + (vb - va) * w;
        }
        break;
      }
      prevZ = zMid;
      prevK = k;
      zLow += H * Math.log(pLow / pUp);
    }
    if (Number.isNaN(u[c])) cldMissing++;
  }
  return { u, v };
});
fn.close();
if (cldMissing) console.log(`  columns without a 25 km value (all records): ${cldMissing}`);

const missing = [...Array(NB).keys()].filter(b => !accSfc.nrec[b] || !accCld.nrec[b]);
if (missing.length) throw new Error(`Ls bins without records: ${missing}`);

const nodes = { sfc: toNodes(accSfc, latN, lonN), cld: toNodes(accCld, latN, lonN) };

// ---- quantise, write
const N = NLAT * NLON;
const bin = new Int8Array(NB * 2 * 2 * N);
let o = 0;
const speeds = { sfc: [], cld: [] };
let clipped = 0;
for (let b = 0; b < NB; b++) {
  for (const lev of ['sfc', 'cld']) {
    const [u, v] = nodes[lev][b];
    for (const g of [u, v]) {
      for (let k = 0; k < N; k++) {
        const q = Math.round(g[k] / SCALE[lev]);
        if (Math.abs(q) > 127) clipped++;
        bin[o++] = Math.max(-127, Math.min(127, q));
      }
    }
    for (let k = 0; k < N; k++) speeds[lev].push(Math.hypot(u[k], v[k]));
  }
}
const pct = (a, p) => [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) * p)];
const roundUp = (x, step) => Math.ceil(x / step) * step;
const vmax = { sfc: Math.max(10, roundUp(pct(speeds.sfc, 0.98), 5)), cld: Math.max(40, roundUp(pct(speeds.cld, 0.98), 10)) };
console.log(`98th percentile speed: sfc ${pct(speeds.sfc, 0.98).toFixed(1)} m/s, cld ${pct(speeds.cld, 0.98).toFixed(1)} m/s; legend tops ${vmax.sfc} / ${vmax.cld}; clipped values: ${clipped}`);

fs.writeFileSync(path.join(OUT, 'wind.bin.gz'), zlib.gzipSync(Buffer.from(bin.buffer), { level: 9 }));
const index = {
  source: 'NASA Ames Mars Climate Modeling Center, FV3-based Mars GCM reference simulation, Beta Output Release 1 (2023)',
  citation: 'NASA Ames Mars Climate Modeling Center (2023). NASA Ames Mars Climate Modeling Center Beta Output Release 1. NASA Advanced Supercomputing Division. https://doi.org/10.25966/rjgg-r639',
  files: [F_NATIVE, F_FIXED],
  model: 'FV3 Mars GCM (c48, ~1.9 deg cubed sphere, regridded by NASA to 2 x 2 deg, 56 layers), background dust climatology; model year 6 of 6',
  variables: 'ucomp (eastward wind), vcomp (northward wind), m/s',
  averaging: '5-day means of the model output (= sol mean over all local times), grouped by areocentric longitude into 72 bins of 5 deg',
  levels: {
    sfc: { scale: SCALE.sfc, vmax: vmax.sfc, what: `lowest model layer, mean mid-point ~${Math.round(sfcHeightM)} m above the ground` },
    cld: { scale: SCALE.cld, vmax: vmax.cld, what: '25 km above the local ground (layer heights integrated hydrostatically from ps, temp, ak/bk; linear in height between the two layer mid-points around it)' }
  },
  grid: { nLon: NLON, nLat: NLAT, lon0: -180, lat0: -90, step: STEP },
  bins: { n: NB, ls0: LS_STEP / 2, lsStep: LS_STEP },
  order: 'bin, level (sfc, cld), component (u east, v north), lat (south to north), lon (-180 to 177), int8, value = round(m/s / scale)'
};
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index, null, 1) + '\n');
console.log(`wrote ${OUT} (wind.bin.gz ${(fs.statSync(path.join(OUT, 'wind.bin.gz')).size / 1e6).toFixed(2)} MB)`);

// ---- sanity: zonal-mean u (m/s) at a few latitudes and seasons
console.log('\nzonal-mean eastward wind u (m/s)   lat:   -60   -30     0    30    60');
for (const ls of [0, 90, 180, 270]) {
  const b = Math.floor(ls / LS_STEP) % NB;
  for (const lev of ['sfc', 'cld']) {
    const u = nodes[lev][b][0];
    const row = [-60, -30, 0, 30, 60].map(la => {
      const j = (la + 90) / STEP;
      let s = 0;
      for (let i = 0; i < NLON; i++) s += u[j * NLON + i];
      return (s / NLON).toFixed(1).padStart(5);
    });
    console.log(`  Ls ${String(ls).padStart(3)} ${lev}:                     ${row.join(' ')}`);
  }
}
