#!/usr/bin/env node
/**
 * MRO Mars Climate Sounder (MCS) -> daily zonal-mean latitude x height sections ("Cloud heights" view).
 *
 * Reads only the cached PDS files written by fetch-mcs.mjs (scripts/.cache/mcs/YYYYMM/YYYYMMDDHH_DDR.TAB,
 * MCS DDR v6, six 4-hour files a day); run `npm run fetch:mcs` first for any missing day. A day is used only
 * when all six files are cached.
 *
 * Input, per the PDS labels (MCS_DDR1.FMT / MCS_DDR2.FMT): each profile is one DDR1 summary row (77 columns:
 * L_s, LTST, Profile_lat, ...) followed by DDR2 level rows (15 columns: Pres [Pa], T [K], T_err, Dust, Dust_err,
 * H2Ovap, H2Ovap_err, H2Oice, H2Oice_err, CO2ice, CO2ice_err, Alt [km], Lat, Lon). Per the labels:
 *   Dust   = dust opacity per km at 463 cm^-1 (21.6 um)
 *   H2Oice = water-ice opacity per km at 843 cm^-1 (11.9 um)
 *   Alt    = altitude of the pressure surface above the surface point of that profile (DDR1 Surf_rad), in km.
 *            So heights are ABOVE THE LOCAL SURFACE, not above the areoid; over high terrain (e.g. Olympus Mons,
 *            Tharsis) a given Alt is higher above the datum than over the lowlands. Zonal means blend all
 *            longitudes, so treat the km scale as "height above the ground".
 *   -9999 = missing. Only DDR2 rows with a valid first column ("0") are used.
 * CO2 frost-point margin: T - Tfrost(p), Tfrost = 3182.48 / (23.3494 - ln(p / 100 Pa)) (James et al. 1992,
 * same as fetch-mcs.mjs); <= 0 K means CO2 can condense. It is computed per level, then reduced per bin.
 *
 * Binning: latitude 3 deg bins (60, -90..90, by Profile_lat) x height 2 km bins (45, 0..90 km). A bin needs >= MIN_N
 * valid values, else it is missing. Ice and dust: the MEAN of the valid values (extinction adds up, so the mean is
 * the zonal-mean opacity; negative retrieved values are noise and are kept so the mean stays unbiased, and are
 * shown as 'below detection'). Temperature and CO2 margin: the MEDIAN (robust to outliers; it hides small cold
 * pockets, so the overlay is conservative).
 * Day = LTST 09-19 h (the sun-synchronous ~3 pm orbit; in 2025 it is really ~17 h on the equator), night = every
 * other local time: the ~0-3 am half of the orbit, plus - poleward of about 60 deg - evening profiles at 19-24 h,
 * where the limb track crosses the terminator. LTST is stored in the files as a fraction of a sol.
 *
 * Output src/assets/data/profiles/mcs-2025/:
 *   index.json  { source, bins, encoding, layout, days: [{ date, ls, my, n: [day, night], offset }] }
 *   profiles.bin.gz  concatenated blocks, per day then per mode (0 = day, 1 = night):
 *        uint8 count[60]            profiles per latitude bin (capped at 255)
 *        uint8 ice[60][45], dust[60][45], temp[60][45], margin[60][45]   (latitude-major, height fastest)
 *      0 = missing; ice/dust q in 1..254: log10(v per km) = (q-1)/253*4 - 5 (q = 1 means <= 1e-5 / none);
 *      temp: T = q + 59 K; margin: T - Tfrost = q - 41 K.
 *
 * Uncertainties, read by the app only when a bin is looked at: errors-NN.bin.gz, EIGHT days a piece, per day and mode
 * six uint8 [60][45] grids: errors of ice, dust, temperature, then the number of profiles in each of the three.
 * The error of a bin is the root mean square of the DDR2 *_err of exactly the values reduced there: the typical error
 * of one retrieval, not divided by sqrt(n), because neighbouring retrievals share systematic errors. Byte 0 = none,
 * else 10^(-7 + (q - 1) / 28) in the value's unit (opacity per km, K); counts are capped at 255.
 * `--errors-only` writes only those and checks that the values still come out as shipped.
 * Usage: node scripts/fetch-mcs-profiles.mjs [--from 2025-11-01] [--to 2025-12-31] [--errors-only]
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { CACHE, arg, dayRange, flag, marsYear } from './lib/util.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'src', 'assets', 'data', 'profiles', 'mcs-2025');
const FROM = arg('from', '2025-11-01');
const TO = arg('to', '2025-12-31');
const NLAT = 60;
const NALT = 45;
const LAT_STEP = 3;
const ALT_STEP = 2;
const MIN_N = 3;
const DAY_LTST = [0.375, 0.79]; // 09:00 - 19:00
const FIELDS = ['ice', 'dust', 'temp', 'margin'];

const frostPoint = pa => 3182.48 / (23.3494 - Math.log(pa / 100));
const median = a => {
  a.sort((x, y) => x - y);
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};
const qLog = v => (!(v > 1e-5) ? 1 : Math.max(1, Math.min(254, 1 + Math.round((253 * (Math.log10(v) + 5)) / 4))));
const qTemp = t => Math.max(1, Math.min(255, Math.round(t) - 59));
const qMargin = m => Math.max(1, Math.min(255, Math.round(m) + 41));
const qErr = e => (e > 0 ? Math.max(1, Math.min(255, Math.round((Math.log10(e) + 7) * 28) + 1)) : 0);
const ERR_DAYS = 8;

/** Per field (ice, dust, temp) and bin: the sum of squared errors, how many, and how many profiles. */
const newErrors = () => [0, 1, 2].map(() => ({ sq: new Float64Array(NLAT * NALT), n: new Uint32Array(NLAT * NALT), profiles: new Uint32Array(NLAT * NALT), last: new Int32Array(NLAT * NALT) }));
let profileId = 0;

