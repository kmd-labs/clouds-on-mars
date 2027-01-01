import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { CloudsDataService } from './clouds-data.service';
import { MarsStateService } from './mars-state.service';
import { shotIndex } from '../utils/shots';

export const VMC_DIR = 'assets/data/vmc/';
/** The picture dataset made from these photos (scripts/build-vmc-imagery.mjs). */
export const VMC_DATASET = 'vmc-2025';

/** The demonstration day: a cloud over Elysium Mons in VMC, EXI and IUVS. Offered when the dataset has no photo dates. */
const SHOWCASE = { dataset: 'mix-uv-2025', date: '2025-11-13' } as const;

/** One picture of src/assets/data/vmc/index.json (the fields the app reads; see the file's notes). */
export interface VmcImage {
  id: string;
  productId: string;
  utc: string;
  view: { file: string; width: number; height: number };
  map: {
    file: string;
    width: number;
    extent: { west: number; east: number; north: number; south: number };
    centre: { lat: number; lon: number };
    maxEmissionDeg: number;
  };
  /** Checks of the SPICE placement: surface patches (null: too few) and the planet's edge, km. */
  registration: { residualKm: number | null; patches: number; limbOffsetKm: number | null };
  nearestExiImage: { minutesFromVmc: number } | null;
  sourceUrl: string;
}

export interface VmcIndex {
  credit: string;
  license: string;
  projection: { maxEmissionDeg: number };
  images: VmcImage[];
}

/** Why photos cannot be shown with what is on screen. */
export type VmcBlock = 'heights' | 'baseline' | 'occurrence';

export const vmcDate = (i: VmcImage) => i.utc.slice(0, 10);

/**
 * Mars Express VMC photos: which one belongs to the shown day, and the way to the others. Nothing under vmc/ is
 * downloaded until the photos are switched on.
 */
@Injectable({ providedIn: 'root' })
export class VmcService {
  private readonly state = inject(MarsStateService);
  private readonly data = inject(CloudsDataService);

  private readonly file = signal<VmcIndex | null>(null);
  readonly status = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');
  readonly index = this.file.asReadonly();

  readonly blocked = computed<VmcBlock | null>(() => {
    if (this.state.view() === 'heights') return 'heights';
    if (this.state.baselineOn()) return 'baseline';
    return this.state.occurrence() !== 'off' && this.state.species() === 'h2o' ? 'occurrence' : null;
  });
  /** The chosen dataset is these photos: the IMAGE window is there without the switch. */
  readonly isDataset = computed(() => this.data.meta()?.id === VMC_DATASET);
  /** Switched on (or the chosen dataset) and able to act. */
  readonly on = computed(() => (this.state.vmcOn() || this.isDataset()) && !this.blocked());

  /** The photos whose day the selected dataset has, oldest first. */
  readonly available = computed<VmcImage[]>(() => {
    const images = this.file()?.images;
    if (!images || !this.on()) return [];
    const days = new Set(this.data.frames().map(f => f.date.slice(0, 10)));
    return images.filter(i => days.has(vmcDate(i)));
  });

  /** The day on screen (the shown one, so the photo changes together with the clouds). */
  readonly date = computed(() => {
    const shown = this.state.shownIndex();
    const frame = this.data.frames()[shown >= 0 ? shown : this.state.frameIndex()];
    return frame?.date.slice(0, 10) ?? null;
  });

  /** The photos of the shown day (none, one or two). */
  readonly today = computed(() => {
    const date = this.date();
    return this.available().filter(i => vmcDate(i) === date);
  });

  readonly current = computed<VmcImage | null>(() => {
    const today = this.today();
    return today[Math.min(this.state.vmcPick(), today.length - 1)] ?? null;
  });

  readonly previous = computed(() => this.neighbour(-1));
  readonly next = computed(() => this.neighbour(1));

  /** The photo closest in time to the shown day. */
  readonly nearest = computed<VmcImage | null>(() => {
    const date = this.date();
    if (!date) return null;
    const t = Date.parse(`${date}T12:00:00Z`);
    const gap = (i: VmcImage) => Math.abs(Date.parse(i.utc) - t);
    return this.available().reduce<VmcImage | null>((best, i) => (!best || gap(i) < gap(best) ? i : best), null);
  });

