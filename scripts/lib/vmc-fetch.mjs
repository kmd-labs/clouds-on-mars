/** Metadata and labels of the month, then at most two calibrated FITS per burst. */
import { listProducts, exposureOf, pool, writeJson, cached, fitUrl, readFits } from './vmc-io.mjs';

export default async function () {
  const P = await listProducts();
  if (P.some(p => !p.id)) throw new Error('ODE products without id');
  await pool(P, async p => { p.exp = await exposureOf(p); });
  writeJson('products.json', P);

  // Bursts are separated by gaps of more than 15 minutes. At most two candidates each, at 1/3 and 2/3 of the burst,
  // from the 4.5-8 ms frames (unsaturated full discs); else from the shortest exposure of 2.5 ms or more.
  const bursts = [];
  let last = 0;
  for (const p of P) {
    const t = Date.parse(p.utc + 'Z');
    if (t - last > 15 * 60e3) bursts.push([]);
    bursts.at(-1).push(p);
    last = t;
  }
  const picks = [];
  bursts.forEach((b, i) => {
    let c = b.filter(p => p.exp >= 4.5 && p.exp <= 8);
    if (!c.length) {
      const e = Math.min(...b.filter(p => p.exp >= 2.5).map(p => p.exp));
      c = b.filter(p => p.exp === e || !Number.isFinite(e));
    }
    for (const k of new Set([Math.floor(c.length / 3), Math.floor((2 * c.length) / 3)])) picks.push({ ...c[k], burst: i, n: b.length });
  });
  await pool(picks, async p => {
    try {
      readFits(await cached(p.id + '.fit', fitUrl(p)));
    } catch (e) {
      p.bad = e.message;
    }
  });
  writeJson('picks.json', picks);
  console.log(`${P.length} products, ${bursts.length} bursts, ${picks.length} candidates`);
  for (const p of picks) console.log(p.burst, p.utc, p.id, p.exp, p.n, p.lat.toFixed(0), p.lon.toFixed(0), p.dist.toFixed(0), p.bad ?? '');
}
