import { Component, DestroyRef, ElementRef, HostListener, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { LucideAngularModule, ArrowRight, ChevronDown, X, ExternalLink, Droplets, Snowflake, Wind, Info, Mountain, Clock } from 'lucide-angular';
import { I18nService } from '../../core/i18n/i18n.service';
import { Lang } from '../../core/i18n/i18n.types';
import { marsClock } from '../../core/utils/mars-clock';
import { northernSeason } from '../../core/utils/mars-season';
import { DEFAULT_START, MarsStateService } from '../../core/services/mars-state.service';
import { CloudsDataService } from '../../core/services/clouds-data.service';
import { DatasetStats as DatasetStatsBase } from '../../core/models/clouds.model';
import { EARTH_MARS } from '../../core/constants/earth-mars';
import { DATASET_INFO, GAP_MODES, HERO, INSTRUMENTS, LAYERS, METHOD_STEPS, MISSIONS, QUALITY, REFERENCES } from '../../core/constants/science';

/** Static project facts (not computed from data). */
const GRID = { width: 720, height: 360, step: 0.5, cells: 720 * 360 };
/** The landing slides up to reveal the map (ms; the SCSS uses the same). */
const EXPLORE_MS = 700;
/** Width (px) of the hero text column, so the live globe sits beside it. */
const HERO_W = 600;

/** Geometry of the cloud-height diagram (viewBox units): linear 0-100 km axis, 3.6 units per km. */
const H_TOP = 40;
const H_PER_KM = 3.6;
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

interface DatasetStatsRow extends DatasetStatsBase {
  id: string;
  from: string;
  to: string;
}

/**
 * The landing page over the live globe: a hero (title, introduction, "Explore Mars"), then the science —
 * spacecraft and instruments, figures computed from the shipped data, the atmospheric layers, the method, the
 * gap-handling modes and the data sources. "Explore Mars" slides it up to reveal the interactive map.
 */
@Component({
  selector: 'app-entry',
  standalone: true,
  imports: [LucideAngularModule],
  templateUrl: './entry.component.html',
  styleUrl: './entry.component.scss'
})
export class EntryComponent {
  readonly i18n = inject(I18nService);
  readonly state = inject(MarsStateService);
  private readonly data = inject(CloudsDataService);
  readonly icons = { ArrowRight, ChevronDown, X, ExternalLink, Droplets, Snowflake, Wind, Info };

  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');

  readonly hero = HERO;
  readonly missions = MISSIONS;
  readonly instruments = INSTRUMENTS;
  readonly layers = LAYERS;
  readonly steps = METHOD_STEPS;
  readonly quality = QUALITY;
  readonly qualityKeys = ['measured', 'derived', 'estimated'] as const;
  readonly gapModes = GAP_MODES;
  readonly datasetInfo = DATASET_INFO;
  readonly refs = REFERENCES;
  readonly em = EARTH_MARS;
  readonly geo = GEO;
  readonly max = Math.max;
  readonly grid = GRID;
  readonly badgeKeys = ['measured', 'derived', 'estimated'] as const;
  readonly layerIcons = { h2o: Droplets, co2: Snowflake, dust: Wind };

  /** Mars's date today (read once when the landing opens). */
  private readonly clock = marsClock(Date.now());
  /** "Mars right now" readout: Ls, Martian Year, northern season and sol of the year. */
  readonly now = computed(() => {
    const t = this.i18n.t();
    const c = this.clock;
    return {
      ls: `${Math.floor(c.ls)}°`,
      rest: `${t.marsYearShort} ${c.my} · ${t.seasonsNorthern[northernSeason(c.ls)]} · ${t.solShort} ${c.solOfYear}`,
      aria: `${t.marsYearShort} ${c.my}, Ls ${Math.floor(c.ls)}°, ${t.seasonsNorthern[northernSeason(c.ls)]}, ${t.solShort} ${c.solOfYear}`
    };
  });
  /** Orbit diagram geometry (the same for every language). */
  readonly orbit = buildOrbit(this.clock.ls);
  readonly orbitSeasons = ['spring', 'summer', 'autumn', 'winter'] as const;
  readonly storyIcons = { mountain: Mountain, wind: Wind, snowflake: Snowflake, clock: Clock };
  readonly cards = HERO.cards;

  /** Key-numbers ribbon: 0 to 1 count-up progress (1 at once under reduced motion). */
  readonly countUp = signal(0);
  private destroyed = false;

  /** The ribbon figures, scaled by the count-up progress; "—" until the data is in. */
  readonly ribbon = computed(() => {
    const t = this.i18n.t();
    const p = this.countUp();
    const tot = this.totals();
    const ready = this.statsStatus() === 'ready';
    const fmt = (v: number) => (ready ? this.compact(v * p) : '—');
    return [
      { value: fmt(this.missions.length), label: t.landing.ribbon.spacecraft },
      { value: fmt(this.instruments.length), label: t.landing.numbers.instruments },
      { value: fmt(tot.observationDays), label: t.landing.numbers.observationDays },
      { value: fmt(tot.validCells), label: t.landing.numbers.validCells }
    ];
  });

  readonly lang = computed(() => (this.i18n.lang() === 'pl' ? 'pl' : 'en'));
  readonly leaving = signal(false);
  readonly scrolled = signal(false);
  /** The section under the top bar (highlighted in the bar's navigation). */
  readonly activeSection = signal<string | null>(null);

  readonly sections = computed(() => {
    const t = this.i18n.t().landing;
    return [
      { id: 'spacecraft', label: t.nav.spacecraft },
      { id: 'numbers', label: t.nav.numbers },
      { id: 'layers', label: t.nav.layers },
      { id: 'earth', label: EARTH_MARS.nav[this.lang()] },
      { id: 'method', label: t.nav.method },
      { id: 'gaps', label: t.nav.gaps },
      { id: 'sources', label: t.nav.sources }
    ];
  });

  // ---- statistics: precomputed from the shipped data by scripts/build-datasets.mjs into datasets/index.json
  readonly statsStatus = signal<'loading' | 'ready' | 'error'>('loading');

  readonly datasetStats = computed<DatasetStatsRow[]>(() =>
    (this.data.index()?.datasets ?? [])
      .filter(d => d.stats)
      .map(d => ({ id: d.id, from: d.from.slice(0, 10), to: d.to.slice(0, 10), ...d.stats! }))
  );

  /** Totals over the single-instrument datasets (merged ones would count the same observations twice). */
  readonly totals = computed(() => {
    const single = this.datasetStats().filter(s => !s.id.startsWith('mix'));
    const by = (id: string) => this.datasetStats().find(s => s.id === id);
    const dates = this.datasetStats().flatMap(s => [s.from, s.to]).sort();
    return {
      datasets: this.datasetStats().length,
      singleDatasets: single.length,
      observationDays: single.reduce((a, s) => a + s.days, 0),
      validCells: single.reduce((a, s) => a + s.validCells, 0),
      missingCells: single.reduce((a, s) => a + s.missingCells, 0),
      coverage: single.reduce((a, s) => a + s.validCells, 0) / Math.max(1, single.reduce((a, s) => a + s.validCells + s.missingCells, 0)),
      exiImages: by('exi-2025')?.images ?? 0,
      mcsProfiles: by('mcs-2025')?.profiles ?? 0,
      iuvsOrbits: by('iuvs-2025')?.images ?? 0,
      marciMaps: by('marci-my36')?.days ?? 0,
      validObservations: (by('exi-2025')?.images ?? 0) + (by('mcs-2025')?.profiles ?? 0) + (by('iuvs-2025')?.images ?? 0) + (by('marci-my36')?.days ?? 0),
      first: dates[0] ?? '',
      last: dates[dates.length - 1] ?? ''
    };
  });

  statsFor(id: string): DatasetStatsRow | undefined {
    return this.datasetStats().find(s => s.id === id);
  }

  constructor() {
    // The hero text covers the left of the stage: the live globe sits beside it
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
    queueMicrotask(() => this.updateInset());
    void this.loadStats();
    afterNextRender(() => this.scroller()?.nativeElement.focus({ preventScroll: true }));
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.explore();
  }

  private async loadStats(): Promise<void> {
    try {
      let idx = this.data.index();
      if (!idx) {
        await this.data.init();
        idx = this.data.index();
      }
      this.statsStatus.set('ready');
      this.startCountUp();
    } catch {
      this.statsStatus.set('error');
    }
  }

  /** Count-up of the ribbon numbers, once (ease-out, 1.1 s); no animation under reduced motion. */
  private startCountUp(): void {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.countUp.set(1);
      return;
    }
    const t0 = performance.now();
    const step = (now: number) => {
      if (this.destroyed) return;
      const k = Math.min(1, (now - t0) / 1100);
      this.countUp.set(1 - Math.pow(1 - k, 3));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /** Big figures: 1,234,567 → "1.2M" (whole numbers below 1000). */
  compact(v: number): string {
    const n = Math.floor(v);
    return new Intl.NumberFormat(this.i18n.t().htmlLang, { notation: 'compact', maximumFractionDigits: n >= 1000 ? 1 : 0 }).format(n);
  }

  datasetName(id: string): string {
    return this.i18n.t().datasetShort[id] ?? id;
  }

  num(v: number, digits = 0): string {
    return new Intl.NumberFormat(this.i18n.t().htmlLang, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v);
  }

  date(iso: string): string {
    if (!iso) return '—';
    return new Intl.DateTimeFormat(this.i18n.t().htmlLang, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso));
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

  /** Two-digit number of a section in the navigation ("01"), for the section kickers. */
  sectionNo(id: string): string {
    const i = this.sections().findIndex(s => s.id === id);
    return i < 0 ? '' : String(i + 1).padStart(2, '0');
  }

  /** Scroll-spy: the last section whose top has passed just under the top bar; keeps its link in view in the bar. */
  private trackSection(el: HTMLElement): void {
    const top = el.getBoundingClientRect().top + 96;
    let current: string | null = null;
    for (const s of this.sections()) {
      const node = el.querySelector<HTMLElement>(`#${s.id}`);
      if (node && node.getBoundingClientRect().top <= top) current = s.id;
    }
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

  /** Scrolls to a section. The sections below the hero are deferred, so wait (a few frames) until the target exists. */
  scrollTo(id: string, tries = 0): void {
    const el = this.scroller()?.nativeElement;
    if (!el) return;
    const target = el.querySelector<HTMLElement>(`#${id}`);
    if (!target) {
      if (tries < 90) requestAnimationFrame(() => this.scrollTo(id, tries + 1));
      return;
    }
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const top = target.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - 64;
    el.scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' });
  }

  setLang(l: Lang): void {
    this.i18n.setLang(l);
  }

  /** "Explore Mars": the landing slides up and the map below takes over, on the default start view. */
  explore(): void {
    if (this.leaving()) return;
    this.leaving.set(true);
    setTimeout(() => {
      this.state.stageInsetLeft.set(0);
      this.state.entryDone.set(true);
      this.state.entry.set(null);
      this.leaving.set(false);
      this.state.view.set('globe');
      this.state.resetView();
      this.state.style.set('bands');
      const meta = this.data.meta();
      if (meta?.id === DEFAULT_START.dataset && this.state.frameIndex() === 0) this.state.setFrame(this.data.indexForDate(meta, DEFAULT_START.date));
      if (DEFAULT_START.autoplay && !this.state.playing()) this.state.togglePlay();
    }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 150 : EXPLORE_MS);
  }

  /** Cloud-height diagram: vertical position (viewBox units) of a height in km. */
  hy(km: number): number {
    return +(H_TOP + (100 - km) * H_PER_KM).toFixed(1);
  }

  /** "See real cloud heights measured by MCS": closes the landing and opens the "Cloud heights (MCS)" view. */
  openCloudHeights(): void {
    this.explore();
    // explore() resets the start view after its slide-out; switch dataset once that has finished
    setTimeout(() => void this.state.openHeights(), (matchMedia('(prefers-reduced-motion: reduce)').matches ? 150 : EXPLORE_MS) + 60);
  }

  close(): void {
    this.explore();
  }
}
