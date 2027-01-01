import { Component, ElementRef, OnDestroy, afterRenderEffect, computed, effect, inject, input, untracked, viewChild } from '@angular/core';
import { ArrowLeft, ArrowRight, ExternalLink, LucideAngularModule } from 'lucide-angular';
import { I18nService } from '../../core/i18n/i18n.service';
import { marsClock } from '../../core/utils/mars-clock';
import { northernSeason } from '../../core/utils/mars-season';
import { HOW_IDS, HOW_PREFIX, HowId } from '../../core/constants/how-pages';
import { HOW_PAGES, HOW_UI, HowBlock, HowFigure } from '../../core/constants/how-pages-content';
import { TW_EXAMPLE } from '../../core/constants/how-pages-figures';
import { reference } from '../../core/constants/references';
import { WIND_LAYER_READY } from '../../core/services/wind.service';
import { InstrumentNote, T } from '../../core/constants/science';
import { CloudsDataService } from '../../core/services/clouds-data.service';
import { CitedComponent, followedCite } from '../cited/cited.component';
import { HowRoute } from './how-route';
import { buildOrbit } from './orbit';

const REPO = 'https://github.com/kmd-labs/clouds-on-mars/blob/main/';

/** The profile chart: viewBox and plot area. Radiance runs on a logarithmic axis. */
const CHART = { w: 420, h: 280, left: 46, right: 402, top: 16, bottom: 236, min: 20, max: 4000 };

function profileChart() {
  const { left, right, top, bottom, min, max } = CHART;
  const { szaFrom, szaTo, profile } = TW_EXAMPLE;
  const x = (sza: number) => +(left + ((sza - szaFrom) / (szaTo - szaFrom)) * (right - left)).toFixed(1);
  const y = (kr: number) => +(bottom - (Math.log(Math.min(max, Math.max(min, kr)) / min) / Math.log(max / min)) * (bottom - top)).toFixed(1);
  const line = (pick: (r: (typeof profile)[number]) => number | null) =>
    profile
      .flatMap(r => {
        const v = pick(r);
        return v === null ? [] : [`${x(r[0])} ${y(v)}`];
      })
      .join('L');
  const inside = profile.filter(r => r[4]).map(r => r[0]);
  const half = (x(szaFrom + 0.4) - left) / 2;
  return {
    ...CHART,
    measured: `M${line(r => r[1])}`,
    glow: `M${line(r => r[2])}`,
    limit: `M${line(r => r[3])}`,
    cloud: { x: x(Math.min(...inside)) - half, width: x(Math.max(...inside)) - x(Math.min(...inside)) + 2 * half },
    xTicks: [92, 96, 100, 104, 108, 112].map(v => ({ v, x: x(v) })),
    yTicks: [30, 100, 300, 1000, 3000].map(v => ({ v, y: y(v) }))
  };
}

/** One subpage of the introduction: how a part of the map is made. Downloaded when one is first opened. */
@Component({
  selector: 'app-how-page',
  standalone: true,
  imports: [LucideAngularModule, CitedComponent],
  templateUrl: './how-page.component.html',
  styleUrl: './how-page.component.scss'
})
export class HowPageComponent implements OnDestroy {
  readonly id = input.required<HowId>();

