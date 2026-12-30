import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { CloudsDataService } from './clouds-data.service';
import { MarsStateService } from './mars-state.service';
import { ShapesHalf, ShapesService } from './shapes.service';

export const TWILIGHT_DIR = 'assets/data/twilight/';

/** Datasets made from the MAVEN scans the catalogue comes from. */
export const TWILIGHT_DATASETS = new Set(['iuvs-2025', 'iuvs-color-2025', 'mix-uv-2025']);

/**
 * One outline for ShapesLayer: ['twilight', lat, lon, a km, b km, bearing°, minimum height km]. The place is where
 * the line of sight meets the surface, like the picture under it.
 */
export type TwilightMark = ['twilight', number, number, number, number, number, number];

export interface TwilightCloud {
  utc: string;
  length_along_km: number;
  width_across_km: number;
  sza_min: number;
  sza_max: number;
  /** A lower limit, from the geometry of sunlight and line of sight. */
  min_height_km: number;
  ellipse: [number, number, number, number, number];
}

export interface TwilightPicture {
  file: string;
  extent: { west: number; east: number; north: number; south: number };
}

export interface TwilightDay {
  date: string;
  clouds: TwilightCloud[];
  marks: TwilightMark[];
  picture: TwilightPicture;
}

interface TwilightIndex {
  dates: { date: string; detections: TwilightCloud[]; images: TwilightPicture[] }[];
}

/**
 * Twilight clouds in MAVEN IUVS (scripts/build-twilight.mjs): a short list checked by eye, shown with the other cloud
 * shapes. Nothing is downloaded until Cloud shapes is on with a MAVEN dataset on screen.
 */
@Injectable({ providedIn: 'root' })
export class TwilightService {
  private readonly state = inject(MarsStateService);
  private readonly data = inject(CloudsDataService);
  private readonly shapes = inject(ShapesService);

  private readonly file = signal<TwilightDay[] | null>(null);
  private readonly status = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');

  /** Cloud shapes can act on a MAVEN side of the screen. Never with the occurrence map: these are not in it. */
  private readonly wanted = computed(
    () => this.shapes.outlinesOn() && !this.shapes.map() && this.shapes.halves().some(h => TWILIGHT_DATASETS.has(h.dataset))
  );

  /** All days of the list once it is wanted and here, else empty. */
  readonly days = computed<TwilightDay[]>(() => (this.wanted() ? (this.file() ?? []) : []));

  /** The clouds of each side of the screen on the day it shows. */
  readonly halves = computed<{ side: ShapesHalf['side']; day: TwilightDay }[]>(() => {
    const days = this.days();
    return this.shapes.halves().flatMap(half => {
      const day = TWILIGHT_DATASETS.has(half.dataset) ? days.find(d => d.date === half.date) : undefined;
      return day ? [{ side: half.side, day }] : [];
    });
  });

  /** On a MAVEN day without any: the listed day closest to it that the dataset on the timeline has. */
  readonly nearest = computed<TwilightDay | null>(() => {
    const main = this.shapes.halves()[0];
    if (!main || !TWILIGHT_DATASETS.has(main.dataset) || this.halves().length) return null;
    const have = new Set(this.data.frames().map(f => f.date.slice(0, 10)));
    const gap = (d: TwilightDay) => Math.abs(Date.parse(d.date) - Date.parse(main.date));
    return this.days()
      .filter(d => have.has(d.date))
      .reduce<TwilightDay | null>((best, d) => (!best || gap(d) < gap(best) ? d : best), null);
  });

  /** Ask the globe or map to turn to a place. */
  readonly turnRequest = signal<{ lat: number; lon: number; nonce: number } | null>(null);

  private turnWhenShown = false;

  constructor() {
    effect(() => {
      const day = this.halves()[0]?.day;
      if (!this.turnWhenShown || !this.shapes.halves().length || (this.wanted() && this.status() !== 'ready' && this.status() !== 'error')) return;
      this.turnWhenShown = false;
      // The 2D map shows the whole planet anyway
      if (day && this.state.view() === 'globe') this.turn(day);
    });
    effect(() => {
      if (this.wanted() && this.status() === 'idle') queueMicrotask(() => void this.load());
      // Switched off after a failure: the next time tries again
      else if (!this.wanted() && this.status() === 'error') queueMicrotask(() => this.status.set('idle'));
    });
  }

  /** A link opened with Cloud shapes on: turn to the day's twilight clouds, if it has any, once they are here. */
  openedFromLink(): void {
    this.turnWhenShown = true;
  }

  /** Move the timeline to a day of the list and turn to its largest cloud. */
  go(day: TwilightDay): void {
    const frame = this.data.frames().findIndex(f => f.date.slice(0, 10) === day.date);
    if (frame < 0) return;
    this.state.playing.set(false);
    this.state.setFrame(frame);
    this.turn(day);
  }

  private turn(day: TwilightDay): void {
    const area = (c: TwilightCloud) => c.length_along_km * c.width_across_km;
    const [lat, lon] = day.clouds.reduce((a, b) => (area(b) > area(a) ? b : a)).ellipse;
    this.turnRequest.set({ lat, lon, nonce: Date.now() });
  }

  private async load(): Promise<void> {
    if (this.status() !== 'idle') return;
    this.status.set('loading');
    try {
      const res = await fetch(`${TWILIGHT_DIR}index.json`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const index = (await res.json()) as TwilightIndex;
      this.file.set(
        index.dates.map(d => ({
          date: d.date,
          clouds: d.detections,
          marks: d.detections.map(c => ['twilight', ...c.ellipse, c.min_height_km] as TwilightMark),
          // One orbit per day in the list
          picture: d.images[0]
        }))
      );
      this.status.set('ready');
    } catch (e) {
      console.warn('Could not load the twilight clouds', e);
      this.status.set('error');
    }
  }
}
