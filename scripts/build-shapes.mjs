#!/usr/bin/env node
/**
 * Automatic detection of distinct cloud shapes, in the classes of the Zooniverse project "Cloudspotting on Mars:
 * Shapes" (M. Crismani) -> src/assets/data/shapes/. Offline: reads only what the fetch scripts have cached.
 *
 * SHIPPED: disk (cap) clouds (MARCI, IUVS, EXI) and gravity-wave fields (MARCI, 30-62 deg latitude).
 * NOT SHIPPED: streak clouds (precision about 40-60% on MARCI however the thresholds were set; UV yields one),
 * dotted, vortex and twilight clouds (not attempted as detectors, see the notes at the end of this header).
 * The precision figures in PRECISION below are manual judgements of random detections against the project's
 * field guide by one (non-expert, AI) rater. They are not recall, and must be re-measured if a parameter changes.
 *
 * MARCI (daily TAUICE at native 0.125 deg, 2017-2022; lib/shapes-marci, -detect, -waves)
 *  - Usable pixels: observed, |lat| <= 65, > 150 km from surface ice (POLARCAP), > 22 km from a data gap.
 *  - Fixed surface residuals (craters, canyons, albedo) are removed by a template: the mean clipped small-scale
 *    detail (90 km high-pass) of every third day with Ls 200-345, the season with few clouds over the volcanoes,
 *    so that clouds which return daily in northern summer are not subtracted.
 *  - Disk: connected regions above a ladder of optical depths, measured as ellipses in km: diameter 150-900 km,
 *    axis ratio <= 2, filled, brighter than a surrounding ring (contrast >= 0.07 and >= 35% of the cloud's own
 *    value), no side of the ring nearly as bright, ring >= 85% observed (shapes cut by a swath gap are dropped).
 *    Score (contrast, sharpness, isolation, fill; 0-1) >= 0.7. A candidate centred inside a wave field is dropped.
 *  - Gravity waves: 240 km windows every 80 km, band-passed, Fourier transformed: one wavelength (18-48 km) and
 *    direction must dominate and the window must repeat at one wavelength and anticorrelate at half of it; windows
 *    resembling the surface template, or repeating one orbit swath away (instrument striping), are rejected.
 *    At least 3 agreeing neighbours form a field. A day with >= 3 fields within 30 deg of the equator is striped
 *    (MY34 around Ls 33 and 176) and not analysed for waves. Only fields at 30-62 deg are reported: the tropical
 *    banded textures could not be told apart from cirrus-like streaking.
 *    bearing = propagation axis (normal to the crests); a = half extent ALONG it, b = half extent across it
 *    (so b can exceed a). score = share of the band's spectral power in the peak (about 0.25-0.6).
 *
 * UV (2025; lib/shapes-uv): the same disk rules on the 0.5 deg IUVS and EXI cloud index (F = (index - 1) * 0.25),
 * masked with the shipped cap plane. No surface template (one season only). mix-uv-2025 is the union of both,
 * overlapping pairs reduced to the higher score; mix-2025 uses EXI alone (MCS has no usable shapes); mcs-2025 is
 * omitted. Waves are not attempted: 30 km cells cannot resolve 18-48 km wavelengths. IUVS footprints (~18 km near
 * nadir) would not either; EXI pixels (~10 km) might, but that needs a finer re-projection from L2a (not done).
 *
 * Outputs
 *  - detections-<dataset>.json: { "YYYY-MM-DD": [[type, lat, lon, a_km, b_km, bearing_deg, score]] }. [] = analysed,
 *    nothing found; a missing date = not analysed. Wave fields only exist for marci-my36; dates listed in
 *    index.json `waveSkipped` were analysed for disks but not for waves.
 *  - occurrence-<class>.bin.gz: 13 bins (Ls 0-30 ... 330-360, then whole year), each two Uint8 planes of 180 x 90
 *    (2 deg, col 0 at 180 W, north first): share of analysable days with the cell centre inside a detected shape
 *    (byte / 254; 255 = fewer than 10 analysable days), then the number of analysable days (capped at 254). A cell
 *    is analysable on a day when a shape there could have been detected (see lib/shapes-occurrence).
 *
 * Limits: MARCI sees about 15:00 local time only (the morning Arsia elongated cloud is largely absent). RECALL IS
 * LOW for MARCI disks: on 20 random days about as many obvious rounded clouds were missed as were found (informal
 * count), mostly clouds cut by or next to a swath gap or embedded in the aphelion cloud belt. So occurrence shares are
 * lower bounds, and large clouds are under-counted more (the `analysable` mask asks for less clear area than a 500 km
 * cloud needs). Known false positives: bright patches inside textured cloud fields (disk), streaky parallel cirrus
 * (wave). The wave extent is never smaller than about one window plus a stride (~300 km). The UV detectors use the
 * 0.5 deg planes, not the sources' native sampling.
 *
 * Feasibility of the classes not detected
 *  - Vortex: needs curl in a brightness pattern a few hundred km across. They are mostly in polar regions, where
 *    MARCI data are masked here (ice, high incidence) and a day is assembled from swaths ~2 h apart. A rotation
 *    measure on the structure-tensor field would be possible, but there is no labelled set to validate it: use
 *    the Zooniverse labels when they are released.
 *  - Twilight: cloud beyond the terminator. MARCI (mid-afternoon) never sees it, and the UV index maps cut at
 *    SZA 72-75. It needs the IUVS L1B limb/terminator pixels in viewing geometry, a separate product.
 *  - Dotted: isotropic small patches could be found from an isotropic spectral peak with the wave windows, but the
 *    wave work validated no such texture class (streaky and patchy textures dominate the tropics).
 *
 * Usage: node scripts/build-shapes.mjs [--work <dir>] [--sample <n days>] [--jobs 4] [--streaks] [--dry]
 *   --sample limits MARCI to n days spread over the record (development); --streaks also writes the unshipped
 *   streak candidates to the work directory; --dry leaves src/assets untouched.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { CACHE, ROOT, arg, flag } from './lib/util.mjs';
import { runPool } from './lib/shapes-pool.mjs';
import { scan, suppress, DISK_PARAMS } from './lib/shapes-detect.mjs';
import { WAVE_PARAMS, STRIPED_DAY } from './lib/shapes-waves.mjs';
import { capPlanes, datasetMeta, uvFields } from './lib/shapes-uv.mjs';
import { LS_BINS, MIN_DAYS, OH, OW, occurrence } from './lib/shapes-occurrence.mjs';
import { CAP_MARGIN_KM, EDGE_KM, MAX_LAT } from './lib/shapes-marci.mjs';

// Manual judgement of random detections (correct / judged). MARCI: days never used for tuning nor seen on a contact
// sheet before judging. UV: all EXI detections and a random 60 of IUVS (no parameter was tuned on UV data).
const PRECISION = {
  rater: 'one AI rater against the Cloudspotting on Mars field guide; not checked by a scientist; recall not measured',
  disk: { marci: { judged: 72, correct: 60 }, iuvs: { judged: 57, correct: 52 }, exi: { judged: 51, correct: 49 } },
  wave: { marci: { judged: 72, correct: 62 } }
};

const WORK = path.resolve(String(arg('work', path.join(os.tmpdir(), 'shapes-work'))));
const OUT = path.join(WORK, 'out');
const JOBS = Math.min(4, Number(arg('jobs', 4)));
const SAMPLE = Number(arg('sample', 0));
const TEMPLATE_LS = [200, 345];
const worker = new URL('./lib/shapes-worker.mjs', import.meta.url);

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const marciDir = path.join(CACHE, 'marci');
const files = fs.readdirSync(marciDir).filter(f => f.endsWith('.fits.gz')).sort().map(f => path.join(marciDir, f));

// ---------------------------------------------------------------- 1. surface template
const templateFile = path.join(WORK, 'template.f32');
{
  const some = files.filter((_, i) => i % 3 === 0);
  const jobs = [];
  for (let i = 0; i < some.length; i += 40) jobs.push({ kind: 'template', files: some.slice(i, i + 40), lsFrom: TEMPLATE_LS[0], lsTo: TEMPLATE_LS[1] });
  const parts = await runPool(worker, jobs, JOBS);
  const n = parts[0].sum.length;
  const sum = new Float32Array(n);
  const cnt = new Uint32Array(n);
  let used = 0;
  for (const p of parts) {
    used += p.used;
    for (let i = 0; i < n; i++) { sum[i] += p.sum[i]; cnt[i] += p.cnt[i]; }
  }
  for (let i = 0; i < n; i++) sum[i] = cnt[i] >= 10 ? sum[i] / cnt[i] : 0;
  fs.writeFileSync(templateFile, Buffer.from(sum.buffer));
  console.log(`template from ${used} days`);
}

// ---------------------------------------------------------------- 2. MARCI detection
const chosen = SAMPLE ? files.filter((_, i) => i % Math.ceil(files.length / SAMPLE) === 0) : files;
const days = await runPool(
  worker,
  chosen.map(file => ({ kind: 'day', file, templateFile, streaks: flag('streaks') })),
  JOBS,
  (done, all) => done % 200 === 0 && console.log(`  MARCI ${done}/${all}`)
);
fs.writeFileSync(
  path.join(WORK, 'marci-days.json'),
  JSON.stringify(days.map(d => ({ f: path.basename(d.file), date: d.date, ls: d.ls, my: d.my, waveSkipped: !d.waves, det: [...d.disks, ...(d.waves ?? [])] })))
);
if (flag('streaks')) fs.writeFileSync(path.join(WORK, 'streaks.json'), JSON.stringify(days.map(d => ({ f: path.basename(d.file), ls: d.ls, det: d.streaks }))));

// ---------------------------------------------------------------- 3. per-dataset detections
const r = (v, k = 1) => Math.round(v * k) / k;
const row = d => [d.type, r(d.lat, 100), r(d.lon, 100), r(d.a), r(d.b), r(d.bearing), r(d.score, 100)];
const datasets = [];
function writeDetections(id, byDate, info) {
  const file = `detections-${id}.json`;
  fs.writeFileSync(path.join(OUT, file), JSON.stringify(byDate));
  const all = Object.values(byDate).flat();
  const count = {};
  for (const d of all) count[d[0]] = (count[d[0]] ?? 0) + 1;
  datasets.push({ id, file, days: Object.keys(byDate).length, detections: count, ...info });
  console.log(`${id}: ${Object.keys(byDate).length} days`, count);
}

{
  const byMarciDate = new Map(days.map(d => [d.date, d]));
  const byDate = {};
  const waveSkipped = [];
  for (const f of datasetMeta(ROOT, 'marci-my36').frames) {
    const date = f.date.slice(0, 10);
    const d = byMarciDate.get(date);
    if (!d) continue;
    byDate[date] = [...d.disks, ...(d.waves ?? [])].map(row);
    if (!d.waves) waveSkipped.push(date);
  }
  writeDetections('marci-my36', byDate, { classes: ['disk', 'wave'], sources: ['marci'], waveSkipped });
}

function uvDay(source, date, cap) {
  const f = uvFields(source, date, cap);
  if (!f || !f.ok.some(v => v)) return null;
  return scan(f.g, f.F, f.ok, 'disk', DISK_PARAMS);
}
for (const [id, sources] of [['exi-2025', ['exi']], ['iuvs-2025', ['iuvs']], ['mix-uv-2025', ['exi', 'iuvs']], ['mix-2025', ['exi']]]) {
  const cap = capPlanes(ROOT, id);
  const byDate = {};
  for (const f of datasetMeta(ROOT, id).frames) {
    const date = f.date.slice(0, 10);
    const found = sources.map(s => uvDay(s, date, cap(date))).filter(Boolean);
    if (found.length) byDate[date] = suppress(found.flat()).map(row);
  }
  writeDetections(id, byDate, { classes: ['disk'], sources });
}

// ---------------------------------------------------------------- 4. occurrence (all MARCI days)
const occurrenceInfo = [];
for (const cls of ['disk', 'wave']) {
  const use = days.filter(d => d.can[cls]).map(d => ({ ls: d.ls, can: d.can[cls], inside: d.inside[cls] }));
  const { bytes, perBin } = occurrence(use);
  const file = `occurrence-${cls}.bin.gz`;
  fs.writeFileSync(path.join(OUT, file), zlib.gzipSync(bytes, { level: 9 }));
  occurrenceInfo.push({ class: cls, file, days: use.length, daysPerBin: perBin });
}

// ---------------------------------------------------------------- 5. index
const index = {
  generated: new Date().toISOString().slice(0, 10),
  classes: ['disk', 'wave'],
  notShipped: ['streak', 'dotted', 'vortex', 'twilight'],
  detectionFormat: ['type', 'lat', 'lon', 'aKm', 'bKm', 'bearingDeg', 'score'],
  ellipse: {
    disk: 'a, b = semi-major and semi-minor axes; bearing = major axis, degrees clockwise from north (0-180)',
    wave: 'extent of the wave field; bearing = propagation axis (normal to crests); a = half extent along it, b = across it'
  },
  precision: PRECISION,
  datasets,
  occurrence: {
    source: 'MRO MARCI water-ice optical depth, MSSS/SSI (Wolff et al. 2019), about 15:00 local time',
    years: [2017, 2022],
    grid: { width: OW, height: OH, step: 2, lon0: -179, lat0: 89, rowOrder: 'north-first' },
    bins: [...Array.from({ length: LS_BINS }, (_, i) => ({ lsFrom: i * 30, lsTo: (i + 1) * 30 })), { lsFrom: 0, lsTo: 360, wholeYear: true }],
    planes: ['share', 'days'],
    encoding: { shareScale: 1 / 254, noData: 255, minDays: MIN_DAYS, daysCap: 254 },
    files: occurrenceInfo
  },
  parameters: { marci: { maxLat: MAX_LAT, capMarginKm: CAP_MARGIN_KM, edgeKm: EDGE_KM, templateLs: TEMPLATE_LS }, disk: DISK_PARAMS, wave: WAVE_PARAMS, stripedDay: STRIPED_DAY, uvScale: 0.25 }
};
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index));

let total = 0;
for (const f of fs.readdirSync(OUT)) {
  const size = fs.statSync(path.join(OUT, f)).size;
  total += size;
  console.log(`  ${f} ${(size / 1024).toFixed(1)} kB`);
}
console.log(`total ${(total / 1024).toFixed(0)} kB`);
if (!flag('dry') && !SAMPLE) {
  const dest = path.join(ROOT, 'src/assets/data/shapes');
  fs.mkdirSync(dest, { recursive: true });
  for (const f of fs.readdirSync(OUT)) fs.copyFileSync(path.join(OUT, f), path.join(dest, f));
  console.log(`-> ${dest}`);
}
