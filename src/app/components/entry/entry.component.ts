import { Component, ElementRef, HostListener, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { SplashService } from '@kmd/design-system';
import { HERO_IMAGE } from '../../core/constants/hero';
import { LucideAngularModule, ArrowRight, X, ExternalLink } from 'lucide-angular';
import { I18nService } from '../../core/i18n/i18n.service';
import { Lang } from '../../core/i18n/i18n.types';
import { marsClock } from '../../core/utils/mars-clock';
import { northernSeason } from '../../core/utils/mars-season';
import { MarsStateService } from '../../core/services/mars-state.service';
import { CloudsDataService } from '../../core/services/clouds-data.service';
import { MapCodeService } from '../../core/services/map-code.service';
import { ANALOGUES, CIRCULATION, GLANCE, HEIGHTS } from '../../core/constants/earth-mars';
import { CREDITS, DATASET_ROWS, GAP_MODES, INSTRUMENT_NOTES, InstrumentNote, LAYERS, LIMITATIONS, PIPELINE, PRODUCT_NOTES, QUALITY, SHAPES, TOPICS } from '../../core/constants/science';
import { REFERENCES } from '../../core/constants/references';
import { WIND_LAYER_READY } from '../../core/services/wind.service';
import { COLOUR_SCALE, CYCLE, DAY_PANELS } from '../../core/constants/figures-data';
import { CitedComponent, followedCite } from '../cited/cited.component';

/** The landing slides up to reveal the map (ms; the SCSS uses the same). */
const EXPLORE_MS = 700;
/** Longest "Open the map" waits behind the loading screen (slow connections still get in). */
const MAP_WAIT_MS = 30000;
const wait = (ms: number) => new Promise<void>(done => setTimeout(done, ms));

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
 * The landing page: title and "Open the map" beside a picture of the globe, then the clouds, the comparison with Earth,
 * the data and method, and the limitations with the bibliography. It covers the app without changing it, so closing
 * it shows the map as it was.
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
  private readonly splash = inject(SplashService);
  private readonly mapCode = inject(MapCodeService);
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

  /**
   * The periods of the data: the archive ones, each on its own ("January 2001 and 2021–22": a single span would
   * suggest data for the years between), and the recent datasets ("October – December 2025").
   */
  private readonly periods = computed(() => {
    const all = this.data.index()?.datasets ?? [];
    const archive = all.filter(d => d.group === 'archive').sort((a, b) => a.from.localeCompare(b.from));
    const recent = all.filter(d => d.group === 'recent').flatMap(d => [d.from, d.to]).sort();
    if (!archive.length || !recent.length) return null;
    const lang = this.i18n.t().htmlLang;
    const y = (iso: string) => new Date(iso).getUTCFullYear();
    const month = new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric', timeZone: 'UTC' });
    // Sets that share days are one period
    const spans: { from: string; to: string }[] = [];
    for (const d of archive) {
      const last = spans[spans.length - 1];
      if (last && d.from.slice(0, 10) <= last.to.slice(0, 10)) last.to = d.to > last.to ? d.to : last.to;
      else spans.push({ from: d.from, to: d.to });
    }
    const name = (s: { from: string; to: string }) =>
      s.from.slice(0, 7) === s.to.slice(0, 7) ? month.format(new Date(s.from)) : y(s.from) === y(s.to) ? String(y(s.from)) : `${y(s.from)}\u2060–\u2060${String(y(s.to)).slice(2)}`;
    return {
      archive: new Intl.ListFormat(lang, { type: 'conjunction' }).format(spans.map(name)),
      // Browsers disagree on the spaces around the dash (thin or plain); plain ones wrap as the boot picture does
        recent: month.formatRange(new Date(recent[0]), new Date(recent[recent.length - 1])).replace(/\u2009/g, ' '),
      last: [...archive.map(d => d.to), recent[recent.length - 1]].sort().pop()!.slice(0, 10)
    };
  });

  readonly lead = computed(() => fill(this.i18n.t().landing.lead, this.periods() ?? { archive: '…', recent: '…' }));
  readonly byline = computed(() => {
    const p = this.periods();
    return p ? fill(this.i18n.t().landing.byline, { date: this.date(p.last) }) : 'KMD Labs';
  });

  /** The hero picture and its caption: a fixed capture, not the live map. */
  readonly hero = HERO_IMAGE;
  readonly heroCaption = computed(() =>
    fill(this.i18n.t().landing.heroCaption, { date: this.date(HERO_IMAGE.date), my: HERO_IMAGE.marsYear, ls: HERO_IMAGE.ls })
  );
  private readonly heroImg = viewChild<ElementRef<HTMLImageElement>>('heroImg');

  constructor() {
    const stats = this.loadStats();
    afterNextRender(() => {
      this.scroller()?.nativeElement.focus({ preventScroll: true });
      void this.reportReady(stats);
    });
  }

  /** Tell the loading screen when the hero can be shown whole: picture decoded, font loaded, figures read. */
  private async reportReady(stats: Promise<void>): Promise<void> {
    const sample = 'Aą';
    await Promise.allSettled([
      this.heroImg()?.nativeElement.decode(),
      document.fonts?.load('400 16px Inter', sample),
      document.fonts?.load('700 40px Inter', sample),
      document.fonts?.load('600 16px "Chakra Petch"', sample),
      document.fonts?.load('700 40px "Chakra Petch"', sample),
      stats
    ]);
    this.state.introReady.set(true);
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

  onScroll(): void {
    const el = this.scroller()?.nativeElement;
    if (el) {
      this.scrolled.set(el.scrollTop > el.clientHeight * 0.6);
      this.trackSection(el);
    }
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
   * "Open the map": the landing slides up and shows the map behind it, as the user left it. If the map is still
   * loading (first visit), the KMD loading screen covers the change until it is drawn.
   */
  async explore(): Promise<void> {
    if (this.leaving()) return;
    this.leaving.set(true);
    void this.mapCode.load();
    if (this.state.freshStart) void this.state.prepareMap();
    if (this.mapShown()) {
      await wait(matchMedia('(prefers-reduced-motion: reduce)').matches ? 150 : EXPLORE_MS);
      this.close();
      return;
    }
    this.splash.show();
    // The logo has already played once, so the screen may close as soon as the map is there
    this.splash.markRevealed();
    const until = Date.now() + MAP_WAIT_MS;
    while (!this.mapShown() && Date.now() < until) {
      const t = this.i18n.t();
      const ready = this.data.status() === 'ready';
      this.splash.setProgress(ready ? 70 : 30, ready ? t.splashStatus.map : t.splashStatus.data);
      await wait(100);
    }
    this.splash.setProgress(100);
    this.close();
    setTimeout(() => this.splash.finish(), 120);
  }

  /** The selected day is on the globe (or cannot be: then the map shows its own error and retry). */
  private mapShown(): boolean {
    if (this.data.status() === 'error' || this.mapCode.failed()) return true;
    const i = this.state.frameIndex();
    return (this.state.shownIndex() >= 0 && this.state.shownIndex() === i) || this.state.dayError() === i;
  }

  private close(): void {
    this.state.entryDone.set(true);
    this.state.entry.set(null);
    this.leaving.set(false);
    this.state.freshStart = false;
  }

  /** "See cloud heights measured by MCS": closes the landing and opens the "Cloud heights (MCS)" view. */
  async openCloudHeights(): Promise<void> {
    await this.explore();
    await this.state.openHeights();
  }
}
