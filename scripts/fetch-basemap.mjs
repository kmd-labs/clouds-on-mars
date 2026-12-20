#!/usr/bin/env node
/**
 * Download the static Mars basemaps from the USGS Astrogeology WMS (public domain) as full-globe
 * equirectangular images (lon -180..180, lat 90..-90):
 *   src/assets/textures/mars/relief-<W>.jpg    HRSC/MOLA blended hillshade (greyscale)
 *   src/assets/textures/mars/topo-<W>.jpg      MOLA colourised elevation (for the "topography" basemap)
 * (The Viking MDIM21_color mosaic is not used: it has frost and clouds baked in, e.g. Hellas and
 * the caps, which would read as cloud on a cloud map.)
 * The basemaps never change, so this is not part of CI.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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

for (const w of [2048, 4096]) {
  await getMap('HRSC_MOLA_Blend_Hillshade', w, `relief-${w}.jpg`);
  await getMap('MOLA_color', w, `topo-${w}.jpg`);
}
