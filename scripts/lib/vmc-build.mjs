/** Pick one verified frame per burst and write the shipped files with index.json. */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { OUT, CACHE, W, H, readJson, fitUrl } from './vmc-io.mjs';
import { RM, RAD, unit, loadElevation } from './vmc-geom.mjs';
import { cleanFrame, viewImage, projectFrame, PPD, MAX_EMISSION, MAX_INCIDENCE, WIDE_EMISSION, HAZE, VEIL, HAZE_FROM, HAZE_TO } from './vmc-project.mjs';
import { SETS, dayValues, overlapShare, nearestExi } from './vmc-overlap.mjs';

export const MAX_RESIDUAL_KM = 100;

/** Why a registration cannot be trusted to MAX_RESIDUAL_KM, or null. */
function rejection(r) {
  if (r.fail) return r.fail;
  if (r.heldPatches < 5 || r.patches < 4) return 'too few surface patches to verify the placement';
  if (!(r.residualKm <= MAX_RESIDUAL_KM && r.heldOutKm <= MAX_RESIDUAL_KM)) return 'residual above 100 km';
  if (r.pose.mirror || r.rivalRatio < 1.3) return 'roll is ambiguous';
  return null;
}

/** Area-weighted middle of the footprint: where the app turns the globe or map to. */
function centreOf(alpha) {
  const W2 = 360 * PPD;
  let x = 0, y = 0, z = 0;
  for (let k = 0; k < alpha.length; k++) {
    if (!alpha[k]) continue;
    const lat = 90 - (Math.floor(k / W2) + 0.5) / PPD, lon = -180 + ((k % W2) + 0.5) / PPD;
    const n = unit(lat, lon), w = alpha[k] * Math.cos(lat * RAD);
    x += n[0] * w; y += n[1] * w; z += n[2] * w;
  }
  return { lat: Math.round(Math.atan2(z, Math.hypot(x, y)) / RAD), lon: Math.round(Math.atan2(y, x) / RAD) };
}

export default async function () {
  const elev = await loadElevation();
  const bursts = new Map();
  for (const p of readJson('picks.json')) {
    const r = p.bad ? { fail: 'truncated or unreadable file' } : JSON.parse(fs.readFileSync(path.join(CACHE, `reg-${p.id}.json`), 'utf8'));
    (bursts.get(p.burst) ?? bursts.set(p.burst, []).get(p.burst)).push({ p, r, why: rejection(r) });
  }
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const images = [], dropped = [];
  for (const list of bursts.values()) {
    const ok = list.filter(x => !x.why).sort((a, b) => a.r.heldOutKm - b.r.heldOutKm || b.r.corr - a.r.corr);
    if (!ok.length) {
      dropped.push({ utc: list[0].p.utc, framesInBurst: list[0].p.n, tried: list.map(x => ({ id: x.p.id, exposureMs: x.p.exp, reason: x.why })) });
      continue;
    }
    const { p, r } = ok[0];
    const { v, saturated } = cleanFrame(p, r);
    const id = p.utc.slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
    await sharp(viewImage(v), { raw: { width: W, height: H, channels: 3 } }).webp({ quality: 82 }).toFile(path.join(OUT, `${id}-view.webp`));
    const maxEmission = WIDE_EMISSION[id] ?? MAX_EMISSION;
    const m = projectFrame(p, r, v, elev, maxEmission);
    await sharp(m.data, { raw: { width: m.width, height: m.height, channels: 4 } }).webp({ quality: 80, alphaQuality: 80 }).toFile(path.join(OUT, `${id}-map.webp`));
    const date = p.utc.slice(0, 10);
    const overlap = {};
    for (const s of Object.keys(SETS)) {
      const values = dayValues(s, date);
      overlap[s] = values ? { sameDayDayComposite: true, footprintShare: overlapShare(values, m.alpha) } : null;
    }
    images.push({
      id,
      productId: p.id,
      utc: p.utc + 'Z',
      ls: p.ls,
      subSpacecraft: { lat: p.lat, lonE: p.lon },
      distanceKm: p.dist,
      kmPerPixelNadir: +((p.dist - RM) / r.pose.f).toFixed(1),
      exposureMs: p.exp,
      saturatedShare: +saturated.toFixed(4),
      view: { file: `${id}-view.webp`, width: W, height: H },
      map: { file: `${id}-map.webp`, width: m.width, height: m.height, extent: m.extent, centre: centreOf(m.alpha), maxEmissionDeg: maxEmission },
      registration: {
        centrePx: [+r.pose.px.toFixed(1), +r.pose.py.toFixed(1)],
        focalPx: +r.pose.f.toFixed(1),
        radialK1: +r.pose.k1.toFixed(4),
        rollDeg: +r.pose.roll.toFixed(2),
        limbRadiusPx: +r.limb.r.toFixed(1),
        residualKm: Math.round(r.residualKm),
        heldOutKm: Math.round(r.heldOutKm),
        heldOutP90Km: Math.round(r.heldOutP90Km),
        patches: r.patches,
        heldOutPatches: r.heldPatches
      },
      overlap,
      nearestExiImage: nearestExi(p.utc),
      sourceUrl: fitUrl(p),
      labelUrl: p.label
    });
    console.log(id, p.exp, r.residualKm.toFixed(0), r.heldOutKm.toFixed(0), r.heldOutP90Km.toFixed(0), JSON.stringify(m.extent), overlap.exi?.footprintShare, overlap.iuvs?.footprintShare, images.at(-1).nearestExiImage?.minutesFromVmc);
  }
  const index = {
    title: 'Mars Express VMC, 6 November to 5 December 2025',
    credit: 'ESA, A. Sanchez-Lavega',
    license: 'CC BY-NC 3.0 IGO',
    generated: new Date().toISOString(),
    projection: {
      type: 'equirectangular, north up, longitude east -180..180, planetocentric latitude',
      pixelsPerDegree: PPD,
      maxEmissionDeg: MAX_EMISSION,
      maxIncidenceDeg: MAX_INCIDENCE,
      illumination: 'multiplied by sqrt(cos45 / cos incidence), clamped 0.8..1.8',
      limbHaze: `v = (v - h) / (1 - h) on values as a share of the image's peak; h = ${HAZE} x ${VEIL} x a smooth step from ${HAZE_FROM} to ${HAZE_TO} deg emission`
    },
    notes: [
      'EXI and IUVS values are day composites: overlap is "same day", not simultaneous.',
      'Placement is solved from the limb and surface markings (the archive labels give no camera pointing or roll).',
      'Residuals are medians of surface patch offsets searched in 10 km steps (image pixel: about 11 km).',
      'landmarkCheck: offsets at landmarks held out of the fit (km: patch match; summitSpot: dark volcano summit).',
      'maxEmissionDeg is the default; images[].map.maxEmissionDeg is the limit of each map. A wider limit is used only where it adds a readable cloud; placement is less exact in that strip.',
      'Residuals refer to the surface. A cloud at altitude h seen at emission angle e is displaced by about h tan(e).'
    ],
    images,
    dropped
  };
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index, null, 1));
  console.log(`${images.length} images, ${dropped.length} bursts dropped`);
}
