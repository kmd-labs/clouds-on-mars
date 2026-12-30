import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { AcsProfile, ProfilesFile } from '../models/profiles.model';
import { CloudsDataService } from './clouds-data.service';
import { MarsStateService } from './mars-state.service';
import { shotIndex } from '../utils/shots';
import { SideWindowsService } from './side-windows.service';

/** The dataset made of these profiles (assets/data/profiles/index.json), and its folder. */
export const ACS_DATASET = 'acs-2025';

/** Why profiles cannot be shown with what is on screen. */
export type AcsBlock = 'heights' | 'baseline' | 'occurrence';

export const acsDate = (p: AcsProfile) => p.utc.slice(0, 10);

/**
 * ExoMars TGO ACS solar-occultation profiles: each is one place at one moment, never a map. Which one belongs to
 * the shown day, and the way to the others. The file is downloaded only when the profiles are asked for.
 */
@Injectable({ providedIn: 'root' })
export class AcsService {
  private readonly state = inject(MarsStateService);
  private readonly data = inject(CloudsDataService);
  private readonly windows = inject(SideWindowsService);

  private readonly file = signal<ProfilesFile | null>(null);
  readonly status = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');
  readonly index = this.file.asReadonly();

  readonly blocked = computed<AcsBlock | null>(() => {
    if (this.state.view() === 'heights') return 'heights';
    if (this.state.baselineOn()) return 'baseline';
    return this.state.occurrence() !== 'off' && this.state.species() === 'h2o' ? 'occurrence' : null;
  });
  /** The chosen dataset is these profiles: markers and window are there without the switch. */
  readonly isDataset = computed(() => this.data.meta()?.id === ACS_DATASET);
  /** Switched on (or the chosen dataset) and able to act. */
  readonly on = computed(() => (this.state.acsOn() || this.isDataset()) && !this.blocked());

  /** The profiles whose day the selected dataset has, oldest first. */
  readonly available = computed<AcsProfile[]>(() => {
    const all = this.file()?.profiles;
    if (!all || !this.on()) return [];
    const days = new Set(this.data.frames().map(f => f.date.slice(0, 10)));
    return all.filter(p => days.has(acsDate(p)));
  });

  /** The day on screen. */
  readonly date = computed(() => {
    const shown = this.state.shownIndex();
    const frame = this.data.frames()[shown >= 0 ? shown : this.state.frameIndex()];
    return frame?.date.slice(0, 10) ?? null;
  });

  /** The profiles of the shown day. */
  readonly today = computed(() => {
    const date = this.date();
    return this.available().filter(p => acsDate(p) === date);
  });

  readonly current = computed<AcsProfile | null>(() => {
    const today = this.today();
    return today[Math.min(this.state.acsPick(), today.length - 1)] ?? null;
  });

  readonly previous = computed(() => this.neighbour(-1));
  readonly next = computed(() => this.neighbour(1));

  /** The profile closest in time to the shown day. */
  readonly nearest = computed<AcsProfile | null>(() => {
    const date = this.date();
    if (!date) return null;
    const t = Date.parse(`${date}T12:00:00Z`);
    const gap = (p: AcsProfile) => Math.abs(Date.parse(p.utc) - t);
    return this.available().reduce<AcsProfile | null>((best, p) => (!best || gap(p) < gap(best) ? p : best), null);
  });

  /** Frame indices that have a profile, for the timeline's marks. */
  readonly markedFrames = computed(() => {
    // Single photos: one mark per day, on the one nearest in time
    if (this.state.shots()) return [...new Set(this.available().map(x => shotIndex(this.data.frames(), acsDate(x), Date.parse(x.utc))))];
    const days = new Set(this.available().map(acsDate));
    return this.data.frames().flatMap((f, i) => (days.has(f.date.slice(0, 10)) ? [i] : []));
  });

  /** Highest level of any profile, rounded up to 10 km: one altitude scale for all charts. */
  readonly ceiling = computed(() => Math.ceil(Math.max(10, ...(this.file()?.profiles ?? []).flatMap(p => p.alt)) / 10) * 10);

  /** Ask the globe or map to turn to a profile's place; without `force` only when it is out of sight. */
  readonly turnRequest = signal<{ profile: AcsProfile; force: boolean; nonce: number } | null>(null);
  /** The dataset was just chosen, or a link opened with profiles on: turn to the shown one. */
  private turnWhenShown = false;

  constructor() {
    effect(() => {
      if (!this.isDataset()) return;
      this.turnWhenShown = true;
      // The window of the chosen dataset is the one in front
      untracked(() => this.windows.raise('profile'));
    });
    effect(() => {
      if (this.on() && this.status() === 'idle') queueMicrotask(() => void this.load());
    });
    effect(() => {
      const profile = this.current();
      if (!this.turnWhenShown || this.status() !== 'ready' || this.state.shownIndex() < 0) return;
      this.turnWhenShown = false;
      // The 2D map shows the whole planet anyway
      if (profile) untracked(() => this.turn(profile, this.state.view() === 'globe'));
    });
  }

  openedFromLink(): void {
    this.turnWhenShown = true;
  }

  turn(profile: AcsProfile, force = true): void {
    this.turnRequest.set({ profile, force, nonce: Date.now() });
  }

  /** Move the timeline to a profile's day and show that profile. */
  go(profile: AcsProfile, force = false): void {
    const date = acsDate(profile);
    let frame = this.data.frames().findIndex(f => f.date.slice(0, 10) === date);
    if (frame < 0) return;
    if (this.state.shots()) frame = shotIndex(this.data.frames(), date, Date.parse(profile.utc));
    this.state.playing.set(false);
    this.state.acsPick.set(this.available().filter(p => acsDate(p) === date).indexOf(profile));
    this.state.setFrame(frame);
    this.turn(profile, force || !this.state.follow());
  }

  /** From a dataset without profile days: open the profiles' own dataset on its first one. */
  async openDataset(): Promise<void> {
    this.state.acsPick.set(0);
    if (this.state.compareId()) await this.state.selectCompare(null);
    await this.state.chooseDataset(ACS_DATASET);
    this.state.setFrame(0);
    this.turnWhenShown = true;
  }

  /** Try a failed download again. */
  retry(): void {
    if (this.status() === 'error') this.status.set('idle');
  }

  private neighbour(dir: -1 | 1): AcsProfile | null {
    const all = this.available();
    const current = this.current();
    if (current) return all[all.indexOf(current) + dir] ?? null;
    const date = this.date();
    if (!date) return null;
    return (dir < 0 ? [...all].reverse().find(p => acsDate(p) < date) : all.find(p => acsDate(p) > date)) ?? null;
  }

  private async load(): Promise<void> {
    if (this.status() !== 'idle') return;
    this.status.set('loading');
    try {
      this.file.set(await this.data.profiles(ACS_DATASET));
      this.status.set('ready');
    } catch (e) {
      console.warn('Could not load the ACS profiles', e);
      this.status.set('error');
    }
  }
}
