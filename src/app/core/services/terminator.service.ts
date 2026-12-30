import { Injectable, computed, effect, inject, linkedSignal, signal } from '@angular/core';
import { subsolarPoint } from '../utils/mars-clock';
import { CloudsDataService } from './clouds-data.service';
import { AcsService } from './acs.service';
import { MarsStateService } from './mars-state.service';
import { TwilightService } from './twilight.service';
import { VmcService } from './vmc.service';

/** Written by scripts/build-moments.mjs from the cached source files. */
const MOMENTS_URL = 'assets/data/moments.json';
const DAY_MS = 86400000;

interface MomentsFile {
  /** Per day, one [start, end] per orbit's scan. */
  iuvs: Record<string, [string, string][]>;
  /** Per day, one time per image. */
  exi: Record<string, string[]>;
}

export type MomentSource = 'vmc' | 'iuvs' | 'exi' | 'acs';

export interface Moment {
  /** The instant the boundary is drawn for (ms, UTC): the exposure, or the middle of a scan. */
  t: number;
  source: MomentSource;
  /** First and last integration of an IUVS orbit's scan. */
  scan?: [number, number];
}

/** Maps put together through a whole day at nearly the same local time: they have no single moment. */
export type DailyMap = 'marci' | 'tes' | 'moc' | 'mcs';
export type TerminatorBlock = 'heights' | 'baseline' | 'occurrence' | DailyMap;

/** The ultraviolet picture instruments behind each dataset. */
const UV: Record<string, ('iuvs' | 'exi')[]> = {
  'iuvs-2025': ['iuvs'],
  'iuvs-color-2025': ['iuvs'],
  'exi-2025': ['exi'],
  'mix-uv-2025': ['iuvs', 'exi'],
  'mix-2025': ['exi']
};
const DAILY: Record<string, DailyMap> = { 'marci-my36': 'marci', 'tes-my25': 'tes', 'moc-my25': 'moc', 'mcs-2025': 'mcs' };

/**
 * Which instant the day-night boundary belongs to: a VMC photo on screen wins, then the shown profile of the ACS
 * dataset (measured on the boundary itself); otherwise the ultraviolet pictures behind the shown day, one of which
 * can be picked. No time is ever estimated.
 */
@Injectable({ providedIn: 'root' })
export class TerminatorService {
  private readonly state = inject(MarsStateService);
  private readonly data = inject(CloudsDataService);
  private readonly vmc = inject(VmcService);
  private readonly acs = inject(AcsService);
  private readonly twilight = inject(TwilightService);

  private readonly file = signal<MomentsFile | null>(null);
  readonly status = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');

  private readonly uv = computed(() => {
    const id = this.data.meta()?.id ?? '';
    // Dust and CO2 of the merged set come from MCS alone
    if (id === 'mix-2025' && this.state.species() !== 'h2o') return [];
    return UV[id] ?? [];
  });

  /** The photo's own time counts where it is the map, and where the map has no exact times of its own. */
  private readonly photo = computed(() => (this.vmc.isDataset() || (this.vmc.on() && !this.uv().length) ? this.vmc.current() : null));

  /** Why the switch cannot act on what is on screen. */
  readonly blocked = computed<TerminatorBlock | null>(() => {
    if (this.state.view() === 'heights') return 'heights';
    if (this.state.baselineOn()) return 'baseline';
    if (this.state.occurrence() !== 'off' && this.state.species() === 'h2o') return 'occurrence';
    const id = this.data.meta()?.id;
    if (!id || this.uv().length) return null;
    // VMC photos over a daily map bring their own times
    if (this.vmc.on() && (this.vmc.status() !== 'ready' || this.vmc.available().length)) return null;
    return DAILY[id] ?? (id === 'mix-2025' ? 'mcs' : null);
  });

  /** Switched on and able to act. */
  readonly on = computed(() => this.state.terminatorOn() && !this.blocked() && this.state.entry() === null);

