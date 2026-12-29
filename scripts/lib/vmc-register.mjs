/** Register every usable candidate frame; 4 worker processes. */
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import { CACHE, readJson, writeJson } from './vmc-io.mjs';
import { loadElevation, loadAlbedo } from './vmc-geom.mjs';

const regFile = id => `reg-${id}.json`;

export default async function () {
  await loadAlbedo();
  const todo = readJson('picks.json').filter(p => !p.bad && !fs.existsSync(path.join(CACHE, regFile(p.id))));
  let q = 0;
  await Promise.all(Array.from({ length: 4 }, () => new Promise((resolve, reject) => {
    const child = fork(fileURLToPath(import.meta.url), ['--worker']);
    const next = () => (q < todo.length ? child.send(todo[q++]) : child.disconnect());
    child.on('message', m => { console.log(m); next(); });
    child.on('exit', code => (code ? reject(new Error(`worker exit ${code}`)) : resolve()));
    next();
  })));
}

if (process.argv.includes('--worker')) {
  const { register } = await import('./vmc-match.mjs');
  const elev = await loadElevation(), albedo = await loadAlbedo();
  process.on('message', p => {
    const r = register(p, elev, albedo);
    writeJson(regFile(p.id), r);
    process.send(r.fail ? `${p.utc} ${p.exp} ${r.fail}` :
      `${p.utc} ${p.exp} roll ${r.pose.roll.toFixed(1)} illum ${r.illumRoll} m${+r.pose.mirror} c(${r.pose.px.toFixed(1)},${r.pose.py.toFixed(1)}) limbd(${(r.pose.px - r.limb.px).toFixed(1)},${(r.pose.py - r.limb.py).toFixed(1)}) f${r.pose.f.toFixed(0)} k${r.pose.k1.toFixed(3)} corr ${r.corr.toFixed(3)} rival ${r.rivalRatio.toFixed(2)} res ${r.residualKm}/${r.patches} held ${r.heldOutKm}/${r.heldPatches}`);
  });
}
