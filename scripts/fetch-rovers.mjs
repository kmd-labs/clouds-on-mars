#!/usr/bin/env node
/**
 * Snapshot the active rovers' positions and traverses from NASA's public MMGIS map layers
 * (https://mars.nasa.gov/mmgis-maps/<MISSION>/Layers/json/...) into src/assets/data/rovers.json.
 * Runs daily in CI; the page itself never calls NASA, so it keeps working if MMGIS is down.
 *
 * Output: { generated, rovers: [{ id, name, lat, lon, sol, distKm, updated, track: [[lon, lat], ...] }] }
 * Tracks are thinned to points at least MIN_STEP_DEG apart (~6 m) and rounded to 6 decimals.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'src/assets/data/rovers.json');
const BASE = 'https://mars.nasa.gov/mmgis-maps';
const MIN_STEP_DEG = 0.0001;

const ROVERS = [
  { id: 'perseverance', name: 'Perseverance', mission: 'M20' },
  { id: 'curiosity', name: 'Curiosity', mission: 'MSL' }
];

async function getJson(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'mars-clouds-pipeline' } });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.json();
}

const round = v => Math.round(v * 1e6) / 1e6;
const previous = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : { rovers: [] };
const rovers = [];

for (const rv of ROVERS) {
  try {
    const [traverse, waypoints] = await Promise.all([
      getJson(`${BASE}/${rv.mission}/Layers/json/${rv.mission}_traverse.json`),
      getJson(`${BASE}/${rv.mission}/Layers/json/${rv.mission}_waypoints.json`)
    ]);
    const segments = traverse.features
      .filter(f => f.geometry?.type === 'LineString')
      .sort((a, b) => (a.properties.sol ?? 0) - (b.properties.sol ?? 0));
    const track = [];
    for (const seg of segments) {
      for (const [lon, lat] of seg.geometry.coordinates) {
        const last = track[track.length - 1];
        if (!last || Math.hypot(lon - last[0], lat - last[1]) >= MIN_STEP_DEG) track.push([round(lon), round(lat)]);
      }
    }
    const wp = waypoints.features
      .filter(f => f.geometry?.type === 'Point')
      .sort((a, b) => (a.properties.sol ?? 0) - (b.properties.sol ?? 0));
    const cur = wp[wp.length - 1].properties;
    rovers.push({
      id: rv.id,
      name: rv.name,
      lat: round(cur.lat),
      lon: round(cur.lon),
      sol: cur.sol,
      distKm: cur.dist_km ?? +(cur.dist_total_m / 1000).toFixed(2),
      updated: new Date().toISOString(),
      track
    });
    console.log(`${rv.name}: sol ${cur.sol}, ${track.length} track points, ${cur.lat.toFixed(4)}, ${cur.lon.toFixed(4)}`);
  } catch (e) {
    // Keep yesterday's snapshot for this rover rather than dropping it from the map
    const old = previous.rovers.find(r => r.id === rv.id);
    console.warn(`${rv.name}: ${e.message}${old ? ' (keeping previous snapshot)' : ''}`);
    if (old) rovers.push(old);
  }
}

if (!rovers.length) throw new Error('no rover data');
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ generated: new Date().toISOString(), source: `${BASE}/`, rovers }));
console.log(`wrote ${path.relative(ROOT, OUT)} (${(fs.statSync(OUT).size / 1e3).toFixed(0)} kB)`);
