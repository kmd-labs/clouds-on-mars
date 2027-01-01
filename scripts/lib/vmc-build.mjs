/** Pick one verified frame per burst and write the shipped files with index.json. */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { OUT, CACHE, W, H, readJson, fitUrl } from './vmc-io.mjs';
import { RM, RAD, unit, loadElevation, loadAlbedo, spiceView } from './vmc-geom.mjs';
import { check, rejection } from './vmc-check.mjs';
import { cleanFrame, viewImage, projectFrame, PPD, MAX_EMISSION, MAX_INCIDENCE, WIDE_EMISSION, HAZE, VEIL, HAZE_FROM, HAZE_TO } from './vmc-project.mjs';
import { SETS, dayValues, overlapShare, nearestExi } from './vmc-overlap.mjs';

/** Whether the older solution from the picture alone (reg-<id>.json) passed its own tests, so it can be compared. */
function solved(id) {
  const file = path.join(CACHE, `reg-${id}.json`);
  if (!fs.existsSync(file)) return false;
  const r = JSON.parse(fs.readFileSync(file, 'utf8'));
  return !r.fail && r.patches >= 4 && r.heldPatches >= 5 && r.residualKm <= 100 && r.heldOutKm <= 100 && !r.pose.mirror && r.rivalRatio >= 1.3;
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
  const elev = await loadElevation(), albedo = await loadAlbedo();
  const { model, kernels, poses } = readJson('spice-poses.json');
  const bursts = new Map();
  for (const p of readJson('picks.json')) {
    const view = p.bad ? null : spiceView(poses[p.id], model);
    const c = view && check(p, view, elev, albedo);
    (bursts.get(p.burst) ?? bursts.set(p.burst, []).get(p.burst)).push({ p, view, c, why: c ? rejection(c) : 'truncated or unreadable file' });
  }
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const images = [], dropped = [];
  for (const list of bursts.values()) {
    // one picture per burst: one with surface markings to check against if there is one, then the best match
    const ok = list.filter(x => !x.why).sort((a, b) => (b.c.patches >= 4) - (a.c.patches >= 4) || b.c.corr - a.c.corr);
    if (!ok.length) {
      dropped.push({ utc: list[0].p.utc, framesInBurst: list[0].p.n, tried: list.map(x => ({ id: x.p.id, exposureMs: x.p.exp, reason: x.why })) });
      continue;
    }
    const { p, view, c } = ok[0];
    const { v, saturated } = cleanFrame(p, view);
    const id = p.utc.slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
    await sharp(viewImage(v), { raw: { width: W, height: H, channels: 3 } }).webp({ quality: 92, smartSubsample: true, effort: 6 }).toFile(path.join(OUT, `${id}-view.webp`));
    const maxEmission = WIDE_EMISSION[id] ?? MAX_EMISSION;
    const m = projectFrame(p, view, v, elev, { maxEmission });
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
      kmPerPixelNadir: +((view.dist - RM) / view.f).toFixed(1),
      exposureMs: p.exp,
      saturatedShare: +saturated.toFixed(4),
      view: { file: `${id}-view.webp`, width: W, height: H },
      map: { file: `${id}-map.webp`, width: m.width, height: m.height, extent: m.extent, centre: centreOf(m.alpha), maxEmissionDeg: maxEmission },
      registration: {
        // surface patches of this picture against the albedo mosaic (null: fewer than 3 to go by)
        residualKm: c.patches >= 3 ? Math.round(c.residualKm) : null,
        residualP90Km: c.patches >= 3 ? Math.round(c.residualP90Km) : null,
        patches: c.patches,
        // the planet's edge in the picture against the predicted limb (outwards positive)
        limbOffsetKm: c.limbPoints >= 60 ? Math.round((c.limbOffsetPx * Math.sqrt(view.dist ** 2 - RM ** 2)) / view.f) : null,
        limbPoints: c.limbPoints,
        // distance to the earlier solution from the picture itself, where that one passed its tests
        matcherDifferenceKm: solved(p.id) && c.matcherKm !== null ? Math.round(c.matcherKm) : null
      },
      overlap,
      nearestExiImage: nearestExi(p.utc),
      sourceUrl: fitUrl(p),
      labelUrl: p.label
    });
    console.log(id, p.exp, c.patches, c.residualKm?.toFixed(0), c.limbOffsetPx?.toFixed(1), JSON.stringify(m.extent), overlap.exi?.footprintShare, overlap.iuvs?.footprintShare, images.at(-1).nearestExiImage?.minutesFromVmc);
  }
  const index = {
    title: 'Mars Express VMC, 6 November to 5 December 2025',
    credit: 'ESA, A. Sanchez-Lavega',
    license: 'CC BY-NC 3.0 IGO',
    generated: new Date().toISOString(),
    camera: {
      ...model,
      note: 'pinhole; anglesDeg: rotation about the picture right, down and view axes on top of the SPICE frame MEX_VMC; timeShiftS added to the label time (scripts/lib/vmc-spice.py)',
      kernels
    },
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
      'Placement: ESA SPICE kernels (orbit, attitude, camera frame; DOI 10.5270/esa-trn5vp1). Three mounting angles of the camera were measured once for all pictures from surface features.',
      'residualKm: median offset of surface patches from the Viking albedo mosaic, per picture; wrong matches on haze and cloud raise it. limbOffsetKm: predicted against seen planet edge.',
      'landmarkCheck: offsets at landmarks held out of the calibration (km: patch match; summitSpot: dark volcano summit).',
      'maxEmissionDeg is the default; images[].map.maxEmissionDeg is the limit of each map. A wider limit is used only where it adds a readable cloud; placement is less exact in that strip.',
      'Residuals refer to the surface. A cloud at altitude h seen at emission angle e is displaced by about h tan(e).'
    ],
    images,
    dropped
  };
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index, null, 1));
  console.log(`${images.length} images, ${dropped.length} bursts dropped`);
}
