import { Component, ElementRef, HostListener, afterNextRender, effect, untracked, computed, inject, signal, viewChild } from '@angular/core';
import { LucideAngularModule, ArrowRight, X, ExternalLink } from 'lucide-angular';
import { I18nService } from '../../core/i18n/i18n.service';
import { Lang } from '../../core/i18n/i18n.types';
import { marsClock } from '../../core/utils/mars-clock';
import { northernSeason } from '../../core/utils/mars-season';
import { DEFAULT_START, MarsStateService } from '../../core/services/mars-state.service';
import { CloudsDataService } from '../../core/services/clouds-data.service';
import { ANALOGUES, CIRCULATION, GLANCE, HEIGHTS } from '../../core/constants/earth-mars';
import { CREDITS, DATASET_ROWS, GAP_MODES, INSTRUMENT_NOTES, InstrumentNote, LAYERS, LIMITATIONS, PIPELINE, PRODUCT_NOTES, QUALITY, SHAPES, TOPICS } from '../../core/constants/science';
import { REFERENCES } from '../../core/constants/references';
import { WIND_LAYER_READY } from '../../core/services/wind.service';
import { COLOUR_SCALE, CYCLE, DAY_PANELS } from '../../core/constants/figures-data';
import { CitedComponent, followedCite } from '../cited/cited.component';

/** The landing slides up to reveal the map (ms; the SCSS uses the same). */
const EXPLORE_MS = 700;
/** Width (px) of the hero text column, so the live globe sits beside it. */
const HERO_W = 600;

/** Geometry of the circulation schematic: a meridian half-disc (planet) with an exaggerated atmosphere shell. */
const C = { x: 40, y: 100, ground: 56, low: 64, high: 82, shell: 90 };

const px = (r: number, deg: number) => +(C.x + r * Math.cos((deg * Math.PI) / 180)).toFixed(1);
const py = (r: number, deg: number) => +(C.y - r * Math.sin((deg * Math.PI) / 180)).toFixed(1);
const arc = (r: number, from: number, to: number) => `M${px(r, from)} ${py(r, from)} A${r} ${r} 0 0 ${to > from ? 0 : 1} ${px(r, to)} ${py(r, to)}`;
const rad = (r1: number, r2: number, deg: number) => `M${px(r1, deg)} ${py(r1, deg)} L${px(r2, deg)} ${py(r2, deg)}`;

/** One circulation cell: air rises at `rise` (latitude, degrees), flows aloft to `sink`, descends, returns along the surface. */
function cell(rise: number, sink: number): { aloft: string; surface: string; links: string } {
  return { aloft: arc(C.high, rise, sink), surface: arc(C.low, sink, rise), links: rad(C.low, C.high, rise) + rad(C.low, C.high, sink) };
}

const GEO = {
  earth: [cell(0, 30), cell(60, 30), cell(60, 90), cell(0, -30), cell(-60, -30), cell(-60, -90)],
  mars: [cell(-20, 60)],
  /** Label anchor (just outside the shell) at a latitude. */
  label: (deg: number) => ({ x: px(C.shell + 6, deg), y: py(C.shell + 6, deg) + 3 }),
  planet: `M${C.x} ${C.y - C.ground} A${C.ground} ${C.ground} 0 0 1 ${C.x} ${C.y + C.ground}Z`,
  shell: `M${C.x} ${C.y - C.shell} A${C.shell} ${C.shell} 0 0 1 ${C.x} ${C.y + C.shell}`
};

/** The day the hero globe shows: MARCI MY36 near Ls 80°, the latest 30-day window of the aphelion season whose maps cover every longitude (the belt is weaker before, the source maps have gaps after). */
const HERO_DAY = { dataset: DEFAULT_START.dataset, date: '2021-08-08' };

/** Aphelion, in solar longitude. */
const LS_APHELION = 71;

const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (m, k) => String(values[k] ?? m));

