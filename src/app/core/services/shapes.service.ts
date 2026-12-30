import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { CloudsDataService } from './clouds-data.service';
import { FrameInfo } from '../models/clouds.model';
import { MarsStateService, ShapeClass } from './mars-state.service';
import { fetchBytes } from './wind.service';

const DIR = 'assets/data/shapes/';

/** [type, lat, lon, a km, b km, bearing°, score]; a and b are semi-axes, a along the bearing (see index.json). */
export type Detection = [ShapeClass, number, number, number, number, number, number];

/** date (YYYY-MM-DD) -> detections of that day; [] = analysed, nothing found; absent = not analysed. */
type Detections = Record<string, Detection[]>;

/**
 * Datasets with detections (scripts/build-shapes.mjs) and the file of each. The UV-colour pictures show the same
 * MAVEN scans as iuvs-2025; MCS has no pictures to detect shapes in.
 */
const DETECTION_SET: Record<string, string> = {
  'marci-my36': 'marci-my36',
  'exi-2025': 'exi-2025',
  'iuvs-2025': 'iuvs-2025',
  'iuvs-color-2025': 'iuvs-2025',
  'mix-uv-2025': 'mix-uv-2025',
  'mix-2025': 'mix-2025'
};

/** Occurrence grid of index.json: 180 x 90 cells of 2°, north first, from 180° W; 12 Ls bins and the whole year. */
export const OCC_W = 180;
export const OCC_H = 90;
export const OCC_NO_DATA = 255;
const OCC_BINS = 13;
/** Top of the occurrence colour scale (share of days), fixed per class and period so maps can be compared. */
export const OCC_MAX: Record<ShapeClass, { season: number; year: number }> = {
  disk: { season: 0.6, year: 0.3 },
  wave: { season: 0.25, year: 0.1 }
};

/** Why the outlines cannot be drawn for what is on screen. */
export type ShapesBlock = 'species' | 'baseline' | 'dataset' | 'shots';

/** One side of the screen and the detections that belong on it ('all' without a comparison). */
export interface ShapesHalf {
  side: 'all' | 'left' | 'right';
  dataset: string;
  /** The day this side shows, YYYY-MM-DD. */
  date: string;
  /** The single photo this side shows (its scan times); absent on a day map. */
  shot?: FrameInfo;
  /** null = the day was not analysed, or the file is not there yet. */
  list: Detection[] | null;
  analysed: boolean;
  /** Analysed for disks only (striped day). */
  wavesSkipped: boolean;
}

/**
 * Automatically detected cloud shapes: the day's outlines and the maps of how often they appear. Nothing is
 * downloaded until one of the two is switched on.
 */
@Injectable({ providedIn: 'root' })
export class ShapesService {
  private readonly state = inject(MarsStateService);
  private readonly data = inject(CloudsDataService);

  private readonly files = new Map<string, unknown>();
  private readonly status = signal<Record<string, 'loading' | 'ready' | 'error'>>({});

  /** The outlines cannot act on what is shown; null when at least one side of the screen has detections. */
  readonly blocked = computed<ShapesBlock | null>(() => {
    if (this.state.species() !== 'h2o') return 'species';
    if (this.state.baselineOn()) return 'baseline';
    // Hope's detections were made on maps of whole days: they cannot be told apart by image
    if (this.state.shots() && !this.data.frames()[0]?.shapes) return 'shots';
    return this.datasets().some(d => DETECTION_SET[d]) ? null : 'dataset';
  });

  /** The dataset shown and, in a split screen, the one compared with it. */
  private readonly datasets = computed(() => {
    const meta = this.data.meta();
    const other = meta?.imagery ? null : this.data.compareMeta();
    return [meta?.id, other && !other.imagery ? other.id : null].filter((d): d is string => !!d);
  });

  readonly outlinesOn = computed(() => this.state.shapesOn() && this.state.view() !== 'heights' && !this.blocked());

  /** The class and period of the occurrence map that was chosen and can act; null = off. */
  readonly mapWanted = computed(() => {
    const cls = this.state.occurrence();
    if (cls === 'off' || this.state.species() !== 'h2o' || this.state.view() === 'heights') return null;
    const period = this.state.shapePeriod();
    const ls = this.state.frame()?.ls;
    if (period === 'season' && ls === undefined) return null;
    const bin = period === 'year' ? OCC_BINS - 1 : Math.floor((((ls! % 360) + 360) % 360) / 30);
    return { cls, period, bin, max: OCC_MAX[cls][period] };
  });

