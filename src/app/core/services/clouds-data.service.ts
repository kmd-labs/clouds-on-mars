import { Injectable, computed, signal } from '@angular/core';
import { BaselineFrame, BaselineMeta, BaselineWindow, ClimatologyBin, ClimatologyIndex, DatasetMeta, DatasetSummary, DatasetsIndex, Frame, ImageryIndex, ImageryList } from '../models/clouds.model';
import { ProfilesFile, ProfilesList } from '../models/profiles.model';

const DATA_DIR = 'assets/data/';
const IMAGERY_DIR = `${DATA_DIR}imagery/`;
const PROFILES_DIR = `${DATA_DIR}profiles/`;
/** Decoded chunks kept in memory (8 frames x 3-5 planes x 259 kB each; 24 chunks = 192 frames, below the old 256). */
const MAX_CHUNKS = 24;
/** Decoded seasonal-baseline bins kept in memory (2-4 planes x 259 kB each). */
const MAX_BASELINES = 6;

/** gunzip unless the server already inflated it (GitHub Pages serves .gz as-is; dev servers may not). */
export async function fetchBytes(url: string): Promise<Uint8Array> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  const raw = new Uint8Array(await r.arrayBuffer());
  if (raw[0] !== 0x1f || raw[1] !== 0x8b) return raw;
  const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * Loads the dataset list, the selected dataset's frames (small gzipped chunks on demand, LRU,
 * prefetch once a frame is shown) and climatology bins for gap modes D and E.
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

  /** Folder of each picture dataset (from imagery/index.json; datasets not shipped are not listed). */
  private readonly imageryDirs = new Map<string, string>();
  /** The same for the datasets of single profiles (profiles/index.json). */
  private readonly profileDirs = new Map<string, string>();
  private readonly baselines = new Map<string, Promise<Uint8Array>>();
  private baselineLru: string[] = [];
  /** Each JSON file is requested once; later callers share the promise. */
  private readonly json = new Map<string, Promise<unknown>>();
  private initP: Promise<void> | null = null;

  private chunks = new Map<string, Promise<Uint8Array>>();
  private lru: string[] = [];
  private readonly clim = new Map<number, Promise<ClimatologyBin | null>>();

  /** Fetch a JSON file once (null on any failure when `optional`); a failed required file is retried next time. */
  private getJson<T>(url: string, optional = false): Promise<T | null> {
    let p = this.json.get(url) as Promise<T | null> | undefined;
    if (!p) {
      p = fetch(url).then(r => {
        if (r.ok) return r.json() as Promise<T>;
        if (optional) return null;
        throw new Error(`${url}: HTTP ${r.status}`);
      });
      if (optional) p = p.catch(() => null);
      else p.catch(() => this.json.delete(url));
      this.json.set(url, p);
    }
    return p;
  }

  private getMeta(folder: string): Promise<DatasetMeta> {
    return this.getJson<DatasetMeta>(`${DATA_DIR}${folder}/meta.json`) as Promise<DatasetMeta>;
  }

  /** Loads the dataset list once, however many components ask. */
  init(): Promise<void> {
    return (this.initP ??= this.load());
  }

  private async load(): Promise<void> {
    try {
      const [idx0, clim, pictures, points] = await Promise.all([
        this.getJson<DatasetsIndex>(`${DATA_DIR}datasets/index.json`),
        this.getJson<ClimatologyIndex>(`${DATA_DIR}climatology/index.json`, true),
        this.getJson<ImageryList>(`${IMAGERY_DIR}index.json`, true),
        this.getJson<ProfilesList>(`${PROFILES_DIR}index.json`, true)
      ]);
      // The picture datasets are spliced into a copy, so the cached index.json stays as shipped
      const idx: DatasetsIndex = { ...idx0!, datasets: [...idx0!.datasets] };
      for (const { dir, after, ...entry } of pictures?.datasets ?? []) {
        this.imageryDirs.set(entry.id, dir);
        const at = idx.datasets.findIndex(d => d.id === after);
        idx.datasets.splice(at === -1 ? idx.datasets.length : at + 1, 0, { ...entry, kind: 'imagery' });
      }
      for (const { dir, ...entry } of points?.datasets ?? []) {
        this.profileDirs.set(entry.id, dir);
        idx.datasets.push({ ...entry, kind: 'points' });
      }
      this.index.set(idx);
      this.climIndex.set(clim);
    } catch (e) {
      console.error(e);
      this.initP = null;
      this.status.set('error');
    }
  }

  async select(id: string, shots = false): Promise<void> {
    this.status.set('loading');
    try {
      const meta = await this.loadFrames(id, shots);
      this.meta.set(meta);
      this.status.set('ready');
    } catch (e) {
      console.error(e);
      this.status.set('error');
    }
  }

  /** The other set of frames of the chosen dataset, without the loading state: the caller sets `meta`. */
  async loadFrames(id: string, shots: boolean): Promise<DatasetMeta> {
    const meta = await this.loadMeta(id, shots);
    if (!meta.frames.length) throw new Error('no frames');
    return meta;
  }

  summary(id: string): DatasetSummary | undefined {
    return this.index()?.datasets.find(d => d.id === id);
  }

  /** May `b` stand beside `a` in the split screen? Pictures only where marked so; the 2001 samples only on shared days. */
  canCompare(a: string, b: string): boolean {
    const x = this.summary(a);
    const y = this.summary(b);
    if (!x || !y || a === b) return false;
    // Pictures only where marked so; profiles never (there is no map to set beside another)
    if ([x, y].some(d => d.kind && !d.compare)) return false;
    if (!x.sameDaysOnly && !y.sameDaysOnly) return true;
    return x.from.slice(0, 10) <= y.to.slice(0, 10) && y.from.slice(0, 10) <= x.to.slice(0, 10);
  }

  /** The meta.json of a numeric dataset, or one made from a picture dataset's index. */
  private async loadMeta(id: string, shots = false): Promise<DatasetMeta> {
    const points = this.profileDirs.get(id);
    if (points !== undefined) return this.pointsMeta(await this.profiles(points), this.summary(id)!);
    const variant = shots ? this.summary(id)?.shots?.dir : undefined;
    const dir = this.imageryDirs.get(id);
    if (dir === undefined) {
      const folder = `datasets/${variant ?? id}`;
      const meta = await this.getMeta(folder);
      meta.folder = folder;
      return meta;
    }
    const folder = `imagery/${variant ?? dir}`;
    const at = `${DATA_DIR}${folder}/`;
    return { ...this.imageryMeta((await this.getJson<ImageryIndex>(`${at}index.json`)) as ImageryIndex, at, this.summary(id)!.group), folder };
  }

  /** The profiles of one source (fetched once, shared with the markers and the PROFILE window). */
  profiles(dir: string): Promise<ProfilesFile> {
    return this.getJson<ProfilesFile>(`${PROFILES_DIR}${dir}/profiles.json`) as Promise<ProfilesFile>;
  }

  /**
   * A DatasetMeta for single profiles: one frame per day that has one, and no map layer. It reads as a picture
   * dataset with no pictures, so gap filling, the seasonal mean and the comparison are off as for pictures.
   */
  private pointsMeta(file: ProfilesFile, summary: DatasetSummary): DatasetMeta {
    const days = [...new Map(file.profiles.map(p => [p.utc.slice(0, 10), p])).entries()].sort(([a], [b]) => a.localeCompare(b));
    return {
      id: summary.id,
      title: summary.title,
      group: summary.group,
      sources: ['acs'],
      generated: '',
      climGain: null,
      grid: { width: 2, height: 1, step: 180, lon0: -180, lat0: 90, rowOrder: 'north-first' },
      encoding: { noData: 255, planes: [], scale: 1, unit: '', displayMax: 1, kind: 'index' },
      chunks: [],
      frames: days.map(([date, p], i) => ({ id: date, date, ls: p.ls, my: p.my, coverage: 0, mean: null, chunk: 0, slot: i })),
      imagery: { dir: '', files: [], width: 2, height: 1, stretch: '' },
      points: true
    };
  }

  /** A DatasetMeta for a picture dataset, so the timeline and state work like for any other dataset. */
  private imageryMeta(img: ImageryIndex, dir: string, group: DatasetMeta['group']): DatasetMeta {
    return {
      id: img.id,
      title: img.title,
      group,
      sources: [img.source],
      generated: img.generated,
      climGain: null,
      grid: { width: img.width, height: img.height, step: 360 / img.width, lon0: img.lonWest, lat0: img.latNorth, rowOrder: 'north-first' },
      encoding: { noData: 255, planes: [], scale: 1, unit: '', displayMax: 1, kind: 'index' },
      chunks: [],
      shots: img.shots,
      frames: img.frames.map((f, i) => ({ id: f.id ?? f.date, date: f.date, scan: f.scan, n: f.n, of: f.of, centre: f.centre, shapes: f.shapes, ls: f.ls, my: f.my, coverage: f.coverage, mean: null, chunk: 0, slot: i, images: f.orbits ?? f.images })),
      imagery: { dir, files: img.frames.map(f => f.file), width: img.width, height: img.height, channels: img.channels, stretch: img.stretch }
    };
  }

  /** The decoded seasonal baseline bin holding `ls` for a dataset (null when it has none). One small file per bin, loaded on demand. */
  async baseline(meta: DatasetMeta, ls: number, windowDays: BaselineWindow = 10): Promise<{ frame: BaselineFrame; bin: BaselineMeta['bins'][number] } | null> {
    const b = windowDays === 30 ? (meta.baseline30 ?? meta.baseline) : meta.baseline;
    if (!b) return null;
    const l = ((ls % 360) + 360) % 360;
    const at = b.bins.findIndex(x => l >= x.lsFrom && l < x.lsTo);
    if (at === -1) return null;
    const bin = b.bins[at];
    const bytes = await this.baselineBin(meta, b, at);
    // The neighbouring windows are what the timeline reaches next
    for (const n of [at + 1, at - 1]) if (b.bins[n]) void this.baselineBin(meta, b, n).catch(() => undefined);
    const plane = meta.grid.width * meta.grid.height;
    const pick = (k: 'value' | 'count' | 'dust' | 'co2') => {
      const i = b.planes.indexOf(k);
      return i === -1 ? null : bytes.subarray(i * plane, (i + 1) * plane);
    };
    return { bin, frame: { value: pick('value')!, count: pick('count')!, dust: pick('dust'), co2: pick('co2') } };
  }

  private baselineBin(meta: DatasetMeta, set: BaselineMeta, at: number): Promise<Uint8Array> {
    const key = `${meta.folder}/${set.bins[at].file}`;
    let p = this.baselines.get(key);
    if (!p) {
      p = fetchBytes(`${DATA_DIR}${key}`);
      p.catch(() => this.baselines.delete(key));
      this.baselines.set(key, p);
    }
    const k = this.baselineLru.indexOf(key);
    if (k !== -1) this.baselineLru.splice(k, 1);
    this.baselineLru.push(key);
    while (this.baselineLru.length > MAX_BASELINES) this.baselines.delete(this.baselineLru.shift()!);
    return p;
  }

  /** Load (or clear) the comparison dataset. */
  async selectCompare(id: string | null): Promise<void> {
    if (!id) {
      this.compareMeta.set(null);
      return;
    }
    try {
      this.compareMeta.set(await this.loadMeta(id));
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
    const plane = meta.grid.width * meta.grid.height;
    const planes = meta.encoding.planes;
    const off = info.slot * plane * planes.length;
    const at = (k: 'value' | 'cap' | 'capd' | 'dust' | 'co2') => {
      const p = planes.indexOf(k);
      return p === -1 ? null : bin.subarray(off + p * plane, off + (p + 1) * plane);
    };
    return { index, value: at('value')!, cap: at('cap')!, capd: at('capd'), dust: at('dust'), co2: at('co2') };
  }

  /** Warm the next `count` chunks after the one holding frame `index` (call once the frame is on screen). */
  prefetchAfter(meta: DatasetMeta, index: number, count: number): void {
    const info = meta.frames[index];
    if (!info || !meta.chunks.length) return;
    for (let k = 1; k <= count; k++) if (info.chunk + k < meta.chunks.length) void this.chunk(meta, info.chunk + k).catch(() => undefined);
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
    const key = `${meta.folder}/${i}`;
    const hit = this.chunks.get(key);
    if (hit) {
      this.touch(key);
      return hit;
    }
    const p = fetchBytes(`${DATA_DIR}${meta.folder}/${meta.chunks[i].file}`);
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