/** Ls of perihelion (closest to the Sun); aphelion is 180° later (Ls ≈ 71°). */
const LS_PERIHELION = 251;
/** Orbit diagram (viewBox 260 × 200): semi-major axis, and the eccentricity drawn (real: 0.093; exaggerated for legibility). */
const ORB = { cx: 130, cy: 100, a: 100, e: 0.2 };

const f1 = (n: number) => +n.toFixed(1);

/**
 * Geometry of the orbit diagram, seen from above the north pole (counter-clockwise motion), with perihelion on the left.
 * Position at Ls: true anomaly = Ls - 251°, radius from the Sun r = p / (1 + e cos(anomaly)).
 */
function buildOrbit(todayLs: number) {
  const { cx, cy, a, e } = ORB;
  const b = a * Math.sqrt(1 - e * e);
  const p = a * (1 - e * e);
  const sx = cx - a * e; // the Sun sits at a focus, on the perihelion side
  const at = (ls: number, scale = 1) => {
    const nu = ((ls - LS_PERIHELION) * Math.PI) / 180;
    const phi = Math.PI + nu;
    const r = (p / (1 + e * Math.cos(nu))) * scale;
    return { x: f1(sx + r * Math.cos(phi)), y: f1(cy - r * Math.sin(phi)) };
  };
  const spoke = (ls: number) => {
    const end = at(ls, 1.13);
    return { ls, x2: end.x, y2: end.y, label: at(ls, 1.27) };
  };
  return {
    rx: f1(a),
    ry: f1(b),
    cx,
    cy,
    sun: { x: f1(sx), y: cy },
    peri: { x: f1(cx - a), y: cy },
    aph: { x: f1(cx + a), y: cy },
    mars: at(todayLs),
    spokes: [0, 90, 180, 270].map(spoke),
    /** Season names at the middle of each quarter of the orbit (Ls 45, 135, 225, 315). */
    seasons: [45, 135, 225, 315].map(ls => at(ls, 0.5))
  };
}

interface DatasetRow {
  id: string;
  quantity: { en: string; pl: string };
  from: string;
  to: string;
  days: number;
  /** Mean share of grid cells observed per day; null for the picture dataset. */
  coverage: number | null;
}

/**
 * The landing page over the live globe: title and "Open the map", then the clouds, the comparison with Earth,
 * the data and method, and the limitations with the bibliography. While it is open the globe shows the MARCI
 * 30-day seasonal mean near aphelion; closing it puts the map back exactly as it was.
 */
@Component({
  selector: 'app-entry',
  standalone: true,
  imports: [LucideAngularModule, CitedComponent],
  templateUrl: './entry.component.html',
  styleUrl: './entry.component.scss'
})
export class EntryComponent {
  readonly i18n = inject(I18nService);
  readonly state = inject(MarsStateService);
  private readonly data = inject(CloudsDataService);
  readonly icons = { ArrowRight, X, ExternalLink };

  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');

  readonly topics = TOPICS;
  readonly shapes = SHAPES;
  readonly glance = GLANCE;
  readonly heights = HEIGHTS;
  readonly heightTicks = [0, 20, 40, 60, 80, 100];
  readonly analogues = ANALOGUES;
  readonly circulation = CIRCULATION;
  readonly instruments = INSTRUMENT_NOTES;
  readonly products = PRODUCT_NOTES;
  readonly pipeline = PIPELINE.filter(p => WIND_LAYER_READY || !p.wind);
  readonly layers = LAYERS;
  readonly quality = QUALITY;
  readonly gapModes = GAP_MODES;
  readonly limitations = LIMITATIONS;
  readonly credits = CREDITS;
  readonly refs = REFERENCES;
  readonly geo = GEO;

  // ---- figures made from the shipped data (scripts/build-figures.mjs); axes and labels are drawn here
  readonly scale = COLOUR_SCALE;
  readonly cycle = CYCLE;
  readonly day = DAY_PANELS;
  readonly aphelionPct = (LS_APHELION / 360) * 100;
  readonly latTicks = [60, 30, 0, -30, -60];
  readonly dayPanels = [
    { id: 'day-exi', name: 'exi' },
    { id: 'day-iuvs', name: 'iuvs' },
    { id: 'day-iuvs-colour', name: 'colour' },
    { id: 'day-mcs', name: 'mcs' }
  ] as const;

