import { Injectable, signal } from '@angular/core';

const DIR = 'assets/data/wind/';

export type WindLevel = 'sfc' | 'cld';
/**
 * The wind toggle is shown only once the real model data (scripts/fetch-wind.mjs) are in src/assets/data/wind/.
 * Set to true after running the script; the layer code is complete.
 */
export const WIND_LAYER_READY = false;

export const WIND_LEVELS: WindLevel[] = ['sfc', 'cld'];

export interface WindIndex {
  /** Grid nodes: lon = lon0 + i * step (i < nLon, wraps), lat = lat0 + j * step (j < nLat). */
  grid: { nLon: number; nLat: number; lon0: number; lat0: number; step: number };
  /** Ls bins: bin b is centred on ls0 + b * lsStep (wraps at 360). */
  bins: { n: number; ls0: number; lsStep: number };
  /** Per level: m/s per int8 step, and the speed (m/s) at the top of the colour scale. */
  levels: Record<WindLevel, { scale: number; vmax: number }>;
  /** Layout of wind.bin: [bin][level][u, v][lat][lon], int8. */
  order: string;
}

/** gunzip unless the server already inflated it (same rule as the other data services). */
export async function fetchBytes(url: string): Promise<Uint8Array> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  const raw = new Uint8Array(await r.arrayBuffer());
  if (raw[0] !== 0x1f || raw[1] !== 0x8b) return raw;
  const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * Modelled seasonal winds (NASA Ames Mars climate model, sol-mean, see scripts/fetch-wind.mjs), loaded the first
 * time the wind layer is switched on. Nothing here is measured: it is the model's typical wind for each season.
 */
@Injectable({ providedIn: 'root' })
export class WindService {
  readonly status = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');
  readonly index = signal<WindIndex | null>(null);
  private bytes: Int8Array | null = null;
  private loading: Promise<void> | null = null;

  ensure(): Promise<void> {
    if (this.bytes) return Promise.resolve();
    if (!this.loading) {
      this.status.set('loading');
      this.loading = Promise.all([fetch(`${DIR}index.json`).then(r => (r.ok ? (r.json() as Promise<WindIndex>) : Promise.reject(new Error('index')))), fetchBytes(`${DIR}wind.bin.gz`)])
        .then(([idx, bytes]) => {
          const g = idx.grid;
          if (bytes.length !== idx.bins.n * 2 * 2 * g.nLon * g.nLat) throw new Error('wind.bin has an unexpected size');
          this.bytes = new Int8Array(bytes.buffer, bytes.byteOffset, bytes.length);
          this.index.set(idx);
          this.status.set('ready');
        })
        .catch(e => {
          console.warn('Could not load the wind model', e);
          this.loading = null;
          this.status.set('error');
        });
    }
    return this.loading;
  }

  /** Wind (m/s, east and north) for a level at solar longitude `ls`: the two nearest Ls bins, blended. */
  fill(level: WindLevel, ls: number, u: Float32Array, v: Float32Array): boolean {
    const idx = this.index();
    const data = this.bytes;
    if (!idx || !data) return false;
    const { nLon, nLat } = idx.grid;
    const n = nLon * nLat;
    const { n: nb, ls0, lsStep } = idx.bins;
    const f = (((ls - ls0) / lsStep) % nb + nb) % nb;
    const b0 = Math.floor(f) % nb;
    const b1 = (b0 + 1) % nb;
    const w = f - Math.floor(f);
    const li = level === 'sfc' ? 0 : 1;
    const sc = idx.levels[level].scale;
    const at = (b: number, comp: number) => ((b * 2 + li) * 2 + comp) * n;
    const o0u = at(b0, 0), o1u = at(b1, 0), o0v = at(b0, 1), o1v = at(b1, 1);
    for (let k = 0; k < n; k++) {
      u[k] = (data[o0u + k] * (1 - w) + data[o1u + k] * w) * sc;
      v[k] = (data[o0v + k] * (1 - w) + data[o1v + k] * w) * sc;
    }
    return true;
  }
}
