/** Worker of scripts/build-shapes.mjs: surface-template partial sums, or detection on one MARCI day. */
import fs from 'node:fs';
import { parentPort } from 'node:worker_threads';
import { MARCI_W, detailOf, readMarci } from './shapes-marci.mjs';
import { marciFields } from './shapes-day.mjs';
import { DISK_PARAMS, STREAK_PARAMS, contains, scan, suppress } from './shapes-detect.mjs';
import { detectWaves } from './shapes-waves.mjs';
import { analysable, covered } from './shapes-occurrence.mjs';

let template = null;

function templateJob({ files, lsFrom, lsTo }) {
  const n = (MARCI_W * MARCI_W) / 2;
  const sum = new Float32Array(n);
  const cnt = new Uint16Array(n);
  let used = 0;
  for (const f of files) {
    const day = readMarci(f);
    if (!(day.ls >= lsFrom && day.ls <= lsTo)) continue;
    used++;
    const { d, ok } = detailOf(day);
    for (let i = 0; i < n; i++) if (ok[i]) { sum[i] += d[i]; cnt[i]++; }
  }
  return { sum, cnt, used };
}

function dayJob({ file, templateFile, streaks }) {
  if (!template) {
    const b = fs.readFileSync(templateFile);
    template = new Float32Array(b.buffer, b.byteOffset, b.length / 4);
  }
  const day = marciFields(file, template);
  const { g, ok, ls, date, my } = day;
  const waves = detectWaves(day);
  // A bright part of a wave train is not a disk cloud
  const disks = scan(g, day.F, ok, 'disk', DISK_PARAMS).filter(d => !waves?.some(w => contains(w, d)));
  const out = {
    file, date, ls, my, disks, waves,
    can: { disk: analysable(g, ok, 200, 0.85), wave: waves ? analysable(g, ok, 120, 0.97, 30) : null }
  };
  out.inside = { disk: covered(disks), wave: waves ? covered(waves) : null };
  if (streaks) out.streaks = suppress(scan(g, day.HP, ok, 'streak', STREAK_PARAMS, day.F).concat(scan(g, day.F, ok, 'streak', { ...STREAK_PARAMS, levelFrom: 0.07, levelTo: 0.6, levelRatio: 1.15 })));
  return out;
}

parentPort.on('message', job => parentPort.postMessage(job.kind === 'template' ? templateJob(job) : dayJob(job)));