  latLabel(lat: number): string {
    return `${Math.abs(lat)}°${lat > 0 ? 'N' : lat < 0 ? 'S' : ''}`;
  }

  monthYear(iso: string): string {
    return new Intl.DateTimeFormat(this.i18n.t().htmlLang, { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso));
  }

  /** Mars's date today (read once when the landing opens). */
  private readonly clock = marsClock(Date.now());
  /** "Mars today": Ls, Martian Year, northern season and sol of the year. */
  readonly now = computed(() => {
    const t = this.i18n.t();
    const c = this.clock;
    return {
      ls: `${Math.floor(c.ls)}°`,
      line: fill(t.landing.today.line, { my: c.my, season: t.seasonsNorthern[northernSeason(c.ls)], sol: c.solOfYear })
    };
  });
  /** Orbit diagram geometry (the same for every language). */
  readonly orbit = buildOrbit(this.clock.ls);
  readonly orbitSeasons = ['spring', 'summer', 'autumn', 'winter'] as const;

  readonly lang = computed(() => (this.i18n.lang() === 'pl' ? 'pl' : 'en'));
  readonly leaving = signal(false);
  readonly scrolled = signal(false);
  /** The section under the top bar (highlighted in the bar's navigation). */
  readonly activeSection = signal<string | null>(null);

  readonly sections = computed(() => {
    const n = this.i18n.t().landing.nav;
    return [
      { id: 'top', label: n.overview },
      { id: 'clouds', label: n.clouds },
      { id: 'earth', label: n.earth },
      { id: 'data', label: n.data },
      { id: 'references', label: n.refs }
    ];
  });

  // ---- periods and counts: read from the shipped data (datasets/index.json)
  readonly statsStatus = signal<'loading' | 'ready' | 'error'>('loading');

  readonly datasetRows = computed<DatasetRow[]>(() => {
    const all = this.data.index()?.datasets ?? [];
    return DATASET_ROWS.flatMap(row => {
      const d = all.find(x => x.id === row.id);
      if (!d) return [];
      return [{ ...row, from: d.from.slice(0, 10), to: d.to.slice(0, 10), days: d.stats?.days ?? d.frames, coverage: d.stats?.meanCoverage ?? null }];
    });
  });

  /** The two periods of the data: the MARCI archive ("2021–22") and the recent datasets ("October – December 2025"). */
  private readonly periods = computed(() => {
    const all = this.data.index()?.datasets ?? [];
    const archive = all.filter(d => d.group === 'archive').flatMap(d => [d.from, d.to]).sort();
    const recent = all.filter(d => d.group === 'recent').flatMap(d => [d.from, d.to]).sort();
    if (!archive.length || !recent.length) return null;
    const y = (iso: string) => new Date(iso).getUTCFullYear();
    const month = new Intl.DateTimeFormat(this.i18n.t().htmlLang, { month: 'long', year: 'numeric', timeZone: 'UTC' });
    return {
      archive: `${y(archive[0])}–${String(y(archive[archive.length - 1])).slice(2)}`,
      recent: month.formatRange(new Date(recent[0]), new Date(recent[recent.length - 1])),
      last: [archive[archive.length - 1], recent[recent.length - 1]].sort()[1].slice(0, 10)
    };
  });

  readonly lead = computed(() => fill(this.i18n.t().landing.lead, this.periods() ?? { archive: '…', recent: '…' }));
  readonly byline = computed(() => {
    const p = this.periods();
    return p ? fill(this.i18n.t().landing.byline, { date: this.date(p.last) }) : 'KMD Labs';
  });

  /** Caption of the globe behind the hero: what it shows right now, from the state. */
  readonly globeCaption = computed(() => {
    const g = this.i18n.t().landing;
    if (this.state.datasetId() !== HERO_DAY.dataset) return '';
    const info = this.state.baselineOn() ? this.state.baselineInfo() : null;
    const day = info?.date ?? (this.state.baselineOn() ? undefined : this.state.frame()?.date);
    if (!day) return '';
    const c = marsClock(Date.parse(day));
    return fill(info ? g.globeMean : g.globeDay, { date: this.date(day), my: c.my, ls: Math.round(c.ls) });
  });

