#!/usr/bin/env node
/**
 * "Shot by shot": one frame per MAVEN IUVS orbit scan / Hope EXI image, beside the daily maps.
 *
 *   datasets/iuvs-2025-shots/    UV cloud index, every scan of iuvs-2025
 *   imagery/iuvs-color-shots/    the same scans as UV-colour pictures
 *   datasets/exi-2025-shots/     UV cloud index, every image of every day of exi-2025 (2025-11-06 .. 12-25)
 *
 * and a "shots" note on the daily entry of datasets/index.json and imagery/index.json.
 *
 * Nothing is downloaded: the inputs are the files cached by the fetch scripts (scripts/.cache/iuvs, /exi) and the
 * shipped daily datasets. No processing code is copied: the functions of fetch-iuvs, fetch-iuvs-color, fetch-exi,
 * build-moments and build-datasets (which all run on import) are cut out of their sources between text markers and
 * imported as temporary modules; a marker that is no longer there stops the build. Each run proves the reuse:
 *   iuvs, exi  the day composite summed from the shots must equal the cached day plane, byte for byte;
 *   iuvs colour `--check` also renders two daily pictures with the cut-out loop and compares them with the shipped ones.
 *
 * Same treatment as the daily map: per day the IUVS index is divided by the DAY's median, so a cell seen by one scan
 * only has the same value in the shot and in the daily map. The cap planes are the daily chunk's bytes.
 *
 * EXI shots only: smooth brightness reference. fetch-exi.mjs divides each pixel by the median of its own
 * (cos incidence, cos emission) bin, 10 x 10. That reference is a staircase and draws concentric arcs in a single image
 * (neighbouring cells across a bin border differ by 5-6%, against 1.5% inside a bin). Here the same bin medians are
 * interpolated bilinearly between bin centres, over the valid bins only; the same pixels are used (a pixel whose own bin
 * has too few samples is still dropped) and nothing else is
 * filtered. A shot value therefore no longer equals the daily value on cells that only one image saw: there
 * |shot - daily| is 0.005 index units in the median and 0.075 at the 95th percentile. The daily map still has the
 * staircase, averaged over its images.
 *
 * Run it again after build-datasets.mjs or fetch-iuvs-color.mjs: both rewrite the index entries without "shots".
 * Usage: node scripts/build-shots.mjs [--out src/assets/data] [--only iuvs,color,exi] [--jobs 4] [--check]
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fork } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { CACHE, ROOT, arg, flag, dayRange, marsYear } from './lib/util.mjs';
import { readFits, hdu } from './lib/fits.mjs';
import { N, W, H, latOfRow, lonOfCol, cellOf, readDayPlanes } from './lib/grid.mjs';

const SELF = fileURLToPath(import.meta.url);
const SCRIPTS = path.dirname(SELF);
const DATA = path.join(ROOT, 'src/assets/data');
const OUT = path.resolve(ROOT, arg('out', 'src/assets/data'));
const TMP = path.join(CACHE, 'shots');
const JOBS = Math.max(1, Math.min(4, Number(arg('jobs', 4))));
const ONLY = arg('only', 'iuvs,color,exi').split(',');

const EXI_MIN_WSUM = 0.05; // as fetch-exi.mjs
/** An image that shows less of the planet than this is not offered as a shot (a day keeps its best one even so). */
const EXI_MIN_COVERAGE = 0.03;
const MAX_CHUNK_BYTES = 300_000;

const json = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const iso = ms => new Date(Math.round(ms / 1000) * 1000).toISOString().slice(0, 19) + 'Z';

// ------------------------------------------------------------------ reuse of the scripts that run on import