  /** The ultraviolet moments of the shown day, oldest first. */
  readonly dayMoments = computed<Moment[]>(() => {
    const file = this.file();
    const date = this.vmc.date();
    if (!file || !date) return [];
    const list: Moment[] = [];
    for (const source of this.uv()) {
      if (source === 'exi') for (const at of file.exi[date] ?? []) list.push({ t: Date.parse(at), source });
      else
        for (const [from, to] of file.iuvs[date] ?? []) {
          const scan: [number, number] = [Date.parse(from), Date.parse(to)];
          list.push({ t: (scan[0] + scan[1]) / 2, source, scan });
        }
    }
    return list.sort((a, b) => a.t - b.t);
  });

  /**
   * The chosen one among them. On another day or dataset it is the one nearest 12:00 UTC again, so that playing
   * through the days turns the boundary steadily instead of jumping with the hour of each day's first picture. With
   * twilight clouds on screen it is the scan that saw them: they lie just past that boundary.
   */
  readonly pick = linkedSignal<{ day: string; list: Moment[]; seen: number | null }, number>({
    source: () => {
      const clouds = this.twilight.halves().find(h => h.side !== 'right')?.day.clouds;
      return { day: `${this.data.meta()?.id}|${this.vmc.date()}`, list: this.dayMoments(), seen: clouds ? Date.parse(clouds[0].utc) : null };
    },
    computation: (now, previous) => {
      if (previous && previous.source.day === now.day && previous.source.seen === now.seen && previous.source.list.length === now.list.length) return previous.value;
      const { list, seen } = now;
      const within = seen === null ? -1 : list.findIndex(m => m.scan && m.scan[0] <= seen && seen <= m.scan[1]);
      if (within >= 0) return within;
      const fromNoon = (m: Moment) => Math.abs((m.t % DAY_MS) - DAY_MS / 2);
      return list.reduce((best, m, i) => (fromNoon(m) < fromNoon(list[best]) ? i : best), 0);
    }
  });

  /** Shot by shot the photo on screen is the moment, whatever else is shown with it. */
  private readonly shot = computed<Moment | null>(() => {
    if (!this.state.shots() || !this.uv().length) return null;
    const shown = this.state.shownIndex();
    const f = this.data.frames()[shown >= 0 ? shown : this.state.frameIndex()];
    if (!f) return null;
    const scan: [number, number] | undefined = f.scan && [Date.parse(f.scan[0]), Date.parse(f.scan[1])];
    return { t: Date.parse(f.date), source: this.uv()[0], scan };
  });

  readonly moment = computed<Moment | null>(() => {
    if (this.shot()) return this.shot();
    const photo = this.photo();
    if (photo) return { t: Date.parse(photo.utc), source: 'vmc' };
    if (this.acs.isDataset()) {
      const profile = this.acs.current();
      return profile && { t: Date.parse(profile.utc), source: 'acs' };
    }
    const list = this.dayMoments();
    return list[Math.min(this.pick(), list.length - 1)] ?? null;
  });

  /** The subsolar point to draw from, or null: nothing is drawn. */
  readonly sun = computed(() => {
    const m = this.on() ? this.moment() : null;
    return m ? subsolarPoint(m.t) : null;
  });

  constructor() {
    // Switching from days to single photos starts at the photo nearest to the moment looked at
    this.state.momentHint = day => {
      const clouds = this.twilight.halves().find(h => h.side !== 'right')?.day;
      if (clouds?.date === day) return Date.parse(clouds.clouds[0].utc);
      const m = this.on() && this.vmc.date() === day ? this.moment() : null;
      return m ? m.t : null;
    };
    effect(() => {
      if (this.on() && !this.state.shots() && this.uv().length && this.status() === 'idle') queueMicrotask(() => void this.load());
    });
  }

  step(delta: number): void {
    const n = this.dayMoments().length;
    if (n) this.pick.update(i => Math.max(0, Math.min(n - 1, i + delta)));
  }

  /** Try a failed download again. */
  retry(): void {
    if (this.status() === 'error') this.status.set('idle');
  }

  private async load(): Promise<void> {
    if (this.status() !== 'idle') return;
    this.status.set('loading');
    try {
      const res = await fetch(MOMENTS_URL);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      this.file.set((await res.json()) as MomentsFile);
      this.status.set('ready');
    } catch (e) {
      console.warn('Could not load the picture times', e);
      this.status.set('error');
    }
  }
}