  /** The map state the landing found, put back when it closes. */
  private readonly saved = this.snapshot();
  private readonly heroReady: Promise<void>;

  constructor() {
    this.heroReady = this.showHeroGlobe();
    // The hero's own day is set once the dataset is on the globe (on a first visit the app is still opening it)
    const heroDay = effect(() => {
      const meta = this.data.meta();
      if (meta?.id !== HERO_DAY.dataset || this.state.shownIndex() < 0) return;
      heroDay.destroy();
      if (this.state.entry() === null || this.leaving()) return;
      untracked(() => this.state.setFrame(this.data.indexForDate(meta, HERO_DAY.date)));
    });
    // The hero text covers the left of the stage: the live globe sits beside it
    queueMicrotask(() => this.updateInset());
    void this.loadStats();
    afterNextRender(() => this.scroller()?.nativeElement.focus({ preventScroll: true }));
  }

  private snapshot() {
    const s = this.state;
    return {
      datasetId: s.datasetId(),
      frameIndex: s.frameIndex(),
      displayMode: s.displayMode(),
      baselineWindow: s.baselineWindow(),
      style: s.style(),
      gapMode: s.gapMode(),
      species: s.species(),
      layers: s.layers(),
      windOn: s.windOn(),
      view: s.view(),
      compareId: s.compareId(),
      comparePin: s.comparePin()
    };
  }

  /** A full, smooth picture for the hero: the MARCI 30-day seasonal mean near aphelion, natural colours. */
  private async showHeroGlobe(): Promise<void> {
    const s = this.state;
    s.playing.set(false);
    s.selected.set(null);
    s.view.set('globe');
    s.displayMode.set('base');
    s.baselineWindow.set(30);
    s.style.set('natural');
    s.gapMode.set('raw');
    s.species.set('h2o');
    s.windOn.set(false);
    s.layers.update(l => ({ ...l, clouds: true, caps: true, rovers: false, landers: false }));
    s.comparePin.set(null);
    // The default framing has Tharsis in view
    s.resetView();
    if (this.saved.compareId) void s.selectCompare(null);
    // On a fresh visit no dataset is selected yet: the app opens this very day itself
    if (this.saved.datasetId === null) return;
    await s.selectDataset(HERO_DAY.dataset, HERO_DAY.date);
  }

  /** Put the map back as it was before the landing opened (dataset and day included). */
  private async restore(): Promise<void> {
    await this.heroReady;
    const s = this.state;
    const v = this.saved;
    s.displayMode.set(v.displayMode);
    s.baselineWindow.set(v.baselineWindow);
    s.style.set(v.style);
    s.gapMode.set(v.gapMode);
    s.layers.set(v.layers);
    s.windOn.set(v.windOn);
    s.view.set(v.view);
    if (v.datasetId === null) return;
    await s.selectDataset(v.datasetId);
    s.species.set(v.species);
    s.frameIndex.set(v.frameIndex);
    s.comparePin.set(v.comparePin);
    if (v.compareId) void s.selectCompare(v.compareId);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    void this.explore();
  }

  private async loadStats(): Promise<void> {
    try {
      if (!this.data.index()) await this.data.init();
      this.statsStatus.set(this.data.index() ? 'ready' : 'error');
    } catch {
      this.statsStatus.set('error');
    }
  }

  datasetName(id: string): string {
    return this.i18n.t().datasetShort[id] ?? id;
  }

  num(v: number, digits = 0): string {
    return new Intl.NumberFormat(this.i18n.t().htmlLang, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v);
  }

