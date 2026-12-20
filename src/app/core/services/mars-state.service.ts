import { Injectable, computed, inject, signal } from '@angular/core';
import { CloudsDataService } from './clouds-data.service';
import { GapMode } from '../utils/compose';
import { Species } from '../models/clouds.model';
import { RegionId } from '../constants/regions';

/** What the stage shows: the 3D globe or a flat regional map. */
export type View = 'globe' | RegionId;

/** Colour scales: natural white clouds, or one of four value scales (see globe shader and legend). */
export type CloudStyle = 'natural' | 'ice' | 'viridis' | 'cividis' | 'bands';
export const STYLES: CloudStyle[] = ['natural', 'ice', 'viridis', 'cividis', 'bands'];

/** Basemap looks for the planet itself. */
export type Basemap = 'red' | 'grey' | 'contrast' | 'topo';
export const BASEMAPS: Basemap[] = ['red', 'grey', 'contrast', 'topo'];

export interface Layers {
  clouds: boolean;
  caps: boolean;
  regions: boolean;
  rovers: boolean;
  landers: boolean;
}

/** Playback speeds in days (frames) per second. */
export const SPEEDS = [2, 6, 15] as const;
/** Rolling-window lengths offered for gap mode A. */
export const WINDOWS = [3, 5, 7] as const;

/** What a visitor sees first (no state in the URL): MARCI MY36 in the aphelion cloud-belt season. */
export const DEFAULT_START = { dataset: 'marci-my36', date: '2021-07-05', autoplay: true } as const;

/**
 * UI state: dataset, selected day, playback, gap mode and layer switches.
 * The globe's render loop drives playback through `tick(dt)` ("the globe owns the clock").
 */
@Injectable({ providedIn: 'root' })
export class MarsStateService {
  private readonly data = inject(CloudsDataService);

  readonly datasetId = signal<string | null>(null);
  readonly frameIndex = signal(0);
  readonly playing = signal(false);
  readonly speed = signal<number>(SPEEDS[0]);
  readonly style = signal<CloudStyle>('bands');
  readonly gapMode = signal<GapMode>('A');
  readonly windowDays = signal<number>(WINDOWS[1]);
  readonly layers = signal<Layers>({ clouds: true, caps: true, regions: true, rovers: true, landers: true });
  readonly species = signal<Species>('h2o');
  readonly basemap = signal<Basemap>('red');
  readonly view = signal<View>('globe');
  /** Split-screen comparison: dataset shown right of the divider (null = off), divider position 0..1. */
  readonly compareId = signal<string | null>(null);
  /** The entry screen: the choice of look, then the story; null once the map is on screen. */
  readonly entry = signal<'look' | 'intro' | null>(null);
  /** The entry has been passed once in this visit, so it may be closed without choosing. */
  readonly entryDone = signal(false);
  /** Width (px) of a panel covering the left of the stage, so the globe can shift right of it. */
  readonly stageInsetLeft = signal(0);
  /** Height (CSS px) of the bottom dock over the stage, so the globe can be framed above it. */
  readonly stageInsetBottom = signal(0);

  /** Rover or lander whose info card is open (id from core/constants/objects.ts). */
  readonly selected = signal<string | null>(null);
  /** Ask the globe to fly the camera to a site (the nonce lets the same site be requested twice). */
  readonly flyRequest = signal<{ lat: number; lon: number; altitude: number; nonce: number } | null>(null);

  flyTo(lat: number, lon: number, altitude: number): void {
    this.flyRequest.set({ lat, lon, altitude, nonce: Date.now() });
  }
  /** Bumped by `resetView()`; the globe reframes the default view (or the region box) on each new value. */
  readonly resetRequest = signal(0);

  resetView(): void {
    this.resetRequest.update(n => n + 1);
  }
  readonly split = signal(0.5);
  /** Index of the frame whose textures are on the globe (playback waits for it). */
  readonly shownIndex = signal(-1);

  readonly frameCount = computed(() => this.data.frames().length);
  readonly frame = computed(() => this.data.frames()[this.frameIndex()] ?? null);
  /** Species the selected dataset measures (water ice always; dust and CO2 only from MCS). */
  readonly availableSpecies = computed<Species[]>(() => {
    const planes = this.data.meta()?.encoding.planes ?? [];
    return ['h2o', ...(planes.includes('co2') ? ['co2' as const] : []), ...(planes.includes('dust') ? ['dust' as const] : [])];
  });

  private acc = 0;

  /** Switch dataset, staying near `date` (or the current day) when the new dataset covers it. */
  async selectDataset(id: string, date?: string | null): Promise<void> {
    if (id === this.datasetId()) return;
    const keepDate = date ?? this.frame()?.date;
    this.playing.set(false);
    this.shownIndex.set(-1);
    this.datasetId.set(id);
    await this.data.select(id);
    if (!this.availableSpecies().includes(this.species())) this.species.set('h2o');
    // Stay near the same Earth date when switching between datasets that overlap; else start at the end
    const frames = this.data.frames();
    const t = keepDate ? Date.parse(keepDate) : NaN;
    let idx = frames.length - 1;
    if (!Number.isNaN(t) && t >= Date.parse(frames[0].date) && t <= Date.parse(frames[frames.length - 1].date)) {
      idx = frames.reduce((best, f, i) => (Math.abs(Date.parse(f.date) - t) < Math.abs(Date.parse(frames[best].date) - t) ? i : best), 0);
    }
    this.frameIndex.set(Math.max(0, idx));
  }

  async selectCompare(id: string | null): Promise<void> {
    this.compareId.set(id);
    await this.data.selectCompare(id);
  }

  setLayer(key: keyof Layers, on: boolean): void {
    this.layers.update(l => ({ ...l, [key]: on }));
  }

  setFrame(i: number): void {
    const n = this.frameCount();
    if (!n) return;
    this.frameIndex.set(Math.max(0, Math.min(n - 1, Math.round(i))));
  }

  step(delta: number): void {
    const n = this.frameCount();
    if (!n) return;
    this.frameIndex.set((this.frameIndex() + delta + n) % n);
  }

  /**
   * Jump to the nearest day (searching forward first, then from the start) whose Ls falls in one of
   * the ranges. Returns false when the dataset has no such day.
   */
  jumpToSeason(ranges: [number, number][]): boolean {
    const frames = this.data.frames();
    const inRange = (ls: number) => ranges.some(([a, b]) => ls >= a && ls <= b);
    const cur = this.frameIndex();
    if (inRange(frames[cur]?.ls ?? NaN)) return true;
    const n = frames.length;
    for (let k = 1; k < n; k++) {
      const i = (cur + k) % n;
      if (inRange(frames[i].ls)) {
        this.frameIndex.set(i);
        return true;
      }
    }
    return false;
  }

  togglePlay(): void {
    this.acc = 0;
    this.playing.update(p => !p);
  }

  /** Called every animation frame (outside Angular); advances only once the shown frame caught up. */
  tick(dt: number): void {
    if (!this.playing() || this.shownIndex() !== this.frameIndex()) return;
    this.acc += dt * this.speed();
    if (this.acc >= 1) {
      this.acc = Math.min(this.acc - 1, 1);
      this.step(1);
    }
  }
}
