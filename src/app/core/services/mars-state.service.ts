import { Injectable, computed, inject, signal } from '@angular/core';
import { CloudsDataService } from './clouds-data.service';
import { ComposeCounts, GapMode } from '../utils/compose';
import { BaselineWindow, Species } from '../models/clouds.model';
import { MapBox } from '../constants/map-places';
import { SHOTS_BY_DEFAULT, dayOf, hasTime, neighbourDay, shotIndex, utcMs } from '../utils/shots';
import type { WindLevel } from './wind.service';

/** What the stage shows: the 3D globe, the flat 2D map, or the latitude x height chart of MCS profiles. */
export type View = 'globe' | 'map' | 'heights';
/** The header pills' popovers (one open at a time). */
export type HeaderMenu = 'dataset' | 'analysis' | 'visual';

/** Datasets whose days have MCS vertical profiles (the "Cloud heights" view). */
export const HEIGHTS_DATASETS = ['mcs-2025', 'mix-2025'] as const;
/** Day the heights view opens on when it has to switch to MCS from a dataset that does not cover the current day. */
const HEIGHTS_START = '2025-11-15';

/** Colour scales: natural white clouds, or one of four value scales (see globe shader and legend). */
export type CloudStyle = 'natural' | 'ice' | 'viridis' | 'cividis' | 'bands';
export const STYLES: CloudStyle[] = ['natural', 'ice', 'viridis', 'cividis', 'bands'];

/** Basemap looks for the planet itself. */
export type Basemap = 'red' | 'contrast' | 'topo' | 'briefing' | 'briefing-mars' | 'none';
/** The order is also the globe shader's uBase. */
export const BASEMAPS: Basemap[] = ['red', 'contrast', 'topo', 'briefing', 'briefing-mars', 'none'];
/**
 * The two briefing styles ('briefing' is the blue one, 'briefing-mars' the red one): relief and contour lines
 * from the elevation grid, no surface texture, Ice and dust scales from dark to bright.
 */
export const isBriefing = (basemap: Basemap): boolean => basemap === 'briefing' || basemap === 'briefing-mars';

/** Cloud shapes that are detected automatically (see ShapesService). */
export type ShapeClass = 'disk' | 'wave';
/** Period of the occurrence map: the 30° Ls bin of the selected day, or the whole year. */
export type ShapePeriod = 'season' | 'year';

export interface Layers {
  clouds: boolean;
  caps: boolean;
  rovers: boolean;
  landers: boolean;
}

const ANIMATION_KEY = 'mars-clouds.animation';
const FOLLOW_KEY = 'mars-clouds.follow';
const EVENTS_KEY = 'mars-clouds.events';
/** A switch remembered in this browser; on unless it was switched off. */
function loadSwitch(key: string): boolean {
  try {
    return localStorage.getItem(key) !== 'off';
  } catch {
    return true;
  }
}

/** What a day shows: that day's observations, or the dataset's own average for the day's Ls window. */
export type DisplayMode = 'day' | 'base';
/** The choices of "Analysis": the two above, and one frame per scan or image where the dataset has them. */
export type AnalysisMode = DisplayMode | 'shot';
export const BASELINE_WINDOWS: readonly BaselineWindow[] = [10, 30];

/** What the baseline on screen is: its Ls window, window length, centre date (30-day set), and day counts. */
export interface BaselineInfo {
  lsFrom: number;
  lsTo: number;
  days: number;
  avgDays: number;
  window: BaselineWindow;
  date?: string;
}

/** Compare option that pins a day of the same dataset (the other options are dataset ids). */
export const COMPARE_DATE = '__date';

/** Playback speeds in days (frames) per second. */
export const SPEEDS = [0.5, 1, 3, 10] as const;
/** Rolling-window lengths offered for gap mode A. */
export const WINDOWS = [3, 5, 7] as const;
/** Tops of the colour scale offered for the relative UV cloud index (lower shows thin cloud better). */
export const INDEX_SCALES = [0.3, 0.5, 0.8] as const;