  /** The occurrence map on screen (its file has arrived): share bytes of the chosen bin. */
  readonly map = computed(() => {
    const want = this.mapWanted();
    const bytes = want && this.get<Uint8Array>(`occurrence-${want.cls}.bin.gz`);
    if (!want || !bytes) return null;
    const n = OCC_W * OCC_H;
    const from = want.bin * 2 * n;
    return { ...want, share: bytes.subarray(from, from + n) };
  });

  readonly loading = computed(() => this.needed().some(f => this.status()[f] === 'loading'));
  readonly outlinesFailed = computed(() => this.outlinesOn() && this.outlineFiles().some(f => this.status()[f] === 'error'));
  readonly mapFailed = computed(() => !!this.mapWanted() && this.status()[`occurrence-${this.mapWanted()!.cls}.bin.gz`] === 'error');

  /** The outlines of the day on screen (the shown day, so they change together with the clouds). */
  readonly halves = computed<ShapesHalf[]>(() => {
    const meta = this.data.meta();
    const i = this.state.shownIndex();
    if (!this.outlinesOn() || !meta || i < 0 || !meta.frames[i]) return [];
    const index = this.get<{ datasets: { id: string; waveSkipped?: string[] }[] }>('index.json');
    const half = (side: ShapesHalf['side'], dataset: string, frame: FrameInfo): ShapesHalf => {
      const set = DETECTION_SET[dataset];
      const date = frame.date.slice(0, 10);
      const days = set ? this.get<Detections>(`detections-${set}.json`) : null;
      const shot = this.state.shots() && frame.shapes ? frame : undefined;
      // A single scan: only the detections it saw itself
      const day = days?.[date] ?? null;
      const list = shot ? (day?.filter((_, k) => shot.shapes!.includes(k)) ?? null) : day;
      return { side, dataset, date, shot, list, analysed: !!list, wavesSkipped: !!index?.datasets.find(d => d.id === set)?.waveSkipped?.includes(date) };
    };
    const frame = meta.frames[i];
    // Beside single photos another dataset shows its map of the whole day
    const daily: FrameInfo = { ...frame, scan: undefined, shapes: undefined };
    const pin = meta.imagery && !meta.shots ? null : this.state.comparePin();
    const other = this.datasets()[1];
    // The occurrence map covers both halves: no split screen under it
    if (this.map() || (pin === null && !other)) return [half('all', meta.id, frame)];
    const pinned = pin === null ? null : meta.frames[pin];
    return [half('left', meta.id, frame), pinned ? half('right', meta.id, pinned) : half('right', other ?? meta.id, daily)];
  });

  constructor() {
    // Fetch what is switched on; a failure waits for retry()
    effect(() => {
      const missing = this.needed().filter(f => !this.status()[f]);
      if (missing.length) queueMicrotask(() => missing.forEach(f => this.load(f)));
    });
  }

  /** Whether shapes are detected for this dataset at all. */
  hasSet(dataset: string): boolean {
    return !!DETECTION_SET[dataset];
  }

  /** Try the failed downloads again (a layer was switched off and on). */
  retry(): void {
    this.status.update(s => Object.fromEntries(Object.entries(s).filter(([, v]) => v !== 'error')));
  }

  private outlineFiles(): string[] {
    const sets = new Set(this.datasets().flatMap(d => DETECTION_SET[d] ?? []));
    return ['index.json', ...[...sets].map(s => `detections-${s}.json`)];
  }

  private needed(): string[] {
    const want = this.mapWanted();
    return [...(this.outlinesOn() ? this.outlineFiles() : []), ...(want ? [`occurrence-${want.cls}.bin.gz`] : [])];
  }

  /** A downloaded file, or null; reactive. */
  private get<T>(file: string): T | null {
    return this.status()[file] === 'ready' ? (this.files.get(file) as T) : null;
  }

  private load(file: string): void {
    if (this.status()[file]) return;
    const set = (v: 'loading' | 'ready' | 'error') => this.status.update(s => ({ ...s, [file]: v }));
    set('loading');
    const read = file.endsWith('.gz')
      ? fetchBytes(DIR + file).then(b => {
          if (b.length !== OCC_BINS * 2 * OCC_W * OCC_H) throw new Error(`${file} has an unexpected size`);
          return b;
        })
      : fetch(DIR + file).then(r => (r.ok ? r.json() : Promise.reject(new Error(`${file}: HTTP ${r.status}`))));
    read.then(
      value => {
        this.files.set(file, value);
        set('ready');
      },
      e => {
        console.warn('Could not load the cloud shapes', e);
        set('error');
      }
    );
  }
}
