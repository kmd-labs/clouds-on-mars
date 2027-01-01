/**
 * The camera constants of vmc-spice.py, from surface features: patches of every candidate frame are searched for in
 * the Viking albedo mosaic around where the current constants put them; each match is a tie point (place on Mars,
 * pixel). vmc-spice.py then fits the constants and tests them by leaving one picture out. Prints the result; the
 * constants are copied into vmc-spice.py by hand. Run again after a change until they stop moving.
 */
import { CACHE, readJson, writeJson } from './vmc-io.mjs';
import { loadElevation, loadAlbedo, spiceView, unit, sun, RAD } from './vmc-geom.mjs';
import { loadFrame, highPass, samples, patchOffsets, KM_DEG } from './vmc-match.mjs';
import spice, { runSpice } from './vmc-spice.mjs';

export default async function () {
  await spice();
  const { model, poses } = readJson('spice-poses.json');
  const elev = await loadElevation(), albedo = await loadAlbedo();
  const ties = [];
  for (const p of readJson('picks.json')) {
    if (p.bad) continue;
    const v = spiceView(poses[p.id], model);
    const pts = samples(p, v.obs, sun(p.utc), elev, albedo).filter(q => q.use);
    for (const o of patchOffsets(pts, highPass(loadFrame(p.id), v.limb), v.proj)) {
      const { lat, lon, r } = o.centre, q = [0, 0];
      const at = unit(lat + o.dy / KM_DEG, lon + o.dx / KM_DEG / Math.cos(lat * RAD));
      v.proj(at[0] * r, at[1] * r, at[2] * r, q);
      ties.push({ id: p.id, utc: p.utc, P: unit(lat, lon).map(x => x * r), q, c: o.c });
    }
    console.log(p.id, p.utc, ties.filter(t => t.id === p.id).length, 'ties');
  }
  writeJson('ties.json', ties);
  runSpice('calibrate', 'ties.json', 'calibration.json');
  const c = readJson('calibration.json');
  console.log(`${c.ties} tie points, ${c.pictures} pictures`);
  for (const [k, x] of Object.entries(c.fixed)) console.log('fixed', k.padEnd(26), x.medianPx, x.p90Px, JSON.stringify(x.meanShiftPx), JSON.stringify(x.model.anglesDeg));
  for (const [k, x] of Object.entries(c.fits)) console.log('fit  ', k.padEnd(16), 'in', x.inSample.medianPx, x.inSample.p90Px, 'held out', x.heldOut.medianPx, x.heldOut.p90Px,
    JSON.stringify(x.model), 'sigma', JSON.stringify(x.formalSigma), 'loo spread', JSON.stringify(x.spreadOverLeaveOneOut));
  console.log('details in', CACHE + '/calibration.json');
}