/** One day -> per mode a set of bins [field][lat*NALT+alt] -> number[] */
function newBins() {
  return FIELDS.map(() => Array.from({ length: NLAT * NALT }, () => []));
}

function addFile(text, modes, counts, lsAcc, errors) {
  let mode = -1;
  let latBin = -1;
  for (const line of text.split('\n')) {
    if (line.charCodeAt(0) !== 48 /* '0' */ || line[1] !== ',') continue;
    const f = line.split(',');
    if (f.length === 77) {
      profileId++;
      const ltst = Number(f[11]);
      const lat = Number(f[12]);
      const ls = Number(f[4]);
      mode = !Number.isFinite(ltst) ? -1 : ltst >= DAY_LTST[0] && ltst <= DAY_LTST[1] ? 0 : 1;
      latBin = lat >= -90 && lat <= 90 ? Math.min(NLAT - 1, Math.floor((lat + 90) / LAT_STEP)) : -1;
      if (mode < 0 || latBin < 0) {
        mode = -1;
        continue;
      }
      counts[mode][latBin]++;
      if (Number.isFinite(ls)) lsAcc.push(ls);
    } else if (f.length === 15 && mode >= 0) {
      const alt = Number(f[12]);
      if (!(alt >= 0 && alt < NALT * ALT_STEP)) continue;
      const cell = latBin * NALT + Math.floor(alt / ALT_STEP);
      const num = i => {
        const v = Number(f[i]);
        return v <= -9998 ? NaN : v;
      };
      const b = modes[mode];
      const ice = num(8); // H2Oice (column 9 is its uncertainty, H2Oice_err)
      const dust = num(4); // Dust (column 5 is Dust_err)
      const t = num(2);
      const p = num(1);
      // The error of each value that goes into a bin, and its profile
      [ice, dust, t > 0 ? t : NaN].forEach((v, fi) => {
        if (!Number.isFinite(v)) return;
        const e = errors[mode][fi];
        const err = num([9, 5, 3][fi]);
        if (err > 0) {
          e.sq[cell] += err * err;
          e.n[cell]++;
        }
        if (e.last[cell] !== profileId) {
          e.last[cell] = profileId;
          e.profiles[cell]++;
        }
      });
      if (Number.isFinite(ice)) b[0][cell].push(ice);
      if (Number.isFinite(dust)) b[1][cell].push(dust);
      if (t > 0) {
        b[2][cell].push(t);
        if (p > 0) b[3][cell].push(t - frostPoint(p));
      }
    }
  }
}