  /** Frame indices that have a photo, for the timeline's marks. */
  readonly markedFrames = computed(() => {
    // Single photos: one mark per day, on the one nearest in time
    if (this.state.shots()) return [...new Set(this.available().map(x => shotIndex(this.data.frames(), vmcDate(x), Date.parse(x.utc))))];
    const days = new Set(this.available().map(vmcDate));
    return this.data.frames().flatMap((f, i) => (days.has(f.date.slice(0, 10)) ? [i] : []));
  });

  /** Ask the globe or map to turn to a photo; without `force` only when it is out of sight. */
  readonly turnRequest = signal<{ image: VmcImage; force: boolean; nonce: number } | null>(null);
  /** A link opened with photos on: the globe starts turned to the first one. */
  private fromLink = false;

  constructor() {
    // The photos cover a small northern part of the planet: choosing the dataset turns the globe to them
    effect(() => {
      if (this.isDataset()) this.fromLink = true;
    });
    effect(() => {
      if (this.on() && this.status() === 'idle') queueMicrotask(() => void this.load());
    });
    effect(() => {
      const image = this.current();
      // Once the linked day is on screen and the list of photos is in
      if (!this.fromLink || this.status() !== 'ready' || this.state.shownIndex() < 0) return;
      // Only the linked day counts: without a photo there, a later one must not turn the globe by itself
      this.fromLink = false;
      // The globe turns to it (beside a single scan, to the scan); the 2D map shows the whole planet anyway
      if (image && (this.isDataset() || !this.state.shots())) untracked(() => this.turn(image, this.state.view() === 'globe'));
    });
  }

  openedFromLink(): void {
    this.fromLink = true;
  }

  turn(image: VmcImage, force = true): void {
    this.turnRequest.set({ image, force, nonce: Date.now() });
  }

  /** Move the timeline to a photo's day and show that photo. */
  go(image: VmcImage): void {
    const date = vmcDate(image);
    let frame = this.data.frames().findIndex(f => f.date.slice(0, 10) === date);
    if (frame < 0) return;
    if (this.state.shots()) frame = shotIndex(this.data.frames(), date, Date.parse(image.utc));
    this.state.playing.set(false);
    this.state.vmcPick.set(this.available().filter(i => vmcDate(i) === date).indexOf(image));
    this.state.setFrame(frame);
    // Nothing follows the photo (the switch is off, or another source is on the globe): turn to it, but beside single
    // scans or images leave the globe to the one on screen
    this.turn(image, !this.state.follow() || (!this.isDataset() && !this.state.shots()));
  }

  /** From a dataset without photo dates: open the showcase day. */
  async openShowcase(): Promise<void> {
    this.state.vmcPick.set(0);
    if (this.state.compareId()) await this.state.selectCompare(null);
    await this.state.selectDataset(SHOWCASE.dataset, SHOWCASE.date);
    const image = this.available().find(i => vmcDate(i) === SHOWCASE.date);
    if (image) this.go(image);
  }

  /** The showcase day, for the button's label. */
  readonly showcaseDate = SHOWCASE.date;

  /** Try a failed download again. */
  retry(): void {
    if (this.status() === 'error') this.status.set('idle');
  }

  private neighbour(dir: -1 | 1): VmcImage | null {
    const all = this.available();
    const current = this.current();
    if (current) return all[all.indexOf(current) + dir] ?? null;
    const date = this.date();
    if (!date) return null;
    return (dir < 0 ? [...all].reverse().find(i => vmcDate(i) < date) : all.find(i => vmcDate(i) > date)) ?? null;
  }

  private async load(): Promise<void> {
    if (this.status() !== 'idle') return;
    this.status.set('loading');
    try {
      const res = await fetch(`${VMC_DIR}index.json`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      this.file.set((await res.json()) as VmcIndex);
      this.status.set('ready');
    } catch (e) {
      console.warn('Could not load the VMC photos', e);
      this.status.set('error');
    }
  }
}
