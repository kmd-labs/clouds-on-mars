import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const CACHE = path.join(ROOT, 'scripts/.cache');

export const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? def : process.argv[i + 1];
};
export const flag = name => process.argv.includes(`--${name}`);

export async function fetchBuf(url, { tries = 4, headers = {}, timeoutMs = 180_000 } = {}) {
  for (let a = 1; ; a++) {
    try {
      // A stalled connection must not hang a long pipeline run: abort and retry
      const r = await fetch(url, { headers: { 'User-Agent': 'mars-clouds-pipeline', ...headers }, signal: AbortSignal.timeout(timeoutMs) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) {
      if (a >= tries) throw new Error(`${url}: ${e.message}`);
      await new Promise(res => setTimeout(res, 1000 * a * a));
    }
  }
}

/** Return the cached file, or create it with `make()` (atomic write). */
export async function cachedFile(file, make) {
  if (fs.existsSync(file) && fs.statSync(file).size > 0) return fs.readFileSync(file);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const b = await make();
  fs.writeFileSync(file + '.part', b);
  fs.renameSync(file + '.part', file);
  return b;
}

export async function pool(items, n, fn) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        results[i] = await fn(items[i], i);
      }
    })
  );
  return results;
}

/** UTC calendar days from `from` to `to` inclusive, as YYYY-MM-DD. */
export function dayRange(from, to) {
  const out = [];
  for (let t = Date.parse(from + 'T00:00:00Z'); t <= Date.parse(to + 'T00:00:00Z'); t += 86400000) {
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}

/**
 * Mars Year (Clancy et al. 2000 numbering: MY1 began 1955-04-11 at Ls 0), from a date and its solar longitude.
 * Same rule as src/app/core/utils/mars-clock.ts: yearsSinceMY1 = (date - MY1 start) / 686.9726 d is about
 * (whole years) + Ls/360, so rounding (years - Ls/360) gives the exact year at the Ls 0 crossing. Without `ls`
 * it falls back to a plain floor, which can be off by one near the year boundary.
 */
export function marsYear(date, ls) {
  const years = (Date.parse(String(date).slice(0, 10) + 'T12:00:00Z') - Date.UTC(1955, 3, 11)) / 86400000 / 686.9726;
  return Number.isFinite(ls) ? Math.round(years - ls / 360) + 1 : Math.floor(years) + 1;
}

/**
 * Add or update a picture dataset in imagery/index.json, the small list the app reads at start (the dataset's own
 * index.json and pictures are read only when it is chosen). `extra`: group, after, compare, sameDaysOnly.
 */
export function upsertImagery(dir, index, extra) {
  const file = path.join(ROOT, 'src/assets/data/imagery/index.json');
  const list = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).datasets : [];
  const { frames } = index;
  const entry = { id: index.id, dir, title: index.title, from: frames[0].date, to: frames[frames.length - 1].date, frames: frames.length, ...extra };
  const at = list.findIndex(d => d.id === entry.id);
  if (at === -1) list.push(entry);
  else list[at] = entry;
  fs.writeFileSync(file, JSON.stringify({ datasets: list }, null, 1));
}
