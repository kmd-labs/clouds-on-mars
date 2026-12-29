/**
 * Checks for a human: landmark offsets (volcanoes held out of the fit), a crop sheet of each landmark, and
 * contact sheets (original | projection over the albedo map | same-day EXI | same-day IUVS).
 * Everything goes to scripts/.cache/vmc/sheets/, nothing is shipped.
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { CACHE, OUT, H, W } from './vmc-io.mjs';
import { RAD, RM, dot, unit, sun, observer, projector, loadElevation, loadAlbedo } from './vmc-geom.mjs';
import { LANDMARKS, KM_DEG, loadFrame, highPass, samples, correlate } from './vmc-match.mjs';
import { dayValues } from './vmc-overlap.mjs';

const DIR = path.join(CACHE, 'sheets');
const text = (w, s, size = 14, color = '#ff0') => Buffer.from(`<svg width="${w}" height="${size + 6}"><text x="3" y="${size + 1}" font-family="monospace" font-size="${size}" fill="${color}">${s}</text></svg>`);
const poseOf = i => ({ px: i.registration.centrePx[0], py: i.registration.centrePx[1], f: i.registration.focalPx, k1: i.registration.radialK1, roll: i.registration.rollDeg, mirror: false });

/** Offset (km) of the image around each landmark; volcanoes were excluded from the fit. */
function landmarkCheck(img, frame, elev, albedo) {
  const p = { utc: img.utc.slice(0, 19), lat: img.subSpacecraft.lat, lon: img.subSpacecraft.lonE, dist: img.distanceKm };
  const obs = observer(p), s = sun(p.utc), proj = projector(obs, poseOf(img));
  const reg = JSON.parse(fs.readFileSync(path.join(CACHE, `reg-${img.productId}.json`), 'utf8'));
  const hp = highPass(frame, reg.limb);
  const all = samples(p, obs, s, elev, albedo, { step: 0.2, maxE: 80, maxI: 80 });
  const out = [];
  for (const [name, lat, lon] of LANDMARKS) {
    const c = unit(lat, lon);
    const g = all.filter(q => dot(q.n, c) > Math.cos(420 / RM));
    const full = Math.PI * (420 / KM_DEG / 0.2) ** 2;
    if (g.length < 0.5 * full) continue;
    let best = [-1, 0, 0];
    for (let dy = -200; dy <= 200; dy += 20) for (let dx = -200; dx <= 200; dx += 20) {
      const v = correlate(g, hp, proj, [dy, dx]);
      if (v > best[0]) best = [v, dy, dx];
    }
    for (let y0 = best[1], x0 = best[2], dy = y0 - 15; dy <= y0 + 15; dy += 5) for (let dx = x0 - 15; dx <= x0 + 15; dx += 5) {
      const v = correlate(g, hp, proj, [dy, dx]);
      if (v > best[0]) best = [v, dy, dx];
    }
    // the sample offset that fits the image is the placement error
    const edge = Math.abs(best[1]) >= 195 || Math.abs(best[2]) >= 195;
    out.push({ name, lat, lon, corr: +best[0].toFixed(2), northKm: best[1], eastKm: best[2], km: Math.round(Math.hypot(best[1], best[2])), matched: best[0] >= 0.4 && !edge });
  }
  return out;
}

/**
 * Second independent measure, for volcano summits that stand out as a compact dark spot above the haze: the
 * centroid of the connected dark area under the darkest point within 3 deg. Null if the spot is not compact
 * or not clearly darker than its surroundings.
 */