const quant = [qLog, qLog, qTemp, qMargin];
const blocks = [];
const errBlocks = [];
const days = [];
const peaks = [];
let offset = 0;
for (const date of dayRange(FROM, TO)) {
  const ym = date.slice(0, 7).replace('-', '');
  const names = Array.from({ length: 6 }, (_, k) => `${ym}${date.slice(8, 10)}${String(k * 4).padStart(2, '0')}_DDR.TAB`);
  const files = names.map(n => path.join(CACHE, 'mcs', ym, `${date.slice(0, 4)}${date.slice(5, 7)}${date.slice(8, 10)}${n.slice(8, 10)}_DDR.TAB`));
  if (!files.every(f => fs.existsSync(f))) {
    console.warn(`  ${date}: ${files.filter(f => fs.existsSync(f)).length}/6 files cached, skipped (run npm run fetch:mcs)`);
    continue;
  }
  const modes = [newBins(), newBins()];
  const counts = [new Array(NLAT).fill(0), new Array(NLAT).fill(0)];
  const lsAcc = [];
  const errors = [newErrors(), newErrors()];
  for (const f of files) addFile(fs.readFileSync(f, 'latin1'), modes, counts, lsAcc, errors);
  const ls = lsAcc.reduce((a, b) => a + b, 0) / lsAcc.length;
  const dayBytes = [];
  for (let m = 0; m < 2; m++) {
    const buf = Buffer.alloc(NLAT + FIELDS.length * NLAT * NALT);
    counts[m].forEach((c, i) => (buf[i] = Math.min(255, c)));
    let best = { v: 0, lat: 0, alt: 0 };
    FIELDS.forEach((_, fi) => {
      const base = NLAT + fi * NLAT * NALT;
      for (let c = 0; c < NLAT * NALT; c++) {
        const vals = modes[m][fi][c];
        if (vals.length < MIN_N) continue;
        const v = fi < 2 ? vals.reduce((x, y) => x + y, 0) / vals.length : median(vals);
        buf[base + c] = quant[fi](v);
        if (fi === 0 && m === 0 && v > best.v) best = { v, lat: -90 + LAT_STEP * (Math.floor(c / NALT) + 0.5), alt: ALT_STEP * (c % NALT + 0.5) };
      }
    });
    if (m === 0) peaks.push(`${date} Ls ${ls.toFixed(1)}: day ice peak ${best.v.toExponential(2)}/km at ${best.lat} deg, ${best.alt} km`);
    dayBytes.push(buf);
    const err = Buffer.alloc(6 * NLAT * NALT);
    for (let fi = 0; fi < 3; fi++) {
      const e = errors[m][fi];
      for (let c = 0; c < NLAT * NALT; c++) {
        if (modes[m][fi][c].length < MIN_N) continue;
        err[fi * NLAT * NALT + c] = e.n[c] ? qErr(Math.sqrt(e.sq[c] / e.n[c])) : 0;
        err[(3 + fi) * NLAT * NALT + c] = Math.min(255, e.profiles[c]);
      }
    }
    errBlocks.push(err);
  }
  blocks.push(...dayBytes);
  days.push({ date, ls: Math.round(ls * 100) / 100, my: marsYear(date, ls), n: [counts[0].reduce((a, b) => a + b, 0), counts[1].reduce((a, b) => a + b, 0)], offset });
  offset += dayBytes[0].length * 2;
}

fs.mkdirSync(OUT, { recursive: true });
const raw = Buffer.concat(blocks);
function writeErrorPieces() {
  let total = 0;
  for (let c = 0; c * ERR_DAYS * 2 < errBlocks.length; c++) {
    const gz = zlib.gzipSync(Buffer.concat(errBlocks.slice(c * ERR_DAYS * 2, (c + 1) * ERR_DAYS * 2)), { level: 9 });
    fs.writeFileSync(path.join(OUT, `errors-${String(c).padStart(2, '0')}.bin.gz`), gz);
    total += gz.length;
  }
  console.log(`errors: gz ${(total / 1e6).toFixed(2)} MB`);
}
if (flag('errors-only')) {
  if (!zlib.gunzipSync(fs.readFileSync(path.join(OUT, 'profiles.bin.gz'))).equals(raw)) throw new Error('the cached files no longer give the shipped profiles');
  writeErrorPieces();
  process.exit(0);
}
writeErrorPieces();
const gz = zlib.gzipSync(raw, { level: 9 });
fs.writeFileSync(path.join(OUT, 'profiles.bin.gz'), gz);
const index = {
  source: 'MRO MCS DDR v6 (PDS Atmospheres), zonal means (ice, dust) and medians (temperature, margin)',
  generated: new Date().toISOString(),
  bins: { lat: { n: NLAT, step: LAT_STEP, from: -90 }, alt: { n: NALT, step: ALT_STEP, from: 0, ref: 'above the local surface point (DDR2 Alt)' } },
  modes: ['day', 'night'],
  ltst: { day: [9, 19], night: 'all other local times (0-9 h, 19-24 h)' },
  fields: FIELDS,
  encoding: {
    log: 'ice, dust: 0 missing; q 1..254, log10(opacity per km) = (q-1)/253*4 - 5 (q=1: <= 1e-5)',
    temp: 'T[K] = q + 59',
    margin: 'T - Tfrost(p) [K] = q - 41'
  },
  units: { ice: 'opacity per km at 843 cm-1 (11.9 um)', dust: 'opacity per km at 463 cm-1 (21.6 um)' },
  layout: 'per day (offset bytes) then mode (day, night): uint8 count[60]; then uint8 [60 lat][45 alt] for each of ice, dust, temp, margin',
  blockBytes: NLAT + FIELDS.length * NLAT * NALT,
  days
};
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index));
console.log(peaks.filter((_, i) => i % 7 === 0).join('\n'));
console.log(`${days.length} days, raw ${(raw.length / 1e6).toFixed(2)} MB, gz ${(gz.length / 1e6).toFixed(2)} MB, index ${(JSON.stringify(index).length / 1e3).toFixed(1)} KB`);
