/** VMC archive access: ODE metadata, PDS3 labels, calibrated FITS (cached in scripts/.cache/vmc). */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const CACHE = path.join(ROOT, 'scripts/.cache/vmc');
export const OUT = path.join(ROOT, 'src/assets/data/vmc');
export const FROM = '2025-11-06';
export const TO = '2025-12-05';
export const W = 640;
export const H = 480;

export const readJson = f => JSON.parse(fs.readFileSync(path.join(CACHE, f), 'utf8'));
export const writeJson = (f, v) => fs.writeFileSync(path.join(CACHE, f), JSON.stringify(v));

async function fetchBuf(url) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(60000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) {
      if (i >= 2) throw new Error(`${url}: ${e.message}`);
    }
  }
}

/** Run `fn` over items, at most 4 at once. */
export async function pool(items, fn, n = 4) {
  let q = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (q < items.length) { const k = q++; await fn(items[k], k); }
  }));
}

export async function cached(name, url) {
  const f = path.join(CACHE, name);
  if (!fs.existsSync(f)) {
    fs.mkdirSync(CACHE, { recursive: true });
    const b = await fetchBuf(url);
    fs.writeFileSync(f + '.part', b);
    fs.renameSync(f + '.part', f);
  }
  return fs.readFileSync(f);
}

/** ODE metadata of every VMC calibrated product in the period, sorted by time. */
export async function listProducts() {
  const url = 'https://oderest.rsl.wustl.edu/live2/?query=product&results=mp&output=JSON&ihid=MEX&iid=VMC&pt=RDR' +
    `&minobtime=${FROM}&maxobtime=${TO}T23:59:59&limit=2000`;
  const j = JSON.parse((await cached('ode.json', url)).toString());
  return [].concat(j.ODEResults.Products.Product)
    .map(p => ({
      id: p.pdsid,
      utc: p.UTC_start_time.slice(0, 19),
      lat: +p.Sub_spacecraft_latitude,
      lon: +p.Sub_spacecraft_longitude,
      dist: +p.Central_body_distance,
      ls: +p.Solar_longitude,
      label: p.LabelURL
    }))
    .filter(p => p.utc.slice(0, 10) >= FROM && p.utc.slice(0, 10) <= TO)
    .sort((a, b) => a.utc.localeCompare(b.utc));
}

export async function exposureOf(p) {
  const s = (await cached(p.id + '.lbl', p.label)).toString('latin1');
  return +/EXPOSURE_DURATION\s*=\s*([\d.]+)/.exec(s)?.[1];
}

export const fitUrl = p => p.label.replace(/\.lbl$/i, '.fit');

/** First float cube of a calibrated FITS as an interleaved RGB Float32Array; NaN and negatives (saturated) = NaN. */
export function readFits(b) {
  let o = 0;
  while (o < b.length) {
    const h = {};
    let end = false;
    while (!end && o < b.length) {
      const s = b.toString('latin1', o, o + 2880);
      o += 2880;
      for (let k = 0; k < 2880 && !end; k += 80) {
        const c = s.slice(k, k + 80);
        if (c.trim() === 'END') end = true;
        else if (c.slice(8, 10) === '= ') h[c.slice(0, 8).trim()] = c.slice(10).split('/')[0].trim();
      }
    }
    let size = +h.NAXIS ? 1 : 0;
    for (let i = 1; i <= +h.NAXIS; i++) size *= +h['NAXIS' + i];
    if (+h.BITPIX === -32 && size === 3 * W * H) {
      if (o + size * 4 > b.length) throw new Error('truncated FITS');
      const v = new Float32Array(size);
      // FITS order is c + 3 * (y + 480 * x); returned row-major: c + 3 * (x + 640 * y)
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          for (let c = 0; c < 3; c++) {
            const u = b.readFloatBE(o + (c + 3 * (y + H * x)) * 4);
            v[c + 3 * (x + W * y)] = u >= 0 ? u : NaN;
          }
        }
      }
      return v;
    }
    o += Math.ceil((size * Math.abs(+h.BITPIX || 8)) / 8 / 2880) * 2880;
  }
  throw new Error('no calibrated cube');
}