function summitSpot(lum, lat, lon) {
  const N = 81, step = 0.1, dl = step / Math.cos(lat * RAD);
  const v = new Float32Array(N * N).fill(NaN);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) v[y * N + x] = lum(lat + (40 - y) * step, lon + (x - 40) * dl);
  let min = -1;
  for (let k = 0; k < v.length; k++) if (Math.hypot(Math.floor(k / N) - 40, (k % N) - 40) < 30 && (min < 0 || v[k] < v[min])) min = k;
  const around = [...v].filter(Number.isFinite).sort((a, b) => a - b);
  const med = around[around.length >> 1];
  if (!(med - v[min] > 0.08 * med)) return null;
  const limit = v[min] + 0.4 * (med - v[min]);
  const seen = new Set([min]), queue = [min];
  let sy = 0, sx = 0, sw = 0;
  while (queue.length) {
    const k = queue.pop(), y = Math.floor(k / N), x = k % N;
    if (y < 1 || x < 1 || y > N - 2 || x > N - 2 || seen.size > 2500) return null;
    const w = limit - v[k];
    sy += y * w; sx += x * w; sw += w;
    for (const n of [k - 1, k + 1, k - N, k + N]) if (!seen.has(n) && v[n] <= limit) { seen.add(n); queue.push(n); }
  }
  const northKm = (40 - sy / sw) * step * KM_DEG, eastKm = (sx / sw - 40) * step * KM_DEG;
  return { northKm: Math.round(northKm), eastKm: Math.round(eastKm), km: Math.round(Math.hypot(northKm, eastKm)) };
}

/** 16 x 16 degree crop around a point from an RGB(A) equirectangular raster. */
async function crop(get, lat, lon, stretch = false, size = 240, span = 16) {
  const out = Buffer.alloc(size * size * 3);
  const spanLon = span / Math.cos(lat * RAD);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const c = get(lat + span / 2 - ((y + 0.5) / size) * span, lon - spanLon / 2 + ((x + 0.5) / size) * spanLon);
    out.set(c, (y * size + x) * 3);
  }
  const m = size / 2;
  const cross = `<svg width="${size}" height="${size}"><path d="M${m} ${m - 18}v10M${m} ${m + 8}v10M${m - 18} ${m}h10M${m + 8} ${m}h10" stroke="#0ff" stroke-width="1.5"/></svg>`;
  let img = sharp(out, { raw: { width: size, height: size, channels: 3 } });
  if (stretch) img = sharp(await img.normalise({ lower: 1, upper: 99 }).png().toBuffer());
  return img.composite([{ input: Buffer.from(cross) }]).png().toBuffer();
}