  readonly i18n = inject(I18nService);
  private readonly route = inject(HowRoute);
  private readonly data = inject(CloudsDataService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly title = viewChild<ElementRef<HTMLElement>>('title');

  readonly icons = { ArrowLeft, ArrowRight, ExternalLink };
  readonly ui = HOW_UI;
  readonly tw = TW_EXAMPLE;
  readonly chart = profileChart();
  readonly repo = REPO;
  readonly orbitSeasons = ['spring', 'summer', 'autumn', 'winter'] as const;
  readonly lang = computed(() => (this.i18n.lang() === 'pl' ? 'pl' : 'en'));

  private readonly clock = marsClock(Date.now());
  readonly orbit = buildOrbit(this.clock.ls);
  /** "Mars today": Ls, Martian Year, northern season and sol of the year. */
  readonly now = computed(() => {
    const t = this.i18n.t();
    const c = this.clock;
    const values: Record<string, string | number> = { my: c.my, season: t.seasonsNorthern[northernSeason(c.ls)], sol: c.solOfYear };
    return { ls: `${Math.floor(c.ls)}°`, line: t.landing.today.line.replace(/\{(\w+)\}/g, (m, k) => String(values[k] ?? m)) };
  });

  readonly page = computed(() => {
    const p = HOW_PAGES[this.id()];
    return { ...p, method: p.method.filter(b => WIND_LAYER_READY || this.id() !== 'wind' || b.kind !== 'steps') };
  });

  /** Figures are numbered in the order they appear on the page. */
  private readonly figures = computed<HowFigure[]>(() =>
    this.page().method.flatMap((b: HowBlock) =>
      b.kind === 'figure' ? [b.figure] : b.kind === 'steps' ? b.steps.flatMap(s => (s.figure ? [s.figure] : [])) : []
    )
  );
  figureNo(f: HowFigure): number {
    return this.figures().indexOf(f) + 1;
  }

  /** The works this page cites, numbered as in the full list. */
  readonly refs = computed(() => {
    const text = JSON.stringify(this.page()) + (this.figures().includes('orbit') ? this.i18n.t().landing.today.note : '');
    const ids = [...text.matchAll(/\[\u0040([^\]]+)\]/g)].flatMap(m => m[1].split(',').map(id => id.trim().replace(/^@/, '')));
    return [...new Set(ids)]
      .map(id => reference(id))
      .filter(r => r !== undefined)
      .sort((a, b) => a.no - b.no);
  });

  readonly followed = followedCite;

  readonly pager = computed(() => {
    const i = HOW_IDS.indexOf(this.id());
    return { previous: i > 0 ? HOW_IDS[i - 1] : null, next: i < HOW_IDS.length - 1 ? HOW_IDS[i + 1] : null };
  });

  constructor() {
    // A page asked for (not a change of language): start where asked and read its title first
    afterRenderEffect(() => {
      this.id();
      untracked(() => {
        const scroller = this.scroller();
        this.title()?.nativeElement.focus({ preventScroll: true });
        if (scroller) scroller.scrollTop = this.route.scrollY;
      });
    });
    effect(() => {
      const t = this.i18n.t();
      const name = `${t.how.titles[this.id()]} · ${t.landing.appName}`;
      // After I18nService has set the title of the app for the language
      queueMicrotask(() => (document.title = name));
    });
  }

  ngOnDestroy(): void {
    const title = this.i18n.t().docTitle;
    queueMicrotask(() => (document.title = title));
  }

  private scroller(): HTMLElement | null {
    return this.host.nativeElement.closest<HTMLElement>('.landing');
  }

  /** A number with one decimal, in the page's language. */
  num(v: number): string {
    return new Intl.NumberFormat(this.i18n.t().htmlLang, { maximumFractionDigits: 1 }).format(v);
  }

  /** "Images used in this period: 620." (from the dataset's statistics; empty until they are loaded). */
  countLine(note: InstrumentNote): string {
    const c = note.count;
    const n = c && this.data.index()?.datasets.find(d => d.id === c.dataset)?.stats?.[c.key];
    return c && n ? c.text[this.lang()].replace('{n}', new Intl.NumberFormat(this.i18n.t().htmlLang).format(n)) : '';
  }

  tr(text: T): string {
    return text[this.lang()];
  }

  back(): void {
    this.route.back();
  }

  href(id: HowId): string {
    return HOW_PREFIX + id;
  }

  go(e: MouseEvent, id: HowId): void {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    this.route.open(id, this.scroller()?.scrollTop ?? 0);
  }

  /**
   * "See it on the map": the link opens as a shared one does, in a fresh load, so that nothing left from before
   * changes what it shows. Back returns to this page, where it was left.
   */
  openMap(e: MouseEvent, hash: string): void {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    history.replaceState({ ...history.state, y: this.scroller()?.scrollTop ?? 0 }, '');
    history.pushState({ map: true }, '', `#${hash}`);
    location.reload();
  }

  /** From an entry of the reference list back to the citation that led to it. */
  backToText(): void {
    const from = followedCite()?.from;
    followedCite.set(null);
    from?.scrollIntoView({ block: 'center', behavior: 'instant' });
    from?.focus({ preventScroll: true });
  }
}
