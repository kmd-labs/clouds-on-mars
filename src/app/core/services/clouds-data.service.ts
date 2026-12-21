import { Injectable, computed, signal } from '@angular/core';
import { BaselineFrame, ClimatologyBin, ClimatologyIndex, DatasetMeta, DatasetsIndex, Frame, ImageryIndex } from '../models/clouds.model';

const DATA_DIR = 'assets/data/';
const IMAGERY_DIR = `${DATA_DIR}imagery/iuvs-color/`;
/** Decoded chunks kept in memory (32 frames x 2-3 planes x 259 kB each). */
const MAX_CHUNKS = 8;

/** gunzip unless the server already inflated it (GitHub Pages serves .gz as-is; dev servers may not). */
async function fetchBytes(url: string): Promise<Uint8Array> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  const raw = new Uint8Array(await r.arrayBuffer());
  if (raw[0] !== 0x1f || raw[1] !== 0x8b) return raw;
  const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * Loads the dataset list, the selected dataset's frames (gzipped chunks on demand, small LRU,
 * next-chunk prefetch) and climatology bins for gap modes D and E.
 */
@Injectable({ providedIn: 'root' })
export class CloudsDataService {
  readonly index = signal<DatasetsIndex | null>(null);
  readonly meta = signal<DatasetMeta | null>(null);
  readonly status = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');
  readonly frames = computed(() => this.meta()?.frames ?? []);
  readonly climIndex = signal<ClimatologyIndex | null>(null);
  /** Second dataset for the split-screen comparison (null = off). */
  readonly compareMeta = signal<DatasetMeta | null>(null);

  /** Daily false-colour imagery index (null when the files are not shipped; the dataset is then not listed). */
  readonly imageryIndex = signal<ImageryIndex | null>(null);
  private readonly baselines = new Map<string, Promise<{ bytes: Uint8Array }>>();

  private chunks = new Map<string, Promise<Uint8Array>>();
  private lru: string[] = [];
  private readonly clim = new Map<number, Promise<ClimatologyBin | null>>();

  async init(): Promise<void> {
    try {
      const [idx, clim] = await Promise.all([
        fetch(`${DATA_DIR}datasets/index.json`).then(r => r.json() as Promise<DatasetsIndex>),
        fetch(`${DATA_DIR}climatology/index.json`)
          .then(r => (r.ok ? (r.json() as Promise<ClimatologyIndex>) : null))
          .catch(() => null)
      ]);
      const img = await fetch(`${IMAGERY_DIR}index.json`)
        .then(r => (r.ok ? (r.json() as Promise<ImageryIndex>) : null))
        .catch(() => null);
      if (img?.frames?.length && img.id) {
        this.imageryIndex.set(img);
        const summary = {
          id: img.id,
          title: img.title,
          from: img.frames[0].date,
          to: img.frames[img.frames.length - 1].date,
          frames: img.frames.length,
          group: 'recent' as const,
          kind: 'imagery' as const
        };
        const at = idx.datasets.findIndex(d => d.id === 'iuvs-2025');
        idx.datasets.splice(at === -1 ? idx.datasets.length : at + 1, 0, summary);
      }
      this.index.set(idx);
      this.climIndex.set(clim);
    } catch (e) {
      console.error(e);
      this.status.set('error');
    }
  }

  async select(id: string): Promise<void> {
    this.status.set('loading');
    try {
      const img = this.imageryIndex();
      if (img && id === img.id) {
        this.meta.set(this.imageryMeta(img));
        this.status.set('ready');
        return;
      }
      const r = await fetch(`${DATA_DIR}datasets/${id}/meta.json`);
      if (!r.ok) throw new Error(`${id}/meta.json: HTTP ${r.status}`);
      const meta = (await r.json()) as DatasetMeta;
      if (!meta.frames.length) throw new Error('no frames');
      this.meta.set(meta);
      this.status.set('ready');
    } catch (e) {
      console.error(e);
      this.status.set('error');
    }
  }

  /** A DatasetMeta for the picture dataset, so the timeline and state work like for any other dataset. */
  private imageryMeta(img: ImageryIndex): DatasetMeta {
    return {
      id: img.id,
      title: img.title,
      group: 'recent',
      sources: [img.source],
      generated: img.generated,
      climGain: null,
      grid: { width: img.width, height: img.height, step: 360 / img.width, lon0: img.lonWest, lat0: img.latNorth, rowOrder: 'north-first' },
      encoding: { noData: 255, planes: [], scale: 1, unit: '', displayMax: 1, kind: 'index' },
      chunks: [],
      frames: img.frames.map((f, i) => ({ id: f.date, date: f.date, ls: f.ls, my: f.my, coverage: f.coverage, mean: null, chunk: 0, slot: i, images: f.orbits })),
      imagery: { dir: IMAGERY_DIR, files: img.frames.map(f => f.file), width: img.width, height: img.height, channels: img.channels, stretch: img.stretch }
    };
  }

