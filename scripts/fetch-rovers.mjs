#!/usr/bin/env node
/**
 * Snapshot the active rovers' positions and traverses from NASA's public MMGIS map layers
 * (https://mars.nasa.gov/mmgis-maps/<MISSION>/Layers/json/...) into src/assets/data/rovers.json.
 * Runs daily in CI; the page itself never calls NASA, so it keeps working if MMGIS is down.
 *
 * Also the 3 latest raw images, from 3 different cameras (scenic cameras first), from the public raw-image
 * feeds (Perseverance: mars.nasa.gov/rss/api raw_images; Curiosity: mars.nasa.gov/api/v1/raw_image_items).
 * The page hot-links the images from mars.nasa.gov; only their URLs are stored here.
 *
 * For Curiosity also the latest sol of its weather station (lib/rems.mjs). Perseverance's public weather feed
 * ends in April 2024, so it has none.
 *
 * Output: { generated, rovers: [{ id, name, lat, lon, sol, distKm, updated, track: [[lon, lat], ...],
 *   photos: [{ url, thumb, camera, sol, date, link }],
 *   weather?: { date, sol, minC, maxC, pressurePa, sunrise, sunset } }] }
 * Tracks are thinned to points at least MIN_STEP_DEG apart (~6 m) and rounded to 6 decimals.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { curiosityWeather } from './lib/rems.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'src/assets/data/rovers.json');
const BASE = 'https://mars.nasa.gov/mmgis-maps';
const MIN_STEP_DEG = 0.0001;

const ROVERS = [
  { id: 'perseverance', name: 'Perseverance', mission: 'M20' },
  { id: 'curiosity', name: 'Curiosity', mission: 'MSL' }
];
const PHOTOS = 3;

/** Camera code -> display name, in order of preference (landscapes before close-ups). */
const CAMERAS = {
  perseverance: [
    ['MCZ_LEFT', 'Mastcam-Z'], ['MCZ_RIGHT', 'Mastcam-Z'], ['NAVCAM_LEFT', 'Navcam'], ['NAVCAM_RIGHT', 'Navcam'],
    ['FRONT_HAZCAM_LEFT_A', 'Front Hazcam'], ['FRONT_HAZCAM_RIGHT_A', 'Front Hazcam'], ['REAR_HAZCAM_LEFT', 'Rear Hazcam'],
    ['SKYCAM', 'MEDA SkyCam'], ['SUPERCAM_RMI', 'SuperCam RMI'], ['SHERLOC_WATSON', 'SHERLOC WATSON'], ['CACHECAM', 'CacheCam']
  ],
  curiosity: [
    ['MAST_LEFT', 'Mastcam'], ['MAST_RIGHT', 'Mastcam'], ['NAV_LEFT_B', 'Navcam'], ['NAV_RIGHT_B', 'Navcam'],
    ['FHAZ_LEFT_B', 'Front Hazcam'], ['FHAZ_RIGHT_B', 'Front Hazcam'], ['RHAZ_LEFT_B', 'Rear Hazcam'],
    ['MAHLI', 'MAHLI'], ['CHEMCAM_RMI', 'ChemCam RMI'], ['MARDI', 'MARDI']
  ]
};

/** Newest image per camera family, best families first, at most PHOTOS, distinct display names. */
function pickPhotos(roverId, images) {
  const order = CAMERAS[roverId];
  const out = [];
  const usedNames = new Set();
  for (const [code, name] of order) {
    if (out.length >= PHOTOS || usedNames.has(name)) continue;
    const im = images.filter(i => i.camera === code).sort((a, b) => b.date.localeCompare(a.date))[0];
    if (!im) continue;
    usedNames.add(name);
    out.push({ ...im, camera: name });
  }
  return out;
}

async function latestPhotos(roverId) {
  if (roverId === 'perseverance') {
    const j = await getJson('https://mars.nasa.gov/rss/api/?feed=raw_images&category=mars2020&feedtype=json&num=100&page=0&order=sol+desc&extended=sample_type::full,');
    return pickPhotos(
      roverId,
      j.images.map(im => ({
        url: im.image_files.large ?? im.image_files.medium,
        thumb: im.image_files.small ?? im.image_files.medium,
        camera: im.camera.instrument,
        sol: im.sol,
        date: im.date_taken_utc,
        link: im.link ?? `https://mars.nasa.gov/mars2020/multimedia/raw-images/${im.imageid}`
      }))
    );
  }
  const j = await getJson('https://mars.nasa.gov/api/v1/raw_image_items/?order=sol%20desc&per_page=100&page=0&condition_1=msl:mission');
  return pickPhotos(
    roverId,
    j.items
      .filter(it => !it.is_thumbnail)
      .map(it => ({
        url: it.https_url ?? it.url,
        thumb: it.https_url ?? it.url,
        camera: it.instrument,
        sol: it.sol,
        date: it.date_taken,
        link: it.link ? `https://mars.nasa.gov${it.link}` : it.https_url
      }))
  );
}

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
    let photos = [];
    try {
      photos = await latestPhotos(rv.id);
    } catch (e) {
      console.warn(`  ${rv.name} photos: ${e.message}`);
      photos = previous.rovers.find(r => r.id === rv.id)?.photos ?? [];
    }
    const weather = rv.id === 'curiosity' ? await curiosityWeather(previous.rovers.find(r => r.id === rv.id)?.weather) : undefined;
    rovers.push({
      id: rv.id,
      name: rv.name,
      lat: round(cur.lat),
      lon: round(cur.lon),
      sol: cur.sol,
      distKm: cur.dist_km ?? +(cur.dist_total_m / 1000).toFixed(2),
      updated: new Date().toISOString(),
      track,
      photos,
      weather
    });
    console.log(`${rv.name}: sol ${cur.sol}, ${track.length} track points, ${photos.length} photos (${photos.map(p => p.camera).join(', ')})`);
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
