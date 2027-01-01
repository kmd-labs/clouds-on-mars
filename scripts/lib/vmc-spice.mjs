/** SPICE poses of every candidate frame (vmc-spice.py), cached as spice-poses.json. Needs Python with spiceypy. */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CACHE, readJson, writeJson } from './vmc-io.mjs';

export function runSpice(mode, src, dst) {
  const python = process.env.VMC_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  const script = fileURLToPath(new URL('./vmc-spice.py', import.meta.url));
  const run = spawnSync(python, [script, mode, path.join(CACHE, src), path.join(CACHE, dst), path.join(CACHE, 'spice')], { stdio: 'inherit' });
  if (run.error || run.status !== 0) {
    throw new Error(`VMC placement needs Python with numpy and spiceypy ("pip install numpy spiceypy"); set VMC_PYTHON to its path. ` +
      `"${python} ${path.basename(script)}" failed: ${run.error?.message ?? `exit ${run.status}`}. Nothing was placed.`);
  }
}

export default async function () {
  writeJson('spice-input.json', readJson('picks.json').filter(p => !p.bad).map(p => ({ id: p.id, utc: p.utc })));
  runSpice('poses', 'spice-input.json', 'spice-poses.json');
}