  /** The decoded seasonal baseline bin holding `ls` for a dataset (null when it has none). Loaded on first use. */
  async baseline(meta: DatasetMeta, ls: number): Promise<{ frame: BaselineFrame; bin: NonNullable<DatasetMeta['baseline']>['bins'][number] } | null> {
    const b = meta.baseline;
    if (!b) return null;
    let p = this.baselines.get(meta.id);
    if (!p) {
      p = fetchBytes(`${DATA_DIR}datasets/${meta.id}/${b.file}`).then(bytes => ({ bytes }));
      p.catch(() => this.baselines.delete(meta.id));
      this.baselines.set(meta.id, p);
    }
    const loaded = await p;
    const l = ((ls % 360) + 360) % 360;
    const bin = b.bins.find(x => l >= x.lsFrom && l < x.lsTo);
    if (!loaded) return null;
    if (!bin) return null;
    const plane = meta.grid.width * meta.grid.height;
    const off = bin.slot * plane * b.planes.length;
    const at = (k: 'value' | 'count' | 'dust' | 'co2') => {
      const i = b.planes.indexOf(k);
      return i === -1 ? null : loaded.bytes.subarray(off + i * plane, off + (i + 1) * plane);
    };
    return { bin, frame: { value: at('value')!, count: at('count')!, dust: at('dust'), co2: at('co2') } };
  }

  /** Load (or clear) the comparison dataset. */
  async selectCompare(id: string | null): Promise<void> {
    if (!id) {
      this.compareMeta.set(null);
      return;
    }
    try {
      const r = await fetch(`${DATA_DIR}datasets/${id}/meta.json`);
      if (!r.ok) throw new Error(`${id}/meta.json: HTTP ${r.status}`);
      this.compareMeta.set((await r.json()) as DatasetMeta);
    } catch (e) {
      console.error(e);
      this.compareMeta.set(null);
    }
  }

  /** Frame index in `meta` on the same UTC day as `date` (or within a day), else -1. */
  indexForDate(meta: DatasetMeta, date: string): number {
    const t = Date.parse(date.slice(0, 10));
    let best = -1;
    let bestD = 1.01 * 86400000;
    meta.frames.forEach((f, i) => {
      const d = Math.abs(Date.parse(f.date.slice(0, 10)) - t);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  }

  /** Decoded frame `index` of the selected dataset; also warms the next chunk. */
  frame(index: number): Promise<Frame | null> {
    const meta = this.meta();
    return meta ? this.frameOf(meta, index) : Promise.resolve(null);
  }

  /** Decoded frame `index` of any loaded dataset. */
  async frameOf(meta: DatasetMeta, index: number): Promise<Frame | null> {
    const info = meta?.frames[index];
    if (!meta || !info) return null;
    const bin = await this.chunk(meta, info.chunk);
    if (info.chunk + 1 < meta.chunks.length) void this.chunk(meta, info.chunk + 1).catch(() => undefined);
    const plane = meta.grid.width * meta.grid.height;
    const planes = meta.encoding.planes;
    const off = info.slot * plane * planes.length;
    const at = (k: 'value' | 'cap' | 'capd' | 'dust' | 'co2') => {
      const p = planes.indexOf(k);
      return p === -1 ? null : bin.subarray(off + p * plane, off + (p + 1) * plane);
    };
    return { index, value: at('value')!, cap: at('cap')!, capd: at('capd'), dust: at('dust'), co2: at('co2') };
  }

  /** Climatological mean τ for the 5° Ls bin containing `ls` (null when unavailable). */
  climatology(ls: number): Promise<ClimatologyBin | null> {
    const idx = this.climIndex();
    if (!idx) return Promise.resolve(null);
    const bin = Math.floor((((ls % 360) + 360) % 360) / idx.binDeg);
    const hit = this.clim.get(bin);
    if (hit) return hit;
    const entry = idx.bins.find(b => b.bin === bin);
    const p = entry
      ? fetchBytes(`${DATA_DIR}climatology/${entry.file}`)
          .then(bytes => {
            const n = bytes.length / 2;
            const tau = new Float32Array(n);
            for (let i = 0; i < n; i++) tau[i] = bytes[i] === idx.encoding.noData ? NaN : bytes[i] * idx.encoding.tauScale;
            return { bin, tau };
          })
          .catch(() => null)
      : Promise.resolve(null);
    this.clim.set(bin, p);
    return p;
  }

  private chunk(meta: DatasetMeta, i: number): Promise<Uint8Array> {
    const key = `${meta.id}/${i}`;
    const hit = this.chunks.get(key);
    if (hit) {
      this.touch(key);
      return hit;
    }
    const p = fetchBytes(`${DATA_DIR}datasets/${meta.id}/${meta.chunks[i].file}`);
    p.catch(() => this.chunks.delete(key));
    this.chunks.set(key, p);
    this.touch(key);
    while (this.lru.length > MAX_CHUNKS) this.chunks.delete(this.lru.shift()!);
    return p;
  }

  private touch(key: string): void {
    const at = this.lru.indexOf(key);
    if (at !== -1) this.lru.splice(at, 1);
    this.lru.push(key);
  }
}
