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

/** Mars Year (Clancy et al. 2000 numbering: MY1 began 1955-04-11 at Ls 0), from a date. */
export function marsYear(date) {
  const days = (Date.parse(date) - Date.UTC(1955, 3, 11)) / 86400000;
  return Math.floor(days / 686.9725) + 1;
}
