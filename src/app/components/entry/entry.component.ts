import { Component, ElementRef, HostListener, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { LucideAngularModule, ArrowRight, ChevronDown, X, Moon, Sun, ExternalLink, Droplets, Snowflake, Wind, Info } from 'lucide-angular';
import { ThemeService } from '@kmd/design-system';
import { I18nService } from '../../core/i18n/i18n.service';
import { Lang } from '../../core/i18n/i18n.types';
import { marsClock } from '../../core/utils/mars-clock';
import { northernSeason } from '../../core/utils/mars-season';
import { DEFAULT_START, MarsStateService } from '../../core/services/mars-state.service';
import { CloudsDataService } from '../../core/services/clouds-data.service';
import { DatasetMeta } from '../../core/models/clouds.model';
import { DATASET_INFO, GAP_MODES, HERO, INSTRUMENTS, LAYERS, METHOD_STEPS, MISSIONS, QUALITY, REFERENCES } from '../../core/constants/science';

export type Look = 'light' | 'dark';
export const THEME_KEY = 'mars-clouds.theme';

/** Static project facts (not computed from data). */
const GRID = { width: 720, height: 360, step: 0.5, cells: 720 * 360 };
/** The landing slides up to reveal the map (ms; the SCSS uses the same). */
const EXPLORE_MS = 700;
/** Width (px) of the hero text column, so the live globe sits beside it. */
const HERO_W = 600;

interface DatasetStats {
  id: string;
  days: number;
  from: string;
  to: string;
  missingDays: number;
  meanCoverage: number;
  validCells: number;
  missingCells: number;
  images: number;
  profiles: number;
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
  private readonly theme = inject(ThemeService);
  readonly icons = { ArrowRight, ChevronDown, X, Moon, Sun, ExternalLink, Droplets, Snowflake, Wind, Info };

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
  readonly grid = GRID;
  readonly badgeKeys = ['measured', 'derived', 'estimated'] as const;
  readonly layerIcons = { h2o: Droplets, co2: Snowflake, dust: Wind };

  /** "Today on Mars", from the current date (read once when the landing opens). */
  readonly today = computed(() => {
    const t = this.i18n.t();
    const c = marsClock(Date.now());
    return {
      value: `${t.marsYearShort} ${c.my} · Ls ${Math.floor(c.ls)}° · ${t.seasonsNorthern[northernSeason(c.ls)]}`,
      note: t.landing.marsClock.nowNote.replace('{n}', String(c.solOfYear))
    };
  });

  readonly lang = computed(() => (this.i18n.lang() === 'pl' ? 'pl' : 'en'));
  readonly dark = computed(() => this.theme.isDark());
  readonly leaving = signal(false);
  readonly scrolled = signal(false);

  readonly sections = computed(() => {
    const t = this.i18n.t().landing;
    return [
      { id: 'spacecraft', label: t.nav.spacecraft },
      { id: 'numbers', label: t.nav.numbers },
      { id: 'layers', label: t.nav.layers },
      { id: 'method', label: t.nav.method },
      { id: 'gaps', label: t.nav.gaps },
      { id: 'sources', label: t.nav.sources }
    ];
  });

  // ---- statistics computed from the shipped data files
  private readonly metas = signal<DatasetMeta[]>([]);
  readonly statsStatus = signal<'loading' | 'ready' | 'error'>('loading');

  readonly datasetStats = computed<DatasetStats[]>(() =>
    this.metas().map(m => {
      const f = m.frames;
      let missingDays = 0;
      for (let i = 1; i < f.length; i++) {
        const d = (Date.parse(f[i].date.slice(0, 10)) - Date.parse(f[i - 1].date.slice(0, 10))) / 86400000;
        if (d > 1) missingDays += d - 1;
      }
      const cells = m.grid.width * m.grid.height;
      const valid = f.reduce((a, x) => a + Math.round(x.coverage * cells), 0);
      return {
        id: m.id,
        days: f.length,
        from: f[0].date.slice(0, 10),
        to: f[f.length - 1].date.slice(0, 10),
        missingDays,
        meanCoverage: f.reduce((a, x) => a + x.coverage, 0) / f.length,
        validCells: valid,
        missingCells: f.length * cells - valid,
        images: f.reduce((a, x) => a + (x.images ?? 0), 0),
        profiles: f.reduce((a, x) => a + (x.profiles ?? 0), 0)
      };
    })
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

  statsFor(id: string): DatasetStats | undefined {
    return this.datasetStats().find(s => s.id === id);
  }

  constructor() {
    // The hero text covers the left of the stage: the live globe sits beside it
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
      const metas = await Promise.all(
        (idx?.datasets ?? []).filter(d => d.kind !== 'imagery').map(d => fetch(`assets/data/datasets/${d.id}/meta.json`).then(r => (r.ok ? (r.json() as Promise<DatasetMeta>) : Promise.reject(r.status))))
      );
      this.metas.set(metas);
      this.statsStatus.set('ready');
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
    if (el) this.scrolled.set(el.scrollTop > el.clientHeight * 0.6);
    this.updateInset();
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

  setLook(look: Look): void {
    this.theme.setMode(look);
    try {
      localStorage.setItem(THEME_KEY, look);
    } catch {
      /* the look lasts for this visit */
    }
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

  close(): void {
    this.explore();
  }
}