/**
 * The map as a fresh visit finds it (no state in the URL): the signals below start with these values, and
 * `applyStart()` puts them back when the landing page is left for the first time.
 */
export const DEFAULT_START = {
  dataset: 'mix-uv-2025',
  date: '2025-12-05',
  view: 'globe',
  displayMode: 'day',
  species: 'h2o',
  gapMode: 'E',
  style: 'ice',
  indexMax: 0.5,
  basemap: 'contrast',
  speed: 0.5,
  layers: { clouds: true, caps: false, rovers: true, landers: true },
  /** Globe camera over this place, also what a double-click (or the 0 key) returns to. */
  camera: { lat: 5, lon: 150 }
} as const;

/**
 * What a shared link means where it leaves a value out: the defaults of the versions that could write such links.
 * Do not change these along with DEFAULT_START.
 * `indexMax` is the exception: links made before the colour-scale choice were drawn with a top of 1, which is
 * no longer offered, so they open with 0.5.
 */
export const LINK_DEFAULTS = { dataset: 'marci-my36', date: '2021-07-05', gapMode: 'raw', style: 'bands', basemap: 'red', indexMax: 0.5 } as const;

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
  readonly speed = signal<number>(DEFAULT_START.speed);
  /** Days ease into each other (default); off: they change one by one. Remembered in this browser. */
  readonly animation = signal(loadSwitch(ANIMATION_KEY));
  /** The camera goes to where the picture on screen was taken (follow-camera.ts). Remembered in this browser. */
  readonly follow = signal(loadSwitch(FOLLOW_KEY));
  /** Events and seasons on the timeline and the planet. Remembered in this browser, not in the link. */
  readonly eventsOn = signal(loadSwitch(EVENTS_KEY));
  readonly style = signal<CloudStyle>(DEFAULT_START.style);
  readonly gapMode = signal<GapMode>(DEFAULT_START.gapMode);
  /** Top of the colour scale of the UV cloud index (hash `cs`; 0.5 is omitted). Other layers keep their own. */
  readonly indexMax = signal<number>(DEFAULT_START.indexMax);
  readonly windowDays = signal<number>(WINDOWS[1]);
  readonly layers = signal<Layers>({ ...DEFAULT_START.layers });
  readonly species = signal<Species>(DEFAULT_START.species);
  /** 'base' = seasonal baseline of the selected dataset (hash `m=base`). Ignored by the imagery dataset. */
  readonly displayMode = signal<DisplayMode>(DEFAULT_START.displayMode);
  /** The Ls window and day count of the baseline on screen (set by the globe). */
  readonly baselineInfo = signal<BaselineInfo | null>(null);
  /** Averaging window of the baseline (hash `bw=10`; 30 is the default and is omitted). */
  readonly baselineWindow = signal<BaselineWindow>(30);
  readonly basemap = signal<Basemap>(DEFAULT_START.basemap);
  /** Modelled wind streaks (hash `wnd=sfc|cld`): switched on, and at which height. Off by default. */
  readonly windOn = signal(false);
  readonly windLevel = signal<WindLevel>('cld');
  /** Opacity of the cloud maps and of the pictures, percent (hash `co`, `po`; 100 is omitted). */
  readonly cloudOpacity = signal(100);
  readonly photoOpacity = signal(100);
  readonly view = signal<View>(DEFAULT_START.view);
  /** Outlines around the shapes detected on the shown day (hash `sh=1`). Off by default. */
  readonly shapesOn = signal(false);
  /** Map of how often a shape appears, in place of the cloud layer (hash `oc=disk|wave`, `op=year`). */
  readonly shapeMap = signal<'off' | ShapeClass>('off');
  readonly shapePeriod = signal<ShapePeriod>('season');
  /** Mars Express VMC photos under the clouds (hash `ph`). Off by default. */
  readonly vmcOn = signal(false);
  /** The day-night boundary of the picture's moment (terminator.service.ts; hash `tn=1`). On by default. */
  readonly terminatorOn = signal(true);
  /** Which photo of a day that has two (hash `ph=2` is the second). */
  readonly vmcPick = signal(0);
  /** ExoMars TGO ACS profiles marked over the chosen dataset (hash `ac`). Off by default. */
  readonly acsOn = signal(false);
  /** Which profile of a day that has more than one (hash `ac=2` is the second). */
  readonly acsPick = signal(0);
  /** Set when opening the heights view switched the dataset to MCS (the view shows a one-line note). */
  readonly heightsNote = signal(false);
  /** Split-screen comparison: dataset shown right of the divider (null = off), divider position 0..1. */
  readonly compareId = signal<string | null>(null);
  /** Split-screen comparison with a pinned day of the same dataset: its frame index (null = off). */
  readonly comparePin = signal<number | null>(null);
  /** Frame whose chunk could not be downloaded (null = none); cleared by the next successful day. */
  readonly dayError = signal<number | null>(null);
  /** Bumped to make the globe load the selected day again after a failed download. */
  readonly reloadNonce = signal(0);
  /** Per-day cell counts of the composed map (set by the globe once the day is on screen). */
  readonly coverage = signal<ComposeCounts | null>(null);
  /** Calendar days without any observation that the last step or playback tick passed over. */
  readonly gapNotice = signal<{ from: string; to: string } | null>(null);
  /** The entry screen: the choice of look, then the story; null once the map is on screen. */
  readonly entry = signal<'look' | 'intro' | null>(null);
  /** The entry has been passed once in this visit, so it may be closed without choosing. */
  readonly entryDone = signal(false);
  readonly openMenu = signal<HeaderMenu | null>(null);
  /** Frame an area on the 2D map (old links to regional views; the nonce lets it be asked twice). */
  readonly focusRequest = signal<{ box: MapBox; nonce: number } | null>(null);

  focusBox(box: MapBox): void {
    this.focusRequest.set({ box, nonce: Date.now() });
  }
  /** Height (CSS px) of the bottom dock over the stage, so the globe can be framed above it. */
  readonly stageInsetBottom = signal(0);

  /** Rover or lander whose info card is open (id from core/constants/objects.ts). */
  readonly selected = signal<string | null>(null);
  /** Ask the globe to fly the camera to a site (the nonce lets the same site be requested twice). */
  readonly flyRequest = signal<{ lat: number; lon: number; altitude: number; nonce: number } | null>(null);

  flyTo(lat: number, lon: number, altitude: number): void {
    this.flyRequest.set({ lat, lon, altitude, nonce: Date.now() });
  }
  readonly split = signal(0.5);
  /** Index of the frame whose textures are on the globe (playback waits for it). */
  readonly shownIndex = signal(-1);

  /** The selected dataset is the daily false-colour picture set (no numeric values). */
  readonly isImagery = computed(() => !!this.data.meta()?.imagery);
  /** The selected dataset is single profiles: there is no map layer and no coverage. */
  readonly isPoints = computed(() => !!this.data.meta()?.points);
  /** The seasonal baseline is what the map shows now. */
  readonly baselineOn = computed(() => this.displayMode() === 'base' && !this.isImagery() && !!this.data.meta()?.baseline);

  // ---- shot by shot (utils/shots.ts)

  /** Shot by shot (true) or day by day (false), as last chosen in this visit; null: the dataset's own default. */
  readonly shotPick = signal<boolean | null>(null);
  /** The dataset a link opened day by day by leaving `m` out, until another one is chosen (url-state.service.ts). */
  readonly linkDays = signal<string | null>(null);
  /** The frames on screen are single scans or images. */
  readonly shots = computed(() => !!this.data.meta()?.shots);
  readonly shotsOffered = computed(() => !!this.data.summary(this.datasetId() ?? '')?.shots);
  readonly analysisMode = computed<AnalysisMode>(() => (this.baselineOn() ? 'base' : this.shots() ? 'shot' : 'day'));
  /** What one shot of the chosen dataset is. */
  readonly shotKind = computed<'scan' | 'image'>(() => (this.datasetId()?.startsWith('exi') ? 'image' : 'scan'));
  /** Gap filling as it acts: none on a single photo. The chosen mode stays for the day maps. */
  readonly gap = computed<GapMode>(() => (this.shots() ? 'raw' : this.gapMode()));
  /** The occurrence map as it acts: not beside single photos. */
  readonly occurrence = computed(() => (this.shots() ? 'off' : this.shapeMap()));
  /** The day a switch to single photos asked for had none: which one is shown instead. */
  readonly shotDayNotice = signal<{ asked: string; shown: string } | null>(null);
  /** Bumped by every step and play press of the visitor (not by playback): the globe may turn to the photo again. */
  readonly followNonce = signal(0);
  /** The instant looked at on a day (ms), if something on screen says one (set by TerminatorService). */
  momentHint: (day: string) => number | null = () => null;

  private wantsShots(id: string): boolean {
    const s = this.data.summary(id);
    if (!s?.shots) return false;
    // A seasonal average is made of days (the pictures have none)
    if (this.displayMode() === 'base' && s.kind !== 'imagery') return false;
    return this.shotPick() ?? (this.linkDays() !== id && SHOTS_BY_DEFAULT.has(id));
  }

  async setAnalysis(mode: AnalysisMode): Promise<void> {
    if (mode !== 'base') this.shotPick.set(mode === 'shot');
    this.displayMode.set(mode === 'base' ? 'base' : 'day');
    await this.applyVariant();
  }

  private variantRequest = 0;

  /** Load the set of frames the mode asks for and stay on the same day. */
  private async applyVariant(): Promise<void> {
    const id = this.datasetId();
    const request = ++this.variantRequest;
    if (!id || this.data.meta()?.id !== id) return;
    const want = this.wantsShots(id);
    if (want === this.shots()) return;
    let meta;
    try {
      meta = await this.data.loadFrames(id, want);
    } catch (e) {
      console.error(e);
      return;
    }
    if (request !== this.variantRequest || this.datasetId() !== id) return;
    const frames = this.data.frames();
    const current = frames[this.frameIndex()];
    const pin = this.comparePin();
    const pinned = pin === null ? null : frames[pin];
    const at = (date: string) => {
      const day = dayOf(date);
      return shotIndex(meta.frames, day, want ? this.momentHint(day) : null);
    };
    const next = current ? at(current.date) : meta.frames.length - 1;
    this.playing.set(false);
    this.shownIndex.set(-1);
    this.gapNotice.set(null);
    this.data.meta.set(meta);
    this.frameIndex.set(next);
    this.comparePin.set(pinned ? at(pinned.date) : null);
    this.noteDay(want && current ? dayOf(current.date) : null);
    this.followNonce.update(n => n + 1);
  }

  private noteDay(asked: string | null, index = this.frameIndex()): void {
    const frame = this.data.frames()[index];
    const shown = frame ? dayOf(frame.date) : null;
    this.shotDayNotice.set(asked && shown && asked !== shown ? { asked, shown } : null);
  }

  readonly frameCount = computed(() => this.data.frames().length);
  readonly frame = computed(() => this.data.frames()[this.frameIndex()] ?? null);
  /** Species the selected dataset measures (water ice always; dust and CO2 only from MCS). */
  readonly availableSpecies = computed<Species[]>(() => {
    const planes = this.data.meta()?.encoding.planes ?? [];
    return ['h2o', ...(planes.includes('co2') ? ['co2' as const] : []), ...(planes.includes('dust') ? ['dust' as const] : [])];
  });

  private gapBeforeTes: GapMode | null = null;

  /**
   * A dataset picked in the menu. TES sees about a tenth of the planet a day, and the filling modes take the rest
   * from another instrument and other years: it opens on what was measured, and the gap mode chosen before comes
   * back on leaving it. The 2001 samples open on a day with both of them complete.
   */
  chooseDataset(id: string): Promise<void> {
    const from = this.datasetId();
    if (id === from) return Promise.resolve();
    if (id === 'tes-my25') {
      this.gapBeforeTes = this.gapMode();
      this.gapMode.set('raw');
    } else if (from === 'tes-my25') {
      if (this.gapBeforeTes && this.gapMode() === 'raw') this.gapMode.set(this.gapBeforeTes);
      this.gapBeforeTes = null;
    }
    const sample2001 = id === 'tes-my25' || id === 'moc-my25';
    return this.selectDataset(id, sample2001 && !this.frame()?.date.startsWith('2001-') ? '2001-01-13' : null);
  }

  /** Switch dataset, staying near `date` (or the current day) when the new dataset covers it. */
  async selectDataset(id: string, date?: string | null): Promise<void> {
    if (id === this.datasetId()) return;
    // A single photo stands for its day when the next set of frames is made of days
    const keepDate = date ?? (this.shots() ? this.frame()?.date.slice(0, 10) : this.frame()?.date);
    // Between two sets of single photos the instant is kept too: the next one opens at its photo nearest in time
    const keepAt = !date && this.shots() && this.frame() ? utcMs(this.frame()!.date) : null;
    if (id !== this.linkDays()) this.linkDays.set(null);
    this.playing.set(false);
    this.shownIndex.set(-1);
    this.comparePin.set(null);
    this.gapNotice.set(null);
    this.shotDayNotice.set(null);
    this.datasetId.set(id);
    // A comparison the new dataset cannot keep (itself, pictures, no common days) is switched off
    const other = this.compareId();
    if (other && !this.data.canCompare(id, other)) void this.selectCompare(null);
    await this.data.select(id, this.wantsShots(id));
    if (!this.availableSpecies().includes(this.species())) this.species.set('h2o');
    // Single profiles have no map: an occurrence map left on would look like one of theirs
    if (this.isPoints()) this.shapeMap.set('off');
    this.baselineInfo.set(null);
    // Stay near the same Earth date when switching between datasets that overlap; else start at the end
    const frames = this.data.frames();
    const t = keepDate ? Date.parse(keepDate) : NaN;
    let idx = frames.length - 1;
    const period = this.data.summary(id)!;
    if (this.shots() && keepDate && dayOf(keepDate) >= dayOf(period.from) && dayOf(keepDate) <= dayOf(period.to)) {
      // The very shot of a link, else one of that day (or of the nearest day with single photos, and say so)
      const day = dayOf(keepDate);
      const exact = frames.findIndex(f => f.id === keepDate);
      idx = exact >= 0 ? exact : shotIndex(frames, day, hasTime(keepDate) ? utcMs(keepDate) : (keepAt ?? this.momentHint(day)));
      this.noteDay(day, idx);
    } else if (!Number.isNaN(t) && t >= Date.parse(frames[0].date) && t <= Date.parse(frames[frames.length - 1].date)) {
      idx = frames.reduce((best, f, i) => (Math.abs(Date.parse(f.date) - t) < Math.abs(Date.parse(frames[best].date) - t) ? i : best), 0);
    }
    this.frameIndex.set(Math.max(0, idx));
  }

  /** The landing page's image, fonts and figures are ready: the app can start loading the map behind it. */
  readonly introReady = signal(false);
  /** A visit that began on the landing page and has not opened the map yet. */
  freshStart = false;
  private mapLoad: Promise<void> | null = null;

  /** Load the starting map behind the landing page (once; again after a failed download). */
  prepareMap(): Promise<void> {
    return (this.mapLoad ??= (async () => {
      await this.data.init();
      if (this.data.index()) await this.applyStart();
      else this.mapLoad = null;
    })());
  }

  /** Put the map into its starting state. */
  async applyStart(): Promise<void> {
    const d = DEFAULT_START;
    this.playing.set(false);
    this.view.set(d.view);
    this.displayMode.set(d.displayMode);
    this.shotPick.set(null);
    this.linkDays.set(null);
    this.baselineWindow.set(30);
    this.species.set(d.species);
    this.gapMode.set(d.gapMode);
    this.style.set(d.style);
    this.indexMax.set(d.indexMax);
    this.basemap.set(d.basemap);
    this.speed.set(d.speed);
    this.layers.set({ ...d.layers });
    this.windOn.set(false);
    this.windLevel.set('cld');
    this.cloudOpacity.set(100);
    this.photoOpacity.set(100);
    this.shapesOn.set(false);
    this.shapeMap.set('off');
    this.shapePeriod.set('season');
    this.vmcOn.set(false);
    this.vmcPick.set(0);
    this.acsOn.set(false);
    this.acsPick.set(0);
    this.comparePin.set(null);
    if (this.compareId()) void this.selectCompare(null);
    await this.selectDataset(d.dataset, d.date);
    const meta = this.data.meta();
    const i = meta?.id === d.dataset ? this.data.indexForDate(meta, d.date) : -1;
    if (i >= 0) this.setFrame(i);
  }

  /**
   * Open the "Cloud heights (MCS)" view (also the entry point for the landing page). Only MCS has vertical
   * profiles, so any other dataset is replaced by mcs-2025 (staying near the current date when covered).
   */
  async openHeights(): Promise<void> {
    this.selected.set(null);
    this.view.set('heights');
    const id = this.datasetId();
    const ok = !!id && (HEIGHTS_DATASETS as readonly string[]).includes(id);
    this.heightsNote.set(!ok);
    if (!ok) {
      const keep = this.frame()?.date;
      await this.selectDataset('mcs-2025');
      // The previous day is not covered by MCS (selectDataset fell back to the last day): open on a representative day
      const now = this.frame()?.date;
      const meta = this.data.meta();
      const start = meta ? this.data.indexForDate(meta, HEIGHTS_START) : -1;
      if (start >= 0 && now && (!keep || Math.abs(Date.parse(now) - Date.parse(keep)) > 2 * 86400000)) this.frameIndex.set(start);
    }
  }

  async selectCompare(id: string | null): Promise<void> {
    this.compareId.set(id);
    if (id) this.comparePin.set(null);
    await this.data.selectCompare(id);
  }

  setLayer(key: keyof Layers, on: boolean): void {
    this.layers.update(l => ({ ...l, [key]: on }));
  }

  /** UTC date (ISO) of a frame of the selected dataset. */
  dateAt(index: number): string | null {
    return this.data.frames()[index]?.date ?? null;
  }

  /** Compare the current day with a pinned day of the same dataset (the pin starts at the current day). */
  pinDate(index = this.frameIndex()): void {
    this.compareId.set(null);
    void this.data.selectCompare(null);
    this.comparePin.set(Math.max(0, Math.min(this.frameCount() - 1, index)));
  }

  stepPin(delta: number): void {
    const p = this.comparePin();
    const n = this.frameCount();
    if (p === null || !n) return;
    this.comparePin.set(Math.max(0, Math.min(n - 1, p + delta)));
  }

  setFrame(i: number): void {
    const n = this.frameCount();
    if (!n) return;
    this.followNonce.update(v => v + 1);
    this.goto(Math.max(0, Math.min(n - 1, Math.round(i))));
  }

  step(delta: number): void {
    this.followNonce.update(v => v + 1);
    this.advance(delta);
  }

  /** The playback clock's own step. */
  advance(delta: number): void {
    const n = this.frameCount();
    if (!n) return;
    this.goto((this.frameIndex() + delta + n) % n);
  }

  /** The larger step: to the neighbouring day when the frames are single photos, else a week. */
  leap(dir: -1 | 1): void {
    if (!this.shots()) return this.step(7 * dir);
    const i = neighbourDay(this.data.frames(), this.frameIndex(), dir);
    this.setFrame(i >= 0 ? i : dir > 0 ? 0 : this.frameCount() - 1);
  }

  /** Nearest frame before (-1) or after (+1) the current one with observations; false when there is none. */
  jumpToObservation(dir: -1 | 1): boolean {
    const frames = this.data.frames();
    // Every single photo is an observation: the double arrows go a day further instead
    if (this.shots()) {
      const i = neighbourDay(frames, this.frameIndex(), dir);
      if (i >= 0) this.setFrame(i);
      return i >= 0;
    }
    for (let i = this.frameIndex() + dir; i >= 0 && i < frames.length; i += dir) {
      if (frames[i].coverage > 0 || this.isPoints()) {
        this.goto(i);
        return true;
      }
    }
    return false;
  }

  /** Is there a frame with coverage > 0 in that direction? */
  hasObservation(dir: -1 | 1): boolean {
    const frames = this.data.frames();
    if (this.shots()) return neighbourDay(frames, this.frameIndex(), dir) >= 0;
    for (let i = this.frameIndex() + dir; i >= 0 && i < frames.length; i += dir) if (frames[i].coverage > 0 || this.isPoints()) return true;
    return false;
  }

  /**
   * Move to a frame and note the calendar days without observations that were passed over (frames are
   * only written for days with data, so a hole between two neighbours is a run of unobserved days).
   */
  private goto(next: number): void {
    const prev = this.frameIndex();
    const frames = this.data.frames();
    let notice: { from: string; to: string } | null = null;
    const near = () => (this.shots() ? Math.abs(Date.parse(frames[next].date) - Date.parse(frames[prev].date)) <= 7.5 * 86400000 : Math.abs(next - prev) <= 7);
    if (next !== prev && frames[prev] && frames[next] && near()) {
      const lo = Math.min(prev, next);
      const hi = Math.max(prev, next);
      const day = (d: string) => Math.floor(Date.parse(d) / 86400000);
      for (let k = lo; k < hi; k++) {
        const a = day(frames[k].date);
        const b = day(frames[k + 1].date);
        if (b - a > 1) {
          const iso = (n: number) => new Date(n * 86400000).toISOString().slice(0, 10);
          notice = { from: iso(a + 1), to: iso(b - 1) };
          break;
        }
      }
    }
    this.gapNotice.set(notice);
    this.shotDayNotice.set(null);
    this.frameIndex.set(next);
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
        this.goto(i);
        return true;
      }
    }
    return false;
  }

  setAnimation(on: boolean): void {
    this.animation.set(on);
    this.saveSwitch(ANIMATION_KEY, on);
  }

  setFollow(on: boolean): void {
    this.follow.set(on);
    this.saveSwitch(FOLLOW_KEY, on);
    // Switching on goes to the present picture at once
    if (on) this.followNonce.update(v => v + 1);
  }

  setEvents(on: boolean): void {
    this.eventsOn.set(on);
    this.saveSwitch(EVENTS_KEY, on);
  }

  private saveSwitch(key: string, on: boolean): void {
    try {
      localStorage.setItem(key, on ? 'on' : 'off');
    } catch {
      // localStorage unavailable: for this visit only
    }
  }

  togglePlay(): void {
    this.playing.update(p => !p);
    // Pressing play (not pause) lets the globe follow the photos again
    if (this.playing()) this.followNonce.update(v => v + 1);
  }

  private readonly playListeners = new Set<(position: number | null) => void>();
  private playPosition: number | null = null;

  /**
   * The playback clock's position in frames (null when paused), once per drawn frame. A plain callback, not a
   * signal: whatever follows it moves without change detection. Returns the unsubscribe function.
   */
  onPlayPosition(listener: (position: number | null) => void): () => void {
    this.playListeners.add(listener);
    return () => this.playListeners.delete(listener);
  }

  emitPlayPosition(position: number | null): void {
    if (position === this.playPosition) return;
    this.playPosition = position;
    this.playListeners.forEach(l => l(position));
  }
}
