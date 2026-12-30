import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { CloudsDataService } from './clouds-data.service';
import { MarsStateService } from './mars-state.service';
import { ShapesService, OCC_H, OCC_NO_DATA, OCC_W } from './shapes.service';
import { CellValue, cellIndex, readCell } from '../utils/readout';
import { DatasetMeta } from '../models/clouds.model';

export interface Place {
  lat: number;
  lon: number;
}

/** Where the pin is on screen (CSS px); not visible behind the globe or off the map. */
export type PinListener = (x: number, y: number, visible: boolean) => void;

export type ReadoutValue = CellValue | { kind: 'picture' } | { kind: 'points' } | { kind: 'occurrence'; share: number | null } | { kind: 'error' };

/** What the tapped side of the screen shows. */
export interface ReadoutTarget {
  meta: DatasetMeta;
  /** -1: the comparison dataset has no frame for this day. */
  index: number;
  /** Single shots carry a time; a daily map only a date. */
  timed: boolean;
  /** Beside a single shot the other dataset shows its whole day. */
  wholeDay: boolean;
}

/**
 * The tapped place and its value. The value belongs to a key made of everything it depends on, so one that no longer
 * matches the screen is never shown: while the new one is read there is none.
 */
@Injectable({ providedIn: 'root' })
export class ReadoutService {
  private readonly data = inject(CloudsDataService);
  private readonly state = inject(MarsStateService);
  private readonly shapes = inject(ShapesService);

  readonly point = signal<Place | null>(null);
  /** The pin is right of the split-screen divider. */
  readonly rightSide = signal(false);

  private readonly compareOn = computed(() => (!!this.data.compareMeta() || this.state.comparePin() !== null) && !this.shapes.map());

  readonly target = computed<ReadoutTarget | null>(() => {
    const meta = this.data.meta();
    if (!meta || this.data.status() !== 'ready' || !meta.frames[this.state.frameIndex()]) return null;
    const index = this.state.frameIndex();
    if (!this.rightSide() || !this.compareOn()) return { meta, index, timed: !!meta.shots, wholeDay: false };
    const pin = this.state.comparePin();
    if (pin !== null) return meta.frames[pin] ? { meta, index: pin, timed: !!meta.shots, wholeDay: false } : null;
    const other = this.data.compareMeta();
    if (!other) return null;
    const date = meta.frames[index].date;
    const at = other.imagery ? other.frames.findIndex(f => f.date.slice(0, 10) === date.slice(0, 10)) : this.data.indexForDate(other, date);
    return { meta: other, index: at, timed: false, wholeDay: !!meta.shots };
  });

  private readonly key = computed(() => {
    const p = this.point();
    const t = this.target();
    if (!p || !t) return '';
    const occ = this.shapes.map();
    return [p.lat, p.lon, t.meta.folder, t.index, this.state.species(), this.state.gap(), this.state.windowDays(), this.state.baselineOn(),
      this.state.baselineWindow(), occ ? `${occ.cls}-${occ.period}-${occ.bin}` : '', this.state.reloadNonce()].join('|');
  });

  private readonly result = signal<{ key: string; value: ReadoutValue } | null>(null);
  /** Null while it is being read. */
  readonly value = computed(() => {
    const r = this.result();
    return r && r.key === this.key() ? r.value : null;
  });

  private readonly listeners = new Set<PinListener>();
  private last: [number, number, boolean] | null = null;

  constructor() {
    effect(() => {
      const key = this.key();
      // During playback nothing is read: the card says to pause
      if (!key || this.state.playing()) return;
      untracked(() => void this.read(key));
    });
  }

  open(place: Place): void {
    this.last = null;
    this.point.set(place);
  }

  close(): void {
    this.point.set(null);
    this.rightSide.set(false);
    this.last = null;
  }

  /** The globe, once per drawn frame while a place is pinned. */
  pin(x: number, y: number, visible: boolean): void {
    const l = this.last;
    if (l && Math.abs(l[0] - x) < 0.5 && Math.abs(l[1] - y) < 0.5 && l[2] === visible) return;
    this.last = [x, y, visible];
    for (const listener of this.listeners) listener(x, y, visible);
  }

  watch(listener: PinListener): () => void {
    this.listeners.add(listener);
    if (this.last) listener(...this.last);
    return () => this.listeners.delete(listener);
  }

  private async read(key: string): Promise<void> {
    const p = this.point()!;
    const t = this.target()!;
    let value: ReadoutValue;
    try {
      const map = this.shapes.map();
      if (map) {
        const byte = map.share[cellIndex(p.lat, p.lon, OCC_W, OCC_H)];
        value = { kind: 'occurrence', share: byte === OCC_NO_DATA ? null : byte / 254 };
      } else if (t.meta.points) value = { kind: 'points' };
      else if (t.index < 0) value = { kind: 'none' };
      else if (t.meta.imagery) value = { kind: 'picture' };
      else {
        const base = this.state.baselineOn() && !!t.meta.baseline;
        value = await readCell(this.data, {
          meta: t.meta,
          index: t.index,
          species: this.state.species(),
          // Beside a picture or the seasonal mean the gap switch is off (as in the day player)
          mode: this.state.baselineOn() || this.data.meta()!.imagery ? 'raw' : this.state.gap(),
          windowDays: this.state.windowDays(),
          baseline: base ? this.state.baselineWindow() : null,
          lat: p.lat,
          lon: p.lon
        });
      }
    } catch (e) {
      console.warn('Could not read the value', e);
      value = { kind: 'error' };
    }
    if (key === this.key()) this.result.set({ key, value });
  }
}