/** Source of a script with LF line ends, and `cut(from, to)`: the text from marker `from` up to marker `to`. */
function source(name) {
  const src = fs.readFileSync(path.join(SCRIPTS, name), 'utf8').replace(/\r\n/g, '\n').replace(/^#!.*\n/, '');
  const at = (marker, start = 0) => {
    const i = src.indexOf(marker, start);
    if (i < 0) throw new Error(`${name}: marker "${marker}" not found, update build-shots.mjs`);
    return i;
  };
  return { src, cut: (from, to) => src.slice(from ? at(from) : 0, to ? at(to, from ? at(from) : 0) : src.length) };
}

async function moduleOf(tag, code) {
  fs.mkdirSync(TMP, { recursive: true });
  const file = path.join(TMP, `_${tag}-${process.pid}.mjs`);
  fs.writeFileSync(file, code.replace(/from '\.\/lib\//g, `from '${pathToFileURL(path.join(SCRIPTS, 'lib')).href}/`));
  try {
    return await import(pathToFileURL(file).href);
  } finally {
    fs.rmSync(file);
  }
}

const iuvsLib = () => {
  const s = source('fetch-iuvs.mjs');
  return moduleOf('iuvs', `${s.cut(null, '// ---------------------------------------------------------------- main')}\nexport { readSwath, accumulateOrbit, fillSeams };\n`);
};

const colorLib = () => {
  const s = source('fetch-iuvs-color.mjs');
  const head = s.cut(null, '// ---------------------------------------------------------------- main').replace(/^const OUT = .*$/m, 'let OUT;');
  const loop = s.cut('fs.mkdirSync(OUT, { recursive: true });', 'const index = {');
  const each = 'for (const date of dayRange(FROM, TO)) {';
  if (!head.includes('let OUT;') || !loop.includes(each)) throw new Error('fetch-iuvs-color.mjs changed, update build-shots.mjs');
  // the script's own loop, over the given keys (a day, or one scan of a day) instead of the date range
  return moduleOf('color', `${head}\nexport async function render(byDay, keys, outDir) {\nOUT = outDir;\n${loop.replace(each, 'for (const date of keys) {')}\nreturn frames;\n}\n`);
};

/** Bin medians `ref` of fetch-exi.mjs interpolated between bin centres in (cos i, cos e), over the valid bins only. */
const SMOOTH_REF = `
function smoothRef(ref, a, b) {
  const x = ((a - 0.2) / 0.8) * GEO_BINS - 0.5;
  const y = ((b - 0.2) / 0.8) * GEO_BINS - 0.5;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  let sum = 0;
  let weight = 0;
  for (const i of [x0, x0 + 1]) {
    for (const j of [y0, y0 + 1]) {
      if (i < 0 || j < 0 || i >= GEO_BINS || j >= GEO_BINS || !Number.isFinite(ref[i * GEO_BINS + j])) continue;
      const w = (1 - Math.abs(x - i)) * (1 - Math.abs(y - j));
      sum += ref[i * GEO_BINS + j] * w;
      weight += w;
    }
  }
  return sum / weight;
}
`;

/** Chamfer distance, in pixels, to the nearest pixel where `on` is set. */
function distanceTo(on, w, h) {
  const d = new Float32Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = on[i] ? 0 : 1e9;
  const relax = (i, j, c) => { if (d[j] + c < d[i]) d[i] = d[j] + c; };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (x) relax(i, i - 1, 1);
      if (!y) continue;
      relax(i, i - w, 1);
      if (x) relax(i, i - w - 1, Math.SQRT2);
      if (x < w - 1) relax(i, i - w + 1, Math.SQRT2);
    }
  }
  for (let y = h - 1; y >= 0; y--) {
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (x < w - 1) relax(i, i + 1, 1);
      if (y === h - 1) continue;
      relax(i, i + w, 1);
      if (x < w - 1) relax(i, i + w + 1, Math.SQRT2);
      if (x) relax(i, i + w - 1, Math.SQRT2);
    }
  }
  return d;
}

/** Morphological opening with a disc of radius R: what is left of `mask` without its parts thinner than about 2R. */
function opened(mask, w, h, R) {
  const edge = distanceTo(Uint8Array.from(mask, v => (v ? 0 : 1)), w, h);
  const fromCore = distanceTo(Uint8Array.from(edge, d => (d > R ? 1 : 0)), w, h);
  return Uint8Array.from(mask, (v, i) => (v && fromCore[i] <= R + 1 ? 1 : 0));
}

/** 4-connected regions of the pixels where `on` is set: a label per pixel (0: off) and each label's size. */
function regions(on, w) {
  const label = new Int32Array(on.length);
  const queue = new Int32Array(on.length);
  const size = [0];
  const onEdge = [false];
  for (let start = 0; start < on.length; start++) {
    if (!on[start] || label[start]) continue;
    const id = size.length;
    let head = 0;
    let tail = 0;
    let edge = false;
    const take = i => {
      if (on[i] && !label[i]) {
        label[i] = id;
        queue[tail++] = i;
      }
    };
    take(start);
    while (head < tail) {
      const i = queue[head++];
      const x = i % w;
      if (x) take(i - 1);
      else edge = true;
      if (x < w - 1) take(i + 1);
      else edge = true;
      if (i >= w) take(i - w);
      else edge = true;
      if (i + w < on.length) take(i + w);
      else edge = true;
    }
    size.push(tail);
    onEdge.push(edge);
  }
  return { label, size, onEdge };
}

/**
 * Arcs of a single image. Near the limb the pixels cross, again and again, the edge of the geometry bins that the
 * low-latitude disk never fills (no reference, dropped), so long empty arcs alternate with bands that have a value.
 * This marks, in the image's own pixels, everything kept beyond the contiguous part of the image:
 * - pieces that an arc cuts off from the largest one;
 * - bands that still hang on at their ends: pixels thin (under 2R across) only because of the arcs (the whole
 *   footprint is not thin there, so a narrow crescent stays), within 2R of one.
 * Only dropped regions at least a sixteenth of the image long are arcs; smaller ones (holes, notches of the rim) are
 * left as they are and cost nothing around them. Nothing is filled and no value changes: marked pixels become "no data".
 */
function arcPixels(kept, dropped, w, h) {
  const R = Math.round(w / 64);
  const drops = regions(dropped, w);
  const box = drops.size.map(() => [w, 0, h, 0]);
  for (let i = 0; i < dropped.length; i++) {
    if (!drops.label[i]) continue;
    const b = box[drops.label[i]];
    const x = i % w;
    const y = (i - x) / w;
    b[0] = Math.min(b[0], x);
    b[1] = Math.max(b[1], x);
    b[2] = Math.min(b[2], y);
    b[3] = Math.max(b[3], y);
  }
  const long = box.map(b => Math.hypot(b[1] - b[0], b[3] - b[2]) >= w / 16);
  const arcs = Uint8Array.from(dropped, (v, i) => (v && long[drops.label[i]] ? 1 : 0));
  // the footprint without its arcs, small holes and notches included
  const rest = Uint8Array.from(kept, (k, i) => (k || (dropped[i] && !arcs[i]) ? 1 : 0));
  const whole = opened(Uint8Array.from(kept, (k, i) => (k || dropped[i] ? 1 : 0)), w, h, R);
  const core = opened(rest, w, h, R);
  const pieces = regions(rest, w);
  const largest = pieces.size.reduce((best, n, i) => (n > pieces.size[best] ? i : best), 0);
  const near = distanceTo(arcs, w, h);
  const any = arcs.includes(1);
  return Uint8Array.from(kept, (k, i) => (any && k && (pieces.label[i] !== largest || (!core[i] && whole[i] && near[i] <= 2 * R)) ? 1 : 0));
}

/** The grid cells a shot loses to arcPixels: those whose weight comes half or more from such pixels. */
function arcCells({ kept, dropped, cell, weight, width }) {
  const cut = arcPixels(kept, dropped, width, kept.length / width);
  const all = new Float64Array(N);
  const lost = new Float64Array(N);
  for (let i = 0; i < kept.length; i++) {
    if (!cell[i]) continue;
    all[cell[i] - 1] += weight[i];
    if (cut[i]) lost[cell[i] - 1] += weight[i];
  }
  return Uint8Array.from(lost, (v, i) => (v > 0 && v >= all[i] / 2 ? 1 : 0));
}

/**
 * Automatic arc test of a value plane: the number of meridians (or parallels, whichever is more) that cross a gap of
 * 2 to 8 cells with data on both sides. One cell gaps are the sampling grid at the limb.
 */
function arcLines(v) {
  const along = (lines, length, at) => {
    let hit = 0;
    for (let a = 0; a < lines; a++) {
      for (let b = 0, last = -1; b < length; b++) {
        if (v[at(a, b)] === 255) continue;
        if (last >= 0 && b - last > 2 && b - last <= 9) {
          hit++;
          break;
        }
        last = b;
      }
    }
    return hit;
  };
  return Math.max(along(W, H, (x, r) => r * W + x), along(H, W, (r, x) => r * W + x));
}
/** From this many lines on an image counts as showing arcs. */
const ARC_LINES = 10;

/** projectImage(gz) as fetch-exi.mjs has it; projectImage.smooth(gz) with the interpolated reference. */
const exiLib = async () => {
  const s = source('fetch-exi.mjs');
  const body = s.cut('const geoBin', 'const byDay = new Map();');
  const line = 'const r = ref[geoBin(mui[i]) * GEO_BINS + geoBin(mue[i])];';
  const skip = 'if (!Number.isFinite(r)) continue;';
  if (!body.includes(line) || !body.includes(skip)) throw new Error('fetch-exi.mjs changed, update build-shots.mjs');
  // the same function a second time; only pixels the original keeps are looked up in the smooth reference
  const smooth = body
    .slice(body.indexOf('function projectImage'))
    .replace('function projectImage', 'function projectSmooth')
    .replace(line, line.replace('const r', 'let r'))
    // which pixels have a reference and where they land, for the removal of arcs (arcPixels)
    .replace(skip, 'if (!Number.isFinite(r)) { dropped[i] = 1; continue; }\n    kept[i] = 1;\n    r = smoothRef(ref, mui[i], mue[i]);')
    .replace('const sum = new Float64Array(N);', `const kept = new Uint8Array(n);
  const dropped = new Uint8Array(n);
  const cell = new Int32Array(n);
  const weight = new Float32Array(n);
  const width = Number(hdu(hdus, 'SCI').cards.NAXIS1);
  const sum = new Float64Array(N);`)
    .replace('wsum[c] += w;', 'wsum[c] += w;\n    cell[i] = c + 1;\n    weight[i] = w;')
    .replace('return { sum, wsum,', 'return { kept, dropped, cell, weight, width, sum, wsum,');
  if (!smooth.includes('weight[i] = w;') || !smooth.includes('return { kept,') || !smooth.includes('const width =')) throw new Error('fetch-exi.mjs changed, update build-shots.mjs');
  return moduleOf('exi', `${s.cut(null, 'const emm = await createClient')}\n${body}\n${smooth}\n${SMOOTH_REF}\nexport { projectImage, projectSmooth };\n`);
};

const momentsLib = () => {
  const s = source('build-moments.mjs');
  return moduleOf('moments', `import { readFits, hdu } from './lib/fits.mjs';\n${s.cut('const MONTHS', 'function iuvsMoments')}\nexport { scanSpan };\n`);
};

/** exiIndex and medianBaseline of build-datasets.mjs (value scaling of the daily maps). */
const datasetLib = () => {
  const s = source('build-datasets.mjs');
  const median = /function medianBaseline\(uv\) \{[\s\S]*?\n\}\n/.exec(s.src);
  if (!median) throw new Error('build-datasets.mjs: medianBaseline not found');
  return moduleOf('datasets', `import { W } from './lib/grid.mjs';\n${s.cut('const EXI_REF', 'const exi = load(')}\n${median[0]}\nexport { exiIndex, medianBaseline };\n`);
};

// ------------------------------------------------------------------ cached inputs

/** day -> [{ orbit, files }] of the cached IUVS scan swaths, as fetch-iuvs.mjs groups them (by day, then orbit). */
function iuvsOrbits() {
  const days = new Map();
  for (const name of fs.readdirSync(path.join(CACHE, 'iuvs')).sort()) {
    const m = /^mvn_iuv_l1b_apoapse-orbit(\d+)-muv_(\d{4})(\d\d)(\d\d)T\d{6}_.*\.fits$/.exec(name);
    if (!m || fs.statSync(path.join(CACHE, 'iuvs', name)).size < 1_000_000) continue;
    const day = `${m[2]}-${m[3]}-${m[4]}`;
    if (!days.has(day)) days.set(day, new Map());
    const o = days.get(day);
    if (!o.has(m[1])) o.set(m[1], []);
    o.get(m[1]).push(name);
  }
  return new Map([...days].sort().map(([day, o]) => [day, [...o].sort((a, b) => a[0] - b[0]).map(([orbit, files]) => ({ orbit, files }))]));
}

/** day -> [file] of the EXI days of the daily dataset: every day of it gets shots, also one with a single image. */
function exiImages() {
  const wanted = new Set(json(path.join(DATA, 'datasets/exi-2025/meta.json')).frames.map(f => f.date.slice(0, 10)));
  const days = new Map();
  for (const name of fs.readdirSync(path.join(CACHE, 'exi')).sort()) {
    const m = /^emm_exi_l2a_(\d{4})(\d\d)(\d\d)T\d{6}_.*_f320_.*\.fits\.gz$/.exec(name);
    if (!m) continue;
    const day = `${m[1]}-${m[2]}-${m[3]}`;
    if (!wanted.has(day)) continue;
    if (!days.has(day)) days.set(day, []);
    days.get(day).push(name);
  }
  if (days.size !== wanted.size) throw new Error(`EXI: ${wanted.size - days.size} days of exi-2025 have no cached image`);
  return new Map([...days].sort());
}

const saveF64 = (file, a) => fs.writeFileSync(file, Buffer.from(a.buffer, a.byteOffset, a.byteLength));
const loadF64 = file => {
  const b = fs.readFileSync(file);
  return new Float64Array(b.buffer, b.byteOffset, b.length / 8);
};

// ------------------------------------------------------------------ worker processes

const WORK = {
  /** One orbit: the sum / weight grids the day composite is made of. */
  async iuvs(jobs) {
    const lib = await iuvsLib();
    const { scanSpan } = await momentsLib();
    for (const j of jobs) {
      const pixels = [];
      const ls = [];
      let from = Infinity;
      let to = -Infinity;
      for (const name of j.files) {
        const buf = fs.readFileSync(path.join(CACHE, 'iuvs', name));
        const span = scanSpan(buf);
        from = Math.min(from, span[0]);
        to = Math.max(to, span[1]);
        const sw = lib.readSwath(buf, name);
        pixels.push(...sw.pixels);
        if (Number.isFinite(sw.ls)) ls.push(sw.ls);
      }
      const sum = new Float64Array(N);
      const wsum = new Float64Array(N);
      const used = lib.accumulateOrbit(pixels, sum, wsum);
      saveF64(path.join(TMP, `${j.key}.sum`), sum);
      saveF64(path.join(TMP, `${j.key}.wsum`), wsum);
      fs.writeFileSync(path.join(TMP, `${j.key}.json`), JSON.stringify({ used, ls, from, to }));
    }
  },
  async exi(jobs) {
    const lib = await exiLib();
    for (const j of jobs) {
      const gz = fs.readFileSync(path.join(CACHE, 'exi', j.files[0]));
      let p;
      let smooth;
      let head;
      try {
        p = lib.projectImage(gz);
        smooth = lib.projectSmooth(gz);
        head = readFits(zlib.gunzipSync(gz))[0].cards;
      } catch (e) {
        // fetch-exi.mjs skips such a file too, so it is not in the daily map either
        console.warn(`  ${j.files[0]}: ${e.message}, skipped`);
        fs.writeFileSync(path.join(TMP, `${j.key}.json`), JSON.stringify({ used: 0 }));
        continue;
      }
      if (p) {
        saveF64(path.join(TMP, `${j.key}.sum`), p.sum);
        saveF64(path.join(TMP, `${j.key}.wsum`), p.wsum);
        saveF64(path.join(TMP, `${j.key}.smooth`), smooth.sum);
        fs.writeFileSync(path.join(TMP, `${j.key}.arc`), arcCells(smooth));
      }
      fs.writeFileSync(path.join(TMP, `${j.key}.json`), JSON.stringify({ used: p ? 1 : 0, ls: p ? [p.ls] : [], time: Date.parse(head['DATE-OBS'] + 'Z') }));
    }
  },
  async color(jobs, { dir }) {
    const lib = await colorLib();
    const byKey = new Map(jobs.map(j => [j.key, new Map([[j.orbit, j.files]])]));
    const frames = await lib.render(byKey, jobs.map(j => j.key), dir);
    fs.writeFileSync(path.join(TMP, `color-${jobs[0].key}.json`), JSON.stringify(frames));
  }
};

function parallel(stage, jobs, extra = {}) {
  const parts = Array.from({ length: JOBS }, (_, k) => jobs.filter((_, i) => i % JOBS === k)).filter(p => p.length);
  return Promise.all(
    parts.map(
      part =>
        new Promise((resolve, reject) => {
          const child = fork(SELF, ['--worker', stage], { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
          child.send({ part, extra });
          child.on('exit', code => (code ? reject(new Error(`${stage} worker exited ${code}`)) : resolve()));
        })
    )
  ).then(() => parts);
}

// ------------------------------------------------------------------ helpers of the assembly

const RAD = Math.PI / 180;

/** Area-weighted spherical mean of the cells where seen(i) is true, on a grid of w x h cells: [lat, lon]. */
function centreOf(seen, w = W, h = H) {
  let x = 0;
  let y = 0;
  let z = 0;
  for (let r = 0; r < h; r++) {
    const lat = (90 - ((r + 0.5) * 180) / h) * RAD;
    const cl = Math.cos(lat);
    for (let c = 0; c < w; c++) {
      if (!seen(r * w + c)) continue;
      const lon = (-180 + ((c + 0.5) * 360) / w) * RAD;
      x += cl * cl * Math.cos(lon);
      y += cl * cl * Math.sin(lon);
      z += cl * Math.sin(lat);
    }
  }
  return [+(Math.atan2(z, Math.hypot(x, y)) / RAD).toFixed(2), +(Math.atan2(y, x) / RAD).toFixed(2)];
}

const encode = (v, scale) => Uint8Array.from(v, x => (Number.isFinite(x) ? Math.max(0, Math.min(254, Math.round(x / scale))) : 255));

/** The daily dataset: meta and, per day, the value / cap / capd bytes of its frame. */
function daily(id) {
  const dir = path.join(DATA, 'datasets', id);
  const meta = json(path.join(dir, 'meta.json'));
  const chunks = new Map();
  const planes = new Map(
    meta.frames.map(f => {
      const c = meta.chunks[f.chunk].file;
      if (!chunks.has(c)) chunks.set(c, zlib.gunzipSync(fs.readFileSync(path.join(dir, c))));
      const at = f.slot * meta.encoding.planes.length * N;
      const b = chunks.get(c);
      return [f.date.slice(0, 10), { value: b.subarray(at, at + N), caps: b.subarray(at + N, at + 3 * N), frame: f }];
    })
  );
  return { meta, planes };
}

/** Writes chunks and meta.json of a shot dataset; the largest chunk size that keeps every file under the limit. */
function writeShots(id, base, shots) {
  const out = path.join(OUT, 'datasets', `${id}-shots`);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  let size;
  let files;
  for (size of [8, 6, 5, 4, 3, 2, 1]) {
    files = [];
    for (let c = 0; c * size < shots.length; c++) files.push(zlib.gzipSync(Buffer.concat(shots.slice(c * size, (c + 1) * size).flatMap(s => s.planes)), { level: 9 }));
    if (files.every(f => f.length < MAX_CHUNK_BYTES)) break;
  }
  const { baseline, baseline30, ...rest } = base.meta;
  const meta = { ...rest, generated: new Date().toISOString(), shots: true, chunks: [], frames: [] };
  files.forEach((gz, c) => {
    const file = `chunk-${String(c).padStart(2, '0')}.bin.gz`;
    fs.writeFileSync(path.join(out, file), gz);
    const part = shots.slice(c * size, (c + 1) * size);
    meta.chunks.push({ file, frames: part.length, bytes: gz.length });
    part.forEach((s, slot) => meta.frames.push({ ...s.frame, chunk: c, slot }));
  });
  fs.writeFileSync(path.join(out, 'meta.json'), JSON.stringify(meta));
  const bytes = files.map(f => f.length);
  console.log(`  ${id}-shots: ${meta.frames.length} frames, ${files.length} chunks of ${size}, ${(bytes.reduce((a, b) => a + b, 0) / 1e6).toFixed(2)} MB, chunk ${(Math.min(...bytes) / 1e3).toFixed(0)}-${(Math.max(...bytes) / 1e3).toFixed(0)} KB`);
}

/** n / of per day and the shots note on the daily index entry. */
function noteIndex(kind, id, dir, frames) {
  const file = path.join(OUT, kind, 'index.json');
  const list = json(fs.existsSync(file) ? file : path.join(DATA, kind, 'index.json'));
  const entry = list.datasets.find(d => d.id === id);
  const days = [...new Set(frames.map(f => f.date.slice(0, 10)))];
  entry.shots = { dir, frames: frames.length, days: days.length, from: days[0], to: days[days.length - 1] };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(list, null, 1));
}

const quantile = (a, q) => {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};

/** Times against moments.json, ids unique, and the Sun at each shot's centre at its own instant. */
async function checkFrames(frames, times) {
  const { subsolarPoint } = await import(pathToFileURL(path.join(ROOT, 'src/app/core/utils/mars-clock.ts')).href);
  const sza = frames.map(f => {
    const s = subsolarPoint(Date.parse(f.date));
    const a = f.centre[0] * RAD;
    const b = s.lat * RAD;
    return Math.acos(Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos((f.centre[1] - s.lon) * RAD)) / RAD;
  });
  console.log(`  solar zenith angle at the centre, deg: min ${Math.min(...sza).toFixed(1)}, median ${quantile(sza, 0.5).toFixed(1)}, max ${Math.max(...sza).toFixed(1)}; >= 90: ${sza.filter(z => z >= 90).length}`);
  console.log(`  times not in moments.json: ${times}; duplicate ids: ${frames.length - new Set(frames.map(f => f.id)).size}; date on another UTC day than the file: ${frames.filter(f => f.otherDay).length}`);
}

// ------------------------------------------------------------------ value datasets (IUVS, EXI)

/**
 * items: the shots of one day with their sum / wsum grids. Returns the composite exactly as the fetch script sums it,
 * the per-cell number of shots and the per-shot uv grids (before the value scaling).
 */
function composite(items, minWsum, fill) {
  const sum = new Float64Array(N);
  const wsum = new Float64Array(N);
  const seenBy = new Uint16Array(N);
  for (const s of items) {
    s.sum = loadF64(path.join(TMP, `${s.key}.sum`));
    s.wsum = loadF64(path.join(TMP, `${s.key}.wsum`));
    s.uv = new Float32Array(N).fill(NaN);
    for (let i = 0; i < N; i++) {
      if (s.wsum[i]) { sum[i] += s.sum[i]; wsum[i] += s.wsum[i]; }
      if (s.wsum[i] > minWsum) { s.uv[i] = s.sum[i] / s.wsum[i]; }
      if (s.wsum[i] > 0) seenBy[i]++;
    }
    fill(s.uv);
  }
  const uv = new Float32Array(N).fill(NaN);
  for (let i = 0; i < N; i++) if (wsum[i] > minWsum) uv[i] = sum[i] / wsum[i];
  fill(uv);
  return { uv, seenBy };
}

const tally = () => ({ one: 0, oneBad: 0, multi: [], filledSame: 0, filledBad: 0, dayCells: 0, unionCells: 0, dayOnly: 0, shotOnly: 0, planeBad: 0, dailyBad: 0 });

/** Compares a day's shot values with the shipped daily value plane. */
function compare(t, items, seenBy, dayValue) {
  for (let i = 0; i < N; i++) {
    let any = false;
    for (const s of items) {
      const v = s.value[i];
      if (v === 255) continue;
      any = true;
      if (seenBy[i] === 1 && s.wsum[i] > 0) { t.one++; if (v !== dayValue[i]) t.oneBad++; }
      else if (seenBy[i] > 1 && dayValue[i] !== 255) t.multi.push(Math.abs(v - dayValue[i]));
      else if (!(s.wsum[i] > 0)) { if (v === dayValue[i]) t.filledSame++; else t.filledBad++; }
    }
    if (dayValue[i] !== 255) t.dayCells++;
    if (any) t.unionCells++;
    if (dayValue[i] !== 255 && !any) t.dayOnly++;
    if (dayValue[i] === 255 && any) t.shotOnly++;
  }
}

function report(t, scale) {
  console.log(`  day composite from the shots vs cached day plane: ${t.planeBad} cells differ; encoded vs shipped daily value: ${t.dailyBad}`);
  console.log(`  cells seen by one shot only: ${t.one}, shot != daily: ${t.oneBad}`);
  if (t.multi.length) {
    const m = t.multi.reduce((a, b) => a + b, 0) / t.multi.length;
    console.log(`  cells seen by several (${t.multi.length} shot-cells), |shot - daily| in index units: mean ${(m * scale).toFixed(3)}, median ${(quantile(t.multi, 0.5) * scale).toFixed(3)}, p90 ${(quantile(t.multi, 0.9) * scale).toFixed(3)}, p99 ${(quantile(t.multi, 0.99) * scale).toFixed(3)}`);
  }
  console.log(`  seam-filled shot cells (no pixel of that shot): equal to daily ${t.filledSame}, differ or not in daily ${t.filledBad}`);
  console.log(`  union of shots ${t.unionCells} cells vs daily ${t.dayCells}; only in daily ${t.dayOnly}, only in shots ${t.shotOnly}`);
}

function frameOf(day, k, of, value, floats, time, ls, extra) {
  const date = iso(time);
  let valid = 0;
  let total = 0;
  for (let i = 0; i < N; i++) if (Number.isFinite(floats[i])) { valid++; total += floats[i]; }
  const meanLs = ls.reduce((a, b) => a + b, 0) / ls.length;
  return {
    id: date.slice(0, 16),
    date,
    ...extra,
    n: k + 1,
    of,
    centre: centreOf(i => value[i] !== 255),
    ls: +meanLs.toFixed(2),
    my: marsYear(date, meanLs),
    coverage: +(valid / N).toFixed(3),
    mean: valid ? +(total / valid).toFixed(4) : null,
    images: 1
  };
}

async function iuvs() {
  const jobs = [...iuvsOrbits()].flatMap(([day, orbits]) => orbits.map(o => ({ ...o, day, key: `iuvs-${day}-${o.orbit}` })));
  await parallel('iuvs', jobs);
  const { fillSeams } = await iuvsLib();
  const { exiIndex, medianBaseline } = await datasetLib();
  const base = daily('iuvs-2025');
  const scale = base.meta.encoding.scale;
  const moments = json(path.join(DATA, 'moments.json')).iuvs;
  const detections = json(path.join(DATA, 'shapes/detections-iuvs-2025.json'));
  const shots = [];
  const t = tally();
  let badTimes = 0;
  const shapeStats = { total: 0, one: 0, several: 0, none: 0 };
  for (const [day, d] of base.planes) {
    const items = jobs.filter(j => j.day === day).map(j => ({ ...j, ...json(path.join(TMP, `${j.key}.json`)) })).filter(s => s.used).sort((a, b) => a.from - b.from);
    const { uv, seenBy } = composite(items, 0, fillSeams);
    const plane = readDayPlanes('iuvs', day).fields.uv;
    for (let i = 0; i < N; i++) if (!Object.is(uv[i], plane[i])) t.planeBad++;
    const median = medianBaseline(plane);
    const dayBytes = encode(uv.map(v => exiIndex(v / median)), scale);
    for (let i = 0; i < N; i++) if (dayBytes[i] !== d.value[i]) t.dailyBad++;
    for (const s of items) {
      s.floats = s.uv.map(v => exiIndex(v / median));
      s.value = encode(s.floats, scale);
    }
    compare(t, items, seenBy, d.value);

    // Every cloud shape of the day goes to the shot that sees its centre; seen by two: the one with more weight around it
    const inShot = items.map(() => []);
    (detections[day] ?? []).forEach((shape, index) => {
      const [, lat, lon] = shape;
      const c = cellOf(lat, lon);
      const r0 = Math.floor(c / W);
      const c0 = c % W;
      const see = items.map((s, k) => ({ s, k })).filter(({ s }) => s.value[c] !== 255);
      shapeStats.total++;
      shapeStats[see.length === 0 ? 'none' : see.length === 1 ? 'one' : 'several']++;
      if (!see.length) return;
      const around = s => {
        let w = 0;
        for (let dr = -6; dr <= 6; dr++) for (let dc = -6; dc <= 6; dc++) if (r0 + dr >= 0 && r0 + dr < H) w += s.wsum[(r0 + dr) * W + ((c0 + dc + W) % W)];
        return w;
      };
      inShot[see.reduce((best, x) => (around(x.s) > around(best.s) ? x : best)).k].push(index);
    });

    items.forEach((s, k) => {
      const scan = [iso(s.from), iso(s.to)];
      if (!moments[day]?.some(m => m[0] === scan[0] && m[1] === scan[1])) badTimes++;
      const frame = frameOf(day, k, items.length, s.value, s.floats, (s.from + s.to) / 2, s.ls, { scan });
      frame.shapes = inShot[k];
      if (frame.date.slice(0, 10) !== day) frame.otherDay = true;
      shots.push({ frame, planes: [s.value, d.caps] });
      s.sum = s.wsum = s.uv = null;
    });
  }
  console.log(`IUVS: ${shots.length} shots on ${base.planes.size} days`);
  report(t, scale);
  console.log(`  cloud shapes: ${shapeStats.total}; seen by one shot ${shapeStats.one}, by several ${shapeStats.several}, by none ${shapeStats.none}`);
  await checkFrames(shots.map(s => s.frame), badTimes);
  shots.forEach(s => delete s.frame.otherDay);
  writeShots('iuvs-2025', base, shots);
  noteIndex('datasets', 'iuvs-2025', 'iuvs-2025-shots', shots.map(s => s.frame));
}

async function exi() {
  const days = exiImages();
  const jobs = [...days].flatMap(([day, files]) => files.map(f => ({ day, files: [f], kind: /_(xos\d+)_/.exec(f)[1], key: `exi-${f.slice(0, -8)}` })));
  await parallel('exi', jobs);
  const { exiIndex } = await datasetLib();
  const base = daily('exi-2025');
  const scale = base.meta.encoding.scale;
  const moments = json(path.join(DATA, 'moments.json')).exi;
  const shots = [];
  const t = tally();
  let badTimes = 0;
  const flicker = { pairs: [], gains: [] };
  const cuts = [];
  const arcs = { one: [], cloud: [], cloudV1: [], cloudDaily: [] };
  for (const day of days.keys()) {
    const d = base.planes.get(day);
    const items = jobs.filter(j => j.day === day).map(j => ({ ...j, ...json(path.join(TMP, `${j.key}.json`)) })).filter(s => s.used).sort((a, b) => a.time - b.time);
    const { uv, seenBy } = composite(items, EXI_MIN_WSUM, () => {});
    const plane = readDayPlanes('exi', day).fields.uv;
    for (let i = 0; i < N; i++) if (!Object.is(uv[i], plane[i])) t.planeBad++;
    const dayBytes = encode(uv.map(exiIndex), scale);
    for (let i = 0; i < N; i++) if (dayBytes[i] !== d.value[i]) t.dailyBad++;
    // the shots themselves use the interpolated reference; the composite above (the proof of reuse) does not
    for (const s of items) {
      const smooth = loadF64(path.join(TMP, `${s.key}.smooth`));
      const stepped = encode(s.uv.map(exiIndex), scale);
      s.uv = Float32Array.from(smooth, (v, i) => (s.wsum[i] > EXI_MIN_WSUM ? v / s.wsum[i] : NaN));
      s.floats = s.uv.map(exiIndex);
      s.value = encode(s.floats, scale);
      const arc = fs.readFileSync(path.join(TMP, `${s.key}.arc`));
      const before = arcLines(s.value);
      let removed = 0;
      for (let i = 0; i < N; i++) {
        if (!arc[i] || s.value[i] === 255) continue;
        s.value[i] = 255;
        s.floats[i] = NaN;
        removed++;
      }
      cuts.push({ removed, before, after: arcLines(s.value), id: iso(s.time).slice(0, 16), cover: s.value.reduce((n, v) => n + (v !== 255), 0) / N });
      for (let i = 0; i < N; i++) {
        const v = s.value[i];
        if (v === 255) continue;
        if (seenBy[i] === 1) arcs.one.push(Math.abs(v - d.value[i]) * scale);
        if (stepped[i] * scale > 0.2 && i % 3 === 0) arcs.cloud.push(v / stepped[i]);
        if (d.value[i] !== 255 && d.value[i] * scale > 0.2 && i % 3 === 0) {
          arcs.cloudDaily.push(v / d.value[i]);
          arcs.cloudV1.push(stepped[i] / d.value[i]);
        }
      }
    }
    compare(t, items, seenBy, d.value);
    flickerStats(flicker, items, uv);
    // The day composite above is made of every image; as shots only those that show enough of the planet
    for (const s of items) s.seen = s.value.reduce((n, v) => n + (v !== 255), 0);
    let offered = items.filter(s => s.seen >= EXI_MIN_COVERAGE * N);
    if (!offered.length) offered = [items.reduce((a, b) => (b.seen > a.seen ? b : a))];
    offered.forEach((s, k) => {
      if (!moments[day]?.includes(iso(s.time))) badTimes++;
      const frame = frameOf(day, k, offered.length, s.value, s.floats, s.time, s.ls, {});
      if (frame.date.slice(0, 10) !== day) frame.otherDay = true;
      shots.push({ frame, planes: [s.value, d.caps] });
    });
    for (const s of items) s.sum = s.wsum = s.uv = s.floats = null;
  }
  console.log(`EXI: ${shots.length} shots on ${new Set(shots.map(s => s.frame.date.slice(0, 10))).size} of ${days.size} days (${jobs.length} files: ${jobs.length - cuts.length} unreadable or unusable, ${cuts.length - shots.length} under ${EXI_MIN_COVERAGE * 100}% of the planet)`);
  const cut = cuts.map(c => c.removed);
  console.log(`  arcs: ${cut.reduce((a, b) => a + b, 0)} cells removed of all images; per image median ${quantile(cut, 0.5)}, max ${Math.max(...cut)}; images touched ${cut.filter(Boolean).length}`);
  const flagged = (key, list) => list.filter(c => c[key] >= ARC_LINES);
  const offeredCuts = cuts.filter(c => shots.some(s => s.frame.id === c.id));
  console.log(`  arc test (>= ${ARC_LINES} lines): all images ${flagged('before', cuts).length} before, ${flagged('after', cuts).length} after; shots ${flagged('before', offeredCuts).length} before, ${flagged('after', offeredCuts).length} after`);
  console.log(`  left: ${flagged('after', offeredCuts).sort((a, b) => b.after - a.after).map(c => `${c.id} ${c.after}`).join(', ')}`);
  report(t, scale);
  const q = a => `median ${quantile(a, 0.5).toFixed(3)}, p5 ${quantile(a, 0.05).toFixed(3)}, p25 ${quantile(a, 0.25).toFixed(3)}, p75 ${quantile(a, 0.75).toFixed(3)}, p95 ${quantile(a, 0.95).toFixed(3)}`;
  console.log('  (the two "shot != daily" counts above are expected: shots use the smooth reference)');
  console.log(`  smooth reference, single-shot cells |shot - daily| index units: ${q(arcs.one)}`);
  console.log(`  clouds (stepped shot value > 0.2), smooth / stepped: ${q(arcs.cloud)}`);
  console.log(`  clouds (daily value > 0.2), smooth shot / daily: ${q(arcs.cloudDaily)}`);
  console.log(`  clouds (daily value > 0.2), stepped shot / daily: ${q(arcs.cloudV1)}`);
  flickerReport(flicker);
  await checkFrames(shots.map(s => s.frame), badTimes);
  shots.forEach(s => delete s.frame.otherDay);
  writeShots('exi-2025', base, shots);
  noteIndex('datasets', 'exi-2025', 'exi-2025-shots', shots.map(s => s.frame));
}

/**
 * Brightness steps between consecutive images on the cells both observed: median of uv(next) / uv(previous), and each
 * image's median ratio to the day composite (|lat| < 50), by detector setting.
 */
function flickerStats(out, items, day) {
  const ratio = (a, b) => {
    const r = [];
    for (let i = 80 * W; i < 280 * W; i += 2) if (a[i] > 0 && b[i] > 0) r.push(a[i] / b[i]);
    return r.length >= 500 ? { median: quantile(r, 0.5), spread: (quantile(r, 0.75) - quantile(r, 0.25)) / 2, cells: r.length } : null;
  };
  items.forEach((s, k) => {
    const g = ratio(s.uv, day);
    if (g) out.gains.push({ kind: s.kind, ...g });
    const p = k && ratio(s.uv, items[k - 1].uv);
    if (p) out.pairs.push({ kind: `${items[k - 1].kind}->${s.kind}`, ...p });
  });
}

function flickerReport({ pairs, gains }) {
  const line = (label, list) => {
    const step = list.map(x => (x.median - 1) * 100);
    const mean = step.reduce((a, b) => a + b, 0) / step.length;
    console.log(`    ${label.padEnd(12)} n ${String(list.length).padStart(3)}: median ${quantile(step, 0.5).toFixed(2)}%, mean ${mean.toFixed(2)}%, p5 ${quantile(step, 0.05).toFixed(2)}%, p95 ${quantile(step, 0.95).toFixed(2)}%, |step| median ${quantile(step.map(Math.abs), 0.5).toFixed(2)}%, max ${Math.max(...step.map(Math.abs)).toFixed(2)}%; cell-to-cell half-IQR ${(quantile(list.map(x => x.spread), 0.5) * 100).toFixed(1)}%`);
  };
  console.log('  flicker: median brightness ratio next / previous image on common cells, minus 1');
  line('all pairs', pairs);
  for (const k of [...new Set(pairs.map(p => p.kind))].sort()) line(k, pairs.filter(p => p.kind === k));
  console.log('  image / day composite on common cells, minus 1');
  line('all', gains);
  for (const k of [...new Set(gains.map(p => p.kind))].sort()) line(k, gains.filter(p => p.kind === k));
}

// ------------------------------------------------------------------ pictures (IUVS UV colour)

async function color() {
  const dir = path.join(OUT, 'imagery/iuvs-color-shots');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(TMP, { recursive: true });
  const daily_ = json(path.join(DATA, 'imagery/iuvs-color/index.json'));
  const daysOfDaily = new Set(daily_.frames.map(f => f.date));
  const orbits = iuvsOrbits();
  const jobs = [...orbits].filter(([day]) => daysOfDaily.has(day)).flatMap(([day, list]) => list.map(o => ({ ...o, day, key: `${day}_${o.orbit}` })));
  const parts = await parallel('color', jobs, { dir });
  const rendered = new Map(parts.flatMap(p => json(path.join(TMP, `color-${p[0].key}.json`))).map(f => [f.date, f]));
  const { scanSpan } = await momentsLib();
  const moments = json(path.join(DATA, 'moments.json')).iuvs;
  let badTimes = 0;
  const frames = [];
  for (const [day] of orbits) {
    const list = [];
    for (const j of jobs.filter(j => j.day === day && rendered.has(j.key))) {
      const spans = j.files.map(f => scanSpan(fs.readFileSync(path.join(CACHE, 'iuvs', f))));
      list.push({ j, from: Math.min(...spans.map(s => s[0])), to: Math.max(...spans.map(s => s[1])) });
    }
    list.sort((a, b) => a.from - b.from);
    for (const [k, { j, from, to }] of list.entries()) {
      const r = rendered.get(j.key);
      const scan = [iso(from), iso(to)];
      if (!moments[day]?.some(m => m[0] === scan[0] && m[1] === scan[1])) badTimes++;
      const date = iso((from + to) / 2);
      const file = `${date.slice(0, 16).replace(':', '')}.webp`;
      fs.renameSync(path.join(dir, r.file), path.join(dir, file));
      const { data, info } = await sharp(path.join(dir, file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const centre = centreOf(i => data[i * 4 + 3] > 127, info.width, info.height);
      frames.push({ id: date.slice(0, 16), date, scan, n: k + 1, of: list.length, centre, ls: r.ls, my: marsYear(date, r.ls), file, orbits: 1, images: 1, coverage: r.coverage, ...(date.slice(0, 10) !== day ? { otherDay: true } : {}) });
    }
  }
  console.log(`IUVS colour: ${frames.length} pictures of ${jobs.length} scans`);
  await checkFrames(frames, badTimes);
  frames.forEach(f => delete f.otherDay);
  const bytes = frames.map(f => fs.statSync(path.join(dir, f.file)).size);
  console.log(`  ${(bytes.reduce((a, b) => a + b, 0) / 1e6).toFixed(2)} MB, picture ${(Math.min(...bytes) / 1e3).toFixed(0)}-${(Math.max(...bytes) / 1e3).toFixed(0)} KB`);
  fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify({ ...daily_, generated: new Date().toISOString(), shots: true, frames }, null, 1));
  noteIndex('imagery', 'iuvs-color-2025', 'iuvs-color-shots', frames);

  if (flag('check')) {
    const check = path.join(TMP, 'daily-check');
    fs.rmSync(check, { recursive: true, force: true });
    const two = dayRange('2025-11-12', '2025-11-13');
    const lib = await colorLib();
    await lib.render(new Map(two.map(d => [d, new Map(orbits.get(d).map(o => [o.orbit, o.files]))])), two, check);
    for (const d of two) {
      const same = fs.readFileSync(path.join(check, `${d}.webp`)).equals(fs.readFileSync(path.join(DATA, 'imagery/iuvs-color', `${d}.webp`)));
      console.log(`  check: daily picture ${d} from the cut-out loop is ${same ? 'byte-identical to' : 'DIFFERENT from'} the shipped one`);
    }
  }
}

// ------------------------------------------------------------------ main

if (process.argv.includes('--worker')) {
  const stage = arg('worker');
  process.once('message', async ({ part, extra }) => {
    try {
      await WORK[stage](part, extra);
      process.exit(0);
    } catch (e) {
      console.error(e);
      process.exit(1);
    }
  });
} else {
  const stages = { iuvs, color, exi };
  try {
    for (const name of ONLY) await stages[name]();
  } finally {
    fs.rmSync(TMP, { recursive: true, force: true });
  }
}