async function loadMap(img) {
  const { data } = await sharp(path.join(OUT, img.map.file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { extent: e, width, height } = img.map;
  return (lat, lon) => {
    const l = ((((lon + 180) % 360) + 360) % 360) - 180;
    const x = Math.floor(((l - e.west) / (e.east - e.west)) * width), y = Math.floor(((e.north - lat) / (e.north - e.south)) * height);
    if (x < 0 || y < 0 || x >= width || y >= height) return null;
    const i = (y * width + x) * 4;
    return data[i + 3] ? [data[i], data[i + 1], data[i + 2], data[i + 3] / 255] : null;
  };
}

export default async function () {
  fs.mkdirSync(DIR, { recursive: true });
  const index = JSON.parse(fs.readFileSync(path.join(OUT, 'index.json'), 'utf8'));
  const elev = await loadElevation(), albedo = await loadAlbedo();
  const alb = (lat, lon) => {
    const x = Math.floor(((((lon + 180) % 360) + 360) % 360) / 360 * albedo.w) % albedo.w, y = Math.min(albedo.h - 1, Math.max(0, Math.floor(((90 - lat) / 180) * albedo.h)));
    return { i: y * albedo.w + x };
  };
  const smooth = await sharp(Buffer.from(albedo.fine), { raw: { width: albedo.w, height: albedo.h, channels: 1 } }).blur(5).extractChannel(0).raw().toBuffer();
  const darkAt = (lat, lon) => smooth[alb(lat, lon).i] < 92;

  const marks = [];
  const crops = [];
  const spots = [];
  for (const img of index.images) {
    const check = landmarkCheck(img, loadFrame(img.productId), elev, albedo);
    const view = await sharp(path.join(OUT, img.view.file)).removeAlpha().raw().toBuffer();
    const p = { lat: img.subSpacecraft.lat, lon: img.subSpacecraft.lonE, dist: img.distanceKm };
    const proj = projector(observer(p), poseOf(img)), q = [0, 0];
    // the frame itself, mapped around the landmark (beyond the 65 deg limit of the shipped map)
    const frameAt = (la, lo) => {
      const n = unit(la, lo), r = elev(la, lo);
      if (!proj(n[0] * r, n[1] * r, n[2] * r, q) || !(q[0] >= 0 && q[1] >= 0 && q[0] < W - 1 && q[1] < H - 1)) return [40, 0, 40];
      const i = (Math.round(q[1]) * W + Math.round(q[0])) * 3;
      return [view[i], view[i + 1], view[i + 2]];
    };
    for (const m of check) {
      if (m.name.endsWith('Mons') && m.name !== 'Alba Mons') {
        m.summitSpot = summitSpot((la, lo) => { const c = frameAt(la, lo); return c[0] === 40 && c[2] === 40 ? NaN : c[1]; }, m.lat, m.lon);
        if (m.summitSpot) spots.push({ id: img.id, name: m.name, ...m.summitSpot });
      }
      if (m.matched) marks.push({ id: img.id, ...m });
      crops.push({
        label: `${img.id} ${m.name}  ${m.matched ? m.km + ' km' : 'no match'} (r ${m.corr})`,
        a: await crop(frameAt, m.lat, m.lon, true),
        b: await crop((la, lo) => { const i = alb(la, lo).i * 3; return [albedo.rgb[i], albedo.rgb[i + 1], albedo.rgb[i + 2]]; }, m.lat, m.lon)
      });
    }
    img.landmarkCheck = check.filter(c => c.matched || c.summitSpot);
  }
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index, null, 1));
  for (const m of marks) console.log(m.id, m.name, m.km, 'km', `N${m.northKm} E${m.eastKm}`, 'r', m.corr);
  const km = marks.map(m => m.km).sort((a, b) => a - b);
  console.log(`landmarks matched: ${km.length}, median ${km[km.length >> 1]} km, 90% ${km[Math.floor(km.length * 0.9)]} km, max ${km.at(-1)} km`);
  for (const m of spots) console.log('spot', m.id, m.name, m.km, 'km', `N${m.northKm} E${m.eastKm}`);
  if (crops.length) {
    const cols = 3, cw = 488, ch = 262;
    await sharp({ create: { width: cols * cw, height: Math.ceil(crops.length / cols) * ch, channels: 3, background: '#222' } })
      .composite(crops.flatMap((c, k) => {
        const x = (k % cols) * cw, y = Math.floor(k / cols) * ch;
        return [{ input: text(cw - 8, c.label, 13), left: x, top: y }, { input: c.a, left: x, top: y + 20 }, { input: c.b, left: x + 242, top: y + 20 }];
      })).png().toFile(path.join(DIR, 'landmarks.png'));
  }

  // contact sheets
  const PW = 560, RH = 372, PER = 5;
  const rows = [];
  for (const img of index.images) {
    const map = await loadMap(img);
    const { extent: e } = img.map;
    // centre the box on the footprint
    let sx = 0, sy = 0;
    for (let lat = e.south; lat < e.north; lat += 2) for (let lon = -180; lon < 180; lon += 2) if (map(lat, lon)) { const w = Math.cos(lat * RAD); sx += w * Math.cos(lon * RAD); sy += w * Math.sin(lon * RAD); }
    const lon0 = Math.atan2(sy, sx) / RAD, spanLon = 170, spanLat = Math.max(65, e.north - e.south);
    const top = Math.min(90, e.north + 2), ph = Math.round((spanLat / spanLon) * PW * 1.4);
    const hgt = Math.min(RH - 24, ph);
    const exi = dayValues('exi', img.utc.slice(0, 10)), iuvs = dayValues('iuvs', img.utc.slice(0, 10));
    const panel = async (kind, values) => {
      const out = Buffer.alloc(PW * hgt * 3);
      for (let y = 0; y < hgt; y++) {
        const lat = top - ((y + 0.5) / hgt) * spanLat;
        for (let x = 0; x < PW; x++) {
          const lon = lon0 - spanLon / 2 + ((x + 0.5) / PW) * spanLon;
          const a = alb(lat, lon).i * 3;
          let c = [albedo.rgb[a] * 0.45, albedo.rgb[a + 1] * 0.45, albedo.rgb[a + 2] * 0.45];
          const m = map(lat, lon);
          if (kind === 'vmc' && m) c = c.map((v, k) => v * (1 - m[3]) + m[k] * m[3]);
          if (values) {
            const l = ((((lon + 180) % 360) + 360) % 360);
            const v = values[Math.min(359, Math.max(0, Math.floor((90 - lat) * 2))) * 720 + Math.floor(l * 2)];
            if (v !== 255) { const t = Math.min(1, (v * 0.005) / 0.5); c = [20 + 235 * t * t, 30 + 225 * t, 70 + 185 * Math.sqrt(t)]; }
          }
          // coastline: albedo dark/bright boundary
          const d = darkAt(lat, lon);
          if (d !== darkAt(lat, lon + spanLon / PW) || d !== darkAt(lat - spanLat / hgt, lon)) c = [255, 170, 0];
          // VMC footprint outline on the cloud index panels
          if (values && !!m !== !!map(lat, lon + spanLon / PW) | !!m !== !!map(lat - spanLat / hgt, lon)) c = [255, 0, 255];
          out.set(c.map(Math.round), (y * PW + x) * 3);
        }
      }
      const svg = LANDMARKS.map(([name, la, lo]) => {
        const x = ((((lo - lon0 + 540) % 360) - 180 + spanLon / 2) / spanLon) * PW, y = ((top - la) / spanLat) * hgt;
        return x > 0 && x < PW && y > 0 && y < hgt ? `<path d="M${x - 6} ${y}h12M${x} ${y - 6}v12" stroke="#0f0"/><text x="${x + 6}" y="${y - 3}" font-size="10" fill="#0f0" font-family="monospace">${name.split(' ')[0]}</text>` : '';
      }).join('');
      return sharp(out, { raw: { width: PW, height: hgt, channels: 3 } }).composite([{ input: Buffer.from(`<svg width="${PW}" height="${hgt}">${svg}</svg>`) }]).png().toBuffer();
    };
    const o = img.overlap;
    rows.push({
      label: `${img.utc.slice(0, 16)} Ls ${img.ls}  box lon ${Math.round(lon0)}+-85, lat ${Math.round(top - spanLat)}..${Math.round(top)}  |  res ${img.registration.residualKm}/${img.registration.heldOutKm} km  |  same day: EXI ${o.exi?.footprintShare ?? '-'}  IUVS ${o.iuvs?.footprintShare ?? '-'}`,
      panels: [await sharp(path.join(OUT, img.view.file)).resize(453, 340).png().toBuffer(), await panel('vmc'), exi ? await panel('exi', exi) : null, iuvs ? await panel('iuvs', iuvs) : null]
    });
  }
  for (let page = 0; page * PER < rows.length; page++) {
    const part = rows.slice(page * PER, page * PER + PER);
    const parts = part.flatMap((r, k) => {
      const y = k * RH;
      return [{ input: text(1600, r.label, 15), left: 0, top: y },
        ...r.panels.flatMap((b, j) => (b ? [{ input: b, left: j ? 457 + (j - 1) * (PW + 4) : 0, top: y + 24 }] : []))];
    });
    await sharp({ create: { width: 457 + 3 * (PW + 4), height: part.length * RH, channels: 3, background: '#222' } })
      .composite(parts).png().toFile(path.join(DIR, `contact-${page + 1}.png`));
  }
  console.log('sheets in', DIR);
}
