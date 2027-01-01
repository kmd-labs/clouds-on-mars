#!/usr/bin/env node
/** Checks that every citation token in src/app resolves and every reference is cited; EN and PL must cite the same. */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = 'src/app';
const files = readdirSync(root, { recursive: true }).map(f => join(root, String(f))).filter(f => /\.(ts|html)$/.test(f) && statSync(f).isFile());
const src = readFileSync('src/app/core/constants/references.ts', 'utf8');
const known = new Set([...src.matchAll(/\{ id: '([^']+)'/g)].map(m => m[1]));
const cited = new Map();
for (const f of files) {
  if (/references\.ts$|cited\.component\.ts$/.test(f)) continue;
  for (const m of readFileSync(f, 'utf8').matchAll(/\[@[^\]]+\]/g))
    for (const t of m[0].slice(1, -1).split(',')) {
      const id = t.trim().replace(/^@/, '');
      cited.set(id, [...(cited.get(id) ?? []), f]);
    }
}
// The source and event catalogues cite through their `refs` lists, one for both languages
for (const catalogue of ['src/app/core/constants/sources.ts', 'src/app/core/constants/events.ts']) {
  for (const m of readFileSync(catalogue, 'utf8').matchAll(/\brefs: \[([^\]]*)\]/g))
    for (const [, id] of m[1].matchAll(/'([^']+)'/g)) cited.set(id, [...(cited.get(id) ?? []), catalogue, catalogue]);
}
const unknown = [...cited].filter(([id]) => !known.has(id));
const unused = [...known].filter(id => !cited.has(id));
const odd = [...cited].filter(([, fs]) => fs.length % 2);
for (const [id, fs] of unknown) console.error(`unknown reference ${id} in ${[...new Set(fs)].join(', ')}`);
for (const id of unused) console.error(`never cited: ${id}`);
for (const [id, fs] of odd) console.error(`cited an odd number of times (EN and PL differ?): ${id} in ${[...new Set(fs)].join(', ')}`);
console.log(`${known.size} references, ${cited.size} cited`);
process.exit(unknown.length || unused.length || odd.length ? 1 : 0);
