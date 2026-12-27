#!/usr/bin/env node
/**
 * Draws the social preview, src/assets/og-image.png (1200 x 630), from the project's own data: MOLA relief
 * (downloaded once, 33 MB) and the MARCI clouds in src/assets/data. Needs an installed Chrome or Edge, run headless
 * for the lettering. Layout: lib/og-card.html, planet: lib/og-globe.mjs. Run: node scripts/build-og-image.mjs
 * Overrides: BROWSER (path to the browser), MOLA (path to a downloaded megt90n000eb.img).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { renderGlobe } from './lib/og-globe.mjs';

const OUT = 'src/assets/og-image.png';
/** MGS MOLA MEGDR, 16 pixels per degree, heights in metres (NASA PDS Geosciences Node). */
const MOLA_URL = 'https://pds-geosciences.wustl.edu/mgs/mgs-m-mola-5-megdr-l3-v1/mgsl_300x/meg016/megt90n000eb.img';
const MOLA_BYTES = 5760 * 2880 * 2;

const browser =
  process.env.BROWSER ??
  [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium'
  ].find(existsSync);
if (!browser) throw new Error('No Chrome or Edge found; set BROWSER');

const mola = process.env.MOLA ?? 'scripts/.cache/mola/megt90n000eb.img';
if (!existsSync(mola)) {
  console.log('Downloading the MOLA heights (33 MB)');
  const res = await fetch(MOLA_URL);
  if (!res.ok) throw new Error(`MOLA: HTTP ${res.status}`);
  mkdirSync('scripts/.cache/mola', { recursive: true });
  writeFileSync(mola, Buffer.from(await res.arrayBuffer()));
}
if (statSync(mola).size !== MOLA_BYTES) throw new Error(`${mola} is incomplete; delete it and run again`);

const work = mkdtempSync(join(tmpdir(), 'og-'));
try {
  // Drawn at twice the size, then scaled down for smooth edges.
  const { png, pins } = await renderGlobe({ mola, W: 2400, H: 1260, CX: 1690, CY: 690, R: 860, LAT0: 6, LON0: -100 });
  writeFileSync(join(work, 'globe.png'), png);
  const fill = { ROOT: pathToFileURL(resolve('.')).href + '/', GLOBE: 'globe.png', PINS: JSON.stringify(pins) };
  writeFileSync(join(work, 'card.html'), readFileSync('scripts/lib/og-card.html', 'utf8').replace(/\{\{(\w+)\}\}/g, (_, key) => fill[key]));
  execFileSync(browser, [
    '--headless=new', '--allow-file-access-from-files', '--force-device-scale-factor=2', '--window-size=1200,630', '--hide-scrollbars',
    '--virtual-time-budget=3000', `--user-data-dir=${join(work, 'profile')}`, `--screenshot=${join(work, 'card.png')}`, pathToFileURL(join(work, 'card.html')).href
  ], { stdio: 'ignore', timeout: 60_000 });
  // A dithered palette keeps the file small enough for messengers to show the preview.
  await sharp(join(work, 'card.png')).resize(1200, 630).removeAlpha().png({ palette: true, colours: 256, dither: 1, effort: 10, compressionLevel: 9 }).toFile(OUT);
  console.log(`${OUT}: ${Math.round(statSync(OUT).size / 1024)} KB`);
  if (process.env.OG_KEEP) writeFileSync(process.env.OG_KEEP, await sharp(join(work, 'card.png')).resize(1200, 630).png().toBuffer());
} finally {
  rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
