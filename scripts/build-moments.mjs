#!/usr/bin/env node
/**
 * When each day's ultraviolet pictures were taken, for the day-night boundary layer: src/assets/data/moments.json.
 *
 *   iuvs  per UTC day, one [start, end] per orbit: the first and the last integration of its disk-scan swaths
 *         (Integration.UTC in the MAVEN IUVS L1B files that fetch-iuvs.mjs cached).
 *   exi   per UTC day, one time per image (DATE-OBS in the Hope EXI L2a headers that fetch-exi.mjs cached).
 *
 * Mars Express VMC photo times are in assets/data/vmc/index.json already. Nothing is downloaded and no time is
 * estimated: a day without a cached file has no entry. Times are UTC, to the whole second.
 * Usage: node scripts/build-moments.mjs [--cache scripts/.cache]
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { CACHE, ROOT, arg } from './lib/util.mjs';
import { readFits, hdu } from './lib/fits.mjs';

const cache = path.resolve(arg('cache', CACHE));
const OUT = path.join(ROOT, 'src/assets/data/moments.json');
/** Smaller files are single integrations, not disk scans (as in fetch-iuvs.mjs). */
const MIN_SWATH_BYTES = 1_000_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const iso = ms => new Date(Math.round(ms / 1000) * 1000).toISOString().slice(0, 19) + 'Z';

/** First and last Integration.UTC ("2025/317 Nov 13 03:02:45.12345UTC") of one swath file. */
function scanSpan(buf) {
  const h = hdu(readFits(buf), 'Integration');
  const rowBytes = Number(h.cards.NAXIS1);
  const rows = Number(h.cards.NAXIS2);
  const at = row => {
    const text = buf.toString('latin1', h.dataOffset + row * rowBytes, h.dataOffset + (row + 1) * rowBytes);
    const m = /(\d{4})\/\d{3} (\w{3}) (\d\d) (\d\d):(\d\d):(\d\d(?:\.\d+)?) ?UTC/.exec(text);
    if (!m) throw new Error('no UTC in the Integration table');
    return Date.UTC(+m[1], MONTHS.indexOf(m[2]), +m[3], +m[4], +m[5]) + Number(m[6]) * 1000;
  };
  return [at(0), at(rows - 1)];
}

function iuvsMoments(dir) {
  const orbits = new Map(); // "date orbit" -> [start, end]
  for (const name of fs.readdirSync(dir).sort()) {
    const m = /^mvn_iuv_l1b_apoapse-orbit(\d+)-muv_(\d{4})(\d\d)(\d\d)T\d{6}_.*\.fits$/.exec(name);
    const file = path.join(dir, name);
    if (!m || fs.statSync(file).size < MIN_SWATH_BYTES) continue;
    const key = `${m[2]}-${m[3]}-${m[4]} ${m[1]}`;
    const [from, to] = scanSpan(fs.readFileSync(file));
    const o = orbits.get(key);
    orbits.set(key, o ? [Math.min(o[0], from), Math.max(o[1], to)] : [from, to]);
  }
  const days = {};
  for (const [key, [from, to]] of [...orbits].sort((a, b) => a[1][0] - b[1][0])) (days[key.slice(0, 10)] ??= []).push([iso(from), iso(to)]);
  return days;
}

function exiMoments(dir) {
  const days = {};
  for (const name of fs.readdirSync(dir).sort()) {
    const m = /^emm_exi_l2a_(\d{4})(\d\d)(\d\d)T\d{6}_.*_f320_.*\.fits\.gz$/.exec(name);
    if (!m) continue;
    // The primary header is at the start of the file: no need to read the image planes into objects
    let head;
    try {
      head = zlib.gunzipSync(fs.readFileSync(path.join(dir, name))).toString('latin1', 0, 28800);
    } catch (e) {
      console.warn(`  ${name}: ${e.message}, skipped`); // fetch-exi.mjs could not use it either
      continue;
    }
    const t = /DATE-OBS=\s*'([^'\s]+)/.exec(head);
    if (!t) throw new Error(`${name}: no DATE-OBS`);
    (days[`${m[1]}-${m[2]}-${m[3]}`] ??= []).push(iso(Date.parse(t[1] + 'Z')));
  }
  for (const list of Object.values(days)) list.sort();
  return days;
}

/** Keep only the days the shipped dataset has. */
function shipped(days, id) {
  const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/assets/data/datasets', id, 'meta.json'), 'utf8'));
  const dates = new Set(meta.frames.map(f => f.date.slice(0, 10)));
  return Object.fromEntries(Object.entries(days).filter(([d]) => dates.has(d)).sort(([a], [b]) => a.localeCompare(b)));
}

const out = {
  note: 'UTC. iuvs: [start, end] of each orbit\'s scan; exi: time of each 320 nm image. See scripts/build-moments.mjs.',
  iuvs: shipped(iuvsMoments(path.join(cache, 'iuvs')), 'iuvs-2025'),
  exi: shipped(exiMoments(path.join(cache, 'exi')), 'exi-2025')
};
for (const k of ['iuvs', 'exi']) {
  const lists = Object.values(out[k]);
  if (!lists.length) throw new Error(`no ${k} files under ${cache}`);
  console.log(`${k}: ${lists.length} days, ${lists.reduce((n, l) => n + l.length, 0)} ${k === 'iuvs' ? 'orbits' : 'images'}`);
}
fs.writeFileSync(OUT, JSON.stringify(out));
console.log(`${OUT}: ${(fs.statSync(OUT).size / 1024).toFixed(1)} KB`);