  date(iso: string): string {
    return new Intl.DateTimeFormat(this.i18n.t().htmlLang, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso));
  }

  /** "Images used in this period: 620." (from the dataset's statistics; empty until they are loaded). */
  countLine(note: InstrumentNote): string {
    const c = note.count;
    const n = c && this.data.index()?.datasets.find(d => d.id === c.dataset)?.stats?.[c.key];
    return c && n ? fill(c.text[this.lang()], { n: this.num(n) }) : '';
  }

  @HostListener('window:resize')
  updateInset(): void {
    const v = innerWidth > 960 && !this.scrolled() && !this.leaving() ? HERO_W : 0;
    if (this.state.stageInsetLeft() !== v) this.state.stageInsetLeft.set(v);
  }

  onScroll(): void {
    const el = this.scroller()?.nativeElement;
    if (el) {
      this.scrolled.set(el.scrollTop > el.clientHeight * 0.6);
      this.trackSection(el);
    }
    this.updateInset();
  }

  private barHeight(el: HTMLElement): number {
    return el.querySelector<HTMLElement>('.bar')?.offsetHeight ?? 56;
  }

  /** Scroll-spy: the last section whose top has passed just under the top bar; keeps its link in view in the bar. */
  private trackSection(el: HTMLElement): void {
    const top = el.getBoundingClientRect().top + this.barHeight(el) + 40;
    let current: string | null = null;
    for (const s of this.sections()) {
      const node = el.querySelector<HTMLElement>(`#${s.id}`);
      if (node && node.getBoundingClientRect().top <= top) current = s.id;
    }
    // The last section may be too short to reach the top
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2) current = 'references';
    if (current === this.activeSection()) return;
    this.activeSection.set(current);
    // Narrow bars scroll their links sideways: bring the active one into view (without touching the page scroll)
    const link = current ? el.querySelector<HTMLElement>(`.bar__link[data-id="${current}"]`) : null;
    const nav = link?.parentElement;
    if (!link || !nav) return;
    const left = link.offsetLeft;
    const right = left + link.offsetWidth;
    if (left < nav.scrollLeft) nav.scrollLeft = left - 16;
    else if (right > nav.scrollLeft + nav.clientWidth) nav.scrollLeft = right - nav.clientWidth + 16;
  }

  scrollTo(id: string): void {
    const el = this.scroller()?.nativeElement;
    const target = el?.querySelector<HTMLElement>(`#${id}`);
    if (!el || !target) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const top = id === 'top' ? 0 : target.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - this.barHeight(el);
    el.scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' });
  }

  readonly followed = followedCite;

  /** From an entry of the reference list back to the citation that led to it. */
  backToText(): void {
    const from = followedCite()?.from;
    followedCite.set(null);
    from?.scrollIntoView({ block: 'center', behavior: 'instant' });
    from?.focus({ preventScroll: true });
  }

  setLang(l: Lang): void {
    this.i18n.setLang(l);
  }

  /**
   * "Open the map": the landing slides up and the map takes over. On the first visit it opens on the default
   * start view and plays; reopened from the map, it returns to exactly what was there.
   */
  explore(): Promise<void> {
    if (this.leaving()) return Promise.resolve();
    this.leaving.set(true);
    const ms = matchMedia('(prefers-reduced-motion: reduce)').matches ? 150 : EXPLORE_MS;
    return new Promise(done => {
      setTimeout(async () => {
        const first = this.saved.datasetId === null;
        const restored = this.restore();
        if (!first) await restored;
        this.state.stageInsetLeft.set(0);
        this.state.entryDone.set(true);
        this.state.entry.set(null);
        this.leaving.set(false);
        if (first) {
          await restored;
          this.state.view.set('globe');
          this.state.resetView();
          this.state.style.set('bands');
          const meta = this.data.meta();
          if (meta?.id === DEFAULT_START.dataset) this.state.setFrame(this.data.indexForDate(meta, DEFAULT_START.date));
          if (DEFAULT_START.autoplay && !this.state.playing()) this.state.togglePlay();
        } else {
          this.state.resetView();
        }
        done();
      }, ms);
    });
  }

  /** "See cloud heights measured by MCS": closes the landing and opens the "Cloud heights (MCS)" view. */
  async openCloudHeights(): Promise<void> {
    await this.explore();
    await this.state.openHeights();
  }
}
