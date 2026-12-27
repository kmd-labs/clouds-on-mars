#!/usr/bin/env node
/**
 * Download the static Mars basemaps from the USGS Astrogeology WMS (public domain) as full-globe
 * equirectangular images (lon -180..180, lat 90..-90):
 *   src/assets/textures/mars/relief-<W>.jpg    HRSC/MOLA blended hillshade (greyscale)
 *   src/assets/textures/mars/topo-<W>.jpg      MOLA colourised elevation (for the "topography" basemap)
 * and the numeric MOLA elevation grid (MEGDR 4 px/degree, NASA PDS, public domain;
 * doi:10.1029/2000JE001364) that the "briefing" planet style draws its contour lines from:
 *   src/assets/textures/mars/mola-1440.png     1440 x 720; metres = (R * 256 + G) * 10 - 10000
 * (The Viking MDIM21_color mosaic is not used: it has frost and clouds baked in, e.g. Hellas and
 * the caps, which would read as cloud on a cloud map.)
 * The basemaps never change, so this is not part of CI.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'src/assets/textures/mars');
const WMS = 'https://planetarymaps.usgs.gov/cgi-bin/mapserv?map=/maps/mars/mars_simp_cyl.map';
fs.mkdirSync(OUT, { recursive: true });

async function getMap(layer, w, file) {
  const url =
    `${WMS}&SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=${layer}&STYLES=&SRS=EPSG:4326` +
    `&BBOX=-180,-90,180,90&WIDTH=${w}&HEIGHT=${w / 2}&FORMAT=image/jpeg`;
  const r = await fetch(url);
  const type = r.headers.get('content-type') || '';
  if (!r.ok || !type.startsWith('image/')) throw new Error(`${layer}: HTTP ${r.status} ${type} ${await r.text()}`);
  const buf = Buffer.from(await r.arrayBuffer());
  fs.writeFileSync(path.join(OUT, file), buf);
  console.log(`${file}: ${(buf.length / 1e6).toFixed(2)} MB`);
}

// `--elevation` fetches the numeric grid only
for (const w of process.argv.includes('--elevation') ? [] : [2048, 4096]) {
  await getMap('HRSC_MOLA_Blend_Hillshade', w, `relief-${w}.jpg`);
  await getMap('MOLA_color', w, `topo-${w}.jpg`);
}

/** Numeric elevation: big-endian int16 metres above the areoid, north row first, west edge at 0° E. */
const MEGDR = 'https://pds-geosciences.wustl.edu/mgs/mgs-m-mola-5-megdr-l3-v1/mgsl_300x/meg004/megt90n000cb.img';
async function getElevation() {
  const W = 1440;
  const H = 720;
  const r = await fetch(MEGDR);
  if (!r.ok) throw new Error(`MEGDR: HTTP ${r.status}`);
  const src = Buffer.from(await r.arrayBuffer());
  if (src.length !== W * H * 2) throw new Error(`MEGDR: unexpected size ${src.length}`);
  // Two 8-bit channels (a browser cannot read a 16-bit PNG), rolled so the west edge is at 180° W like the basemaps
  const out = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const metres = src.readInt16BE((y * W + ((x + W / 2) % W)) * 2);
      const q = Math.round((metres + 10000) / 10);
      const i = (y * W + x) * 3;
      out[i] = q >> 8;
      out[i + 1] = q & 255;
    }
  }
  const png = await sharp(out, { raw: { width: W, height: H, channels: 3 } }).png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer();
  fs.writeFileSync(path.join(OUT, 'mola-1440.png'), png);
  console.log(`mola-1440.png: ${(png.length / 1e6).toFixed(2)} MB`);
}
await getElevation();
