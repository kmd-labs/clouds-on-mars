import { Injectable, computed, inject, signal } from '@angular/core';
import { MarsStateService } from './mars-state.service';

const DIR = 'assets/data/wind-openmars/';

export type WindLevel = 'sfc' | 'cld';
/** Off: the wind layer, its texts, its source and its references disappear from the app. */
export const WIND_LAYER_READY: boolean = true;

export const WIND_LEVELS: WindLevel[] = ['sfc', 'cld'];

/** First and last day with a wind field: the 2025 datasets (the span of scripts/fetch-openmars-wind.mjs). */
export const WIND_FROM = '2025-10-01';
export const WIND_TO = '2025-12-25';

export type WindBlock = 'baseline' | 'period';

export interface WindIndex {
  /** Grid nodes: lon = lon0 + i * step (i < nLon, wraps), lat = lat0 + j * step (j < nLat). */
  grid: { nLon: number; nLat: number; lon0: number; lat0: number; step: number };
  /** Per level: m/s per int8 step, and the speed (m/s) at the top of the colour scale. */
  levels: Record<WindLevel, { scale: number; vmax: number }>;
  /** Consecutive UTC days, `chunk` of them per file: [day][level][u, v][lat][lon], int8. */
  days: { date: string }[];
  chunk: number;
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
 * Winds of the OpenMARS reanalysis at the season of the shown day, in another year (Mars Year 33; see
 * scripts/fetch-openmars-wind.mjs): not a measurement of that day. The index is loaded when the layer is first
 * switched on, then one small file per 8 days as they are needed.
 */
@Injectable({ providedIn: 'root' })
export class WindService {
  private readonly state = inject(MarsStateService);

  readonly status = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');
  readonly index = signal<WindIndex | null>(null);
  /** Counts the files that have arrived: whoever draws the field reads it to try again. */
  readonly arrived = signal(0);
  private readonly chunks = new Map<number, Int8Array>();
  private readonly pending = new Set<number>();

  /** Why the layer cannot act on what is on screen. */
  readonly blocked = computed<WindBlock | null>(() => {
    if (this.state.baselineOn()) return 'baseline';
    const day = this.state.frame()?.date.slice(0, 10);
    return day && (day < WIND_FROM || day > WIND_TO) ? 'period' : null;
  });

  async ensure(): Promise<void> {
    if (this.status() === 'loading' || this.status() === 'ready') return;
    this.status.set('loading');
    try {
      if (!this.index()) {
        const r = await fetch(`${DIR}index.json`);
        if (!r.ok) throw new Error(`index.json: HTTP ${r.status}`);
        this.index.set((await r.json()) as WindIndex);
      }
      this.status.set('ready');
    } catch (e) {
      this.fail(e);
    }
  }

  /** Position of a UTC day (YYYY-MM-DD) in the fields, or -1. */
  private dayIndex(date: string): number {
    const days = this.index()?.days;
    if (!days) return -1;
    const i = Math.round((Date.parse(date) - Date.parse(days[0].date)) / 86400000);
    return days[i]?.date === date ? i : -1;
  }

  /** Fetch the file of a day ahead of its use. */
  prefetch(date: string): void {
    const i = this.dayIndex(date);
    const size = this.index()?.chunk;
    if (i >= 0 && size) this.load(Math.floor(i / size));
  }

  /**
   * Wind (m/s, east and north) of a level between two days: (1 - w) of `from` and w of `to`. False while their
   * files are on the way (they are requested here) or when a day has no field.
   */
  fill(level: WindLevel, from: string, to: string, w: number, u: Float32Array, v: Float32Array): boolean {
    const idx = this.index();
    if (!idx) return false;
    const n = idx.grid.nLon * idx.grid.nLat;
    const li = WIND_LEVELS.indexOf(level);
    const at = (date: string) => {
      const i = this.dayIndex(date);
      if (i < 0) return null;
      const c = Math.floor(i / idx.chunk);
      const data = this.chunks.get(c);
      if (!data) {
        this.load(c);
        return null;
      }
      return { data, u: ((i % idx.chunk) * 2 + li) * 2 * n };
    };
    const a = at(from);
    const b = at(to);
    if (!a || !b) return false;
    const sc = idx.levels[level].scale;
    for (let k = 0; k < n; k++) {
      u[k] = (a.data[a.u + k] * (1 - w) + b.data[b.u + k] * w) * sc;
      v[k] = (a.data[a.u + n + k] * (1 - w) + b.data[b.u + n + k] * w) * sc;
    }
    return true;
  }

  private load(c: number): void {
    if (this.chunks.has(c) || this.pending.has(c) || this.status() !== 'ready') return;
    this.pending.add(c);
    const idx = this.index()!;
    const days = Math.min(idx.chunk, idx.days.length - c * idx.chunk);
    fetchBytes(`${DIR}chunk-${String(c).padStart(2, '0')}.bin.gz`)
      .then(bytes => {
        if (bytes.length !== days * WIND_LEVELS.length * 2 * idx.grid.nLon * idx.grid.nLat) throw new Error(`wind chunk ${c} has an unexpected size`);
        this.chunks.set(c, new Int8Array(bytes.buffer, bytes.byteOffset, bytes.length));
        this.arrived.update(x => x + 1);
      })
      .catch(e => this.fail(e))
      .finally(() => this.pending.delete(c));
  }

  private fail(e: unknown): void {
    console.warn('Could not load the wind model', e);
    this.status.set('error');
  }
}
