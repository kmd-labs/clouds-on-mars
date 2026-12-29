/** One MARCI day prepared for the detectors: surface template removed, smoothed (F) and band-passed (HP). */
import { boxMean } from './shapes-grid.mjs';
import { readMarci, usableMask } from './shapes-marci.mjs';

export function marciFields(file, template) {
  const day = readMarci(file);
  const { g, tau } = day;
  const ok = usableMask(g, day.obs, day.cap);
  const F0 = new Float32Array(g.n);
  for (let i = 0; i < g.n; i++) if (ok[i]) F0[i] = tau[i] - template[i];
  const F = boxMean(g, F0, ok, 9).mean;
  const bg = boxMean(g, F0, ok, 110).mean;
  const HP = new Float32Array(g.n);
  for (let i = 0; i < g.n; i++) HP[i] = ok[i] ? F[i] - bg[i] : 0;
  return { ...day, ok, F, HP, template };
}

