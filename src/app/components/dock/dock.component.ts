import { Component, computed, inject, signal } from '@angular/core';
import {
  LucideAngularModule,
  Pause,
  Play,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ChevronUp,
  ChevronDown,
  BookOpen,
  Database,
  SlidersHorizontal,
  Info,
  Loader,
  Columns2,
  RotateCcw,
  RefreshCw
} from 'lucide-angular';
import {
  ButtonComponent,
  DropdownComponent,
  DropdownOption,
  PopupService,
  SwitcherComponent,
  SwitcherOption,
  ToggleComponent,
  TooltipDirective,
  BreakpointService
} from '@kmd/design-system';
import { I18nService } from '../../core/i18n/i18n.service';
import { CloudsDataService } from '../../core/services/clouds-data.service';
import { WIND_LAYER_READY, WIND_LEVELS, WindLevel, WindService } from '../../core/services/wind.service';
import { windRampCss } from '../../core/constants/wind-ramp';
import { BASEMAPS, Basemap, COMPARE_DATE, CloudStyle, DEFAULT_START, DisplayMode, Layers, MarsStateService, SPEEDS, STYLES, UiMode, WINDOWS } from '../../core/services/mars-state.service';
import { isAphelionCloudSeason, northernSeason } from '../../core/utils/mars-season';
import { CLIMATOLOGY_MODES, GapMode } from '../../core/utils/compose';
import { RegionId } from '../../core/constants/regions';
import { LayerChoice } from '../../core/models/clouds.model';
import { DualTimelineComponent, DualTimelineLabels } from '../dual-timeline/dual-timeline.component';
import { SourcesBrowserComponent } from '../sources-browser/sources-browser.component';

type DockTab = 'datasets' | 'layers' | 'visual' | 'time';

@Component({
  selector: 'app-dock',
  standalone: true,
  imports: [LucideAngularModule, ButtonComponent, DropdownComponent, SwitcherComponent, ToggleComponent, TooltipDirective, DualTimelineComponent],
  templateUrl: './dock.component.html',
  styleUrl: './dock.component.scss'
})
export class DockComponent {
  readonly i18n = inject(I18nService);
  readonly state = inject(MarsStateService);
  readonly data = inject(CloudsDataService);
  readonly bp = inject(BreakpointService);
  private readonly popup = inject(PopupService);
  private readonly windSvc = inject(WindService);

  readonly icons = {
    Pause,
    Play,
    ChevronLeft,
    ChevronRight,
    ChevronsLeft,
    ChevronsRight,
    ChevronUp,
    ChevronDown,
    BookOpen,
    Database,
    SlidersHorizontal,
    Info,
    Loader,
    Columns2,
    RotateCcw,
    RefreshCw
  };

  // ---- Basic / Advanced

  readonly advanced = computed(() => this.state.uiMode() === 'advanced');
  readonly uiOptions = computed<SwitcherOption<UiMode>[]>(() => {
    const p = this.i18n.t().panel;
    return [
      { value: 'basic', label: p.uiBasic, tooltip: p.uiHint },
      { value: 'advanced', label: p.uiAdvanced, tooltip: p.uiHint }
    ];
  });

  /** Advanced: settings are grouped in four titled tabs so the dock stays compact. */
  readonly tab = signal<DockTab>('layers');
  readonly tabOptions = computed<SwitcherOption<DockTab>[]>(() => {
    const p = this.i18n.t().panel;
    return (['datasets', 'layers', 'visual', 'time'] as DockTab[]).map(k => ({ value: k, label: p.groupsShort[k], tooltip: p.groups[k] }));
  });
  readonly groupTitle = computed(() => this.i18n.t().panel.groups[this.tab()]);

  /** Split-screen comparison: another dataset, another date of this dataset, or off. */
  readonly compareOptions = computed<DropdownOption<string>[]>(() => {
    const t = this.i18n.t();
    const current = this.state.datasetId();
    const imagery = this.state.isImagery();
    return [
      { value: '', label: t.compareNone },
      // The UV-colour pictures have no numeric values to compare, in either direction
      ...(imagery ? [] : [{ value: COMPARE_DATE, label: t.compareDate, description: t.compareDateHint }]),
      ...(this.data.index()?.datasets ?? [])
        .filter(d => d.id !== current && d.kind !== 'imagery' && !imagery)
        .map(d => ({ value: d.id, label: t.datasetShort[d.id] ?? d.title, description: t.datasetDesc[d.id] }))
    ];
  });
  readonly compareValue = computed(() => (this.state.comparePin() !== null ? COMPARE_DATE : (this.state.compareId() ?? '')));

  setCompare(id: string): void {
    if (id === COMPARE_DATE) this.state.pinDate();
    else {
      this.state.comparePin.set(null);
      void this.state.selectCompare(id || null);
    }
  }

  readonly datasetOptions = computed<DropdownOption<string>[]>(() => {
    const t = this.i18n.t();
    return (this.data.index()?.datasets ?? []).map(d => ({ value: d.id, label: t.datasetShort[d.id] ?? d.title, description: t.datasetDesc[d.id] }));
  });

  setDataset(id: string): void {
    if (id) void this.state.selectDataset(id);
  }

  /** Focus presets: they open the matching regional map (Tharsis and the two polar regions). */
  readonly focusPresets: { key: 'tharsis' | 'north' | 'south'; region: RegionId }[] = [
    { key: 'tharsis', region: 'tharsis' },
    { key: 'north', region: 'north-polar' },
    { key: 'south', region: 'south-polar' }
  ];

  openRegion(id: RegionId): void {
    this.state.view.set(id);
  }

  // ---- load states

  /** The selected day is still being loaded or composed. */
  readonly loadingDay = computed(() => this.data.status() === 'ready' && this.state.shownIndex() !== this.state.frameIndex() && this.state.dayError() !== this.state.frameIndex());
  /** The selected day's data could not be downloaded. */
  readonly dayFailed = computed(() => this.data.status() === 'ready' && this.state.dayError() === this.state.frameIndex());

  async retry(): Promise<void> {
    if (!this.data.index()) {
      await this.data.init();
      const idx = this.data.index();
      if (!idx) return;
      const id = idx.datasets.some(d => d.id === DEFAULT_START.dataset) ? DEFAULT_START.dataset : idx.default;
      await this.state.selectDataset(id, id === DEFAULT_START.dataset ? DEFAULT_START.date : null);
    } else {
      const id = this.state.datasetId() ?? this.data.index()!.default;
      if (this.state.datasetId()) await this.data.select(id);
      else await this.state.selectDataset(id);
    }
  }

  retryDay(): void {
    this.state.dayError.set(null);
    this.state.reloadNonce.update(n => n + 1);
  }

  // ---- mobile bottom sheet

  /** On phones the dock is a bottom sheet: collapsed it keeps dates, timeline, play and a compact legend. */
  private readonly optionsOpen = signal(false);
  /** The latitude x height chart has its own controls: the dock keeps only the timeline there. */
  readonly heights = computed(() => this.state.view() === 'heights');
  readonly showOptions = computed(() => !this.heights() && (!this.bp.mobile() || this.optionsOpen()));

  toggleOptions(): void {
    this.optionsOpen.update(v => !v);
  }

  /** Coverage cell counts: open on wide screens, collapsed to the bar on narrow ones. */
  readonly covOpen = signal(!this.bp.tablet());

  readonly layerKeys: (keyof Layers)[] = ['clouds', 'caps', 'regions', 'rovers', 'landers'];

  readonly speedOptions = computed<SwitcherOption<number>[]>(() =>
    SPEEDS.map(s => ({ value: s, label: `${s}×`, tooltip: `${s} ${this.i18n.t().daysPerSecond}` }))
  );

  readonly windowOptions = computed<SwitcherOption<number>[]>(() =>
    WINDOWS.map(w => ({ value: w, label: `${w}`, tooltip: `${w} ${this.i18n.t().days}` }))
  );

  readonly speciesOptions = computed<SwitcherOption<LayerChoice>[]>(() => {
    const t = this.i18n.t();
    const avail = this.state.availableSpecies();
    const imagery = this.state.isImagery();
    return (['h2o', 'co2', 'dust', 'none'] as LayerChoice[]).map(s => {
      const ok = s === 'none' ? !imagery : avail.includes(s);
      return {
        value: s,
        label: t.speciesNames[s],
        tooltip: imagery ? t.speciesImagery : ok ? t.speciesHints[s] : `${t.speciesNames[s]}: ${t.speciesUnavailable}`,
        disabled: !ok
      };
    });
  });

  // ---- modelled wind layer

  readonly windRamp = windRampCss();
  readonly windStatus = this.windSvc.status;
  readonly windReady = WIND_LAYER_READY;
  setWind(on: boolean): void {
    this.state.windOn.set(on);
    // A failed download is retried by switching the layer off and on again
    if (on && this.windSvc.status() === 'error') void this.windSvc.ensure();
  }
  readonly windLevelOptions = computed<SwitcherOption<WindLevel>[]>(() => {
    const w = this.i18n.t().wind;
    return WIND_LEVELS.map(l => ({ value: l, label: w.levels[l], tooltip: w.levelHints[l] }));
  });
  /** Legend of the wind streaks: colour scale in m/s and km/h, what height, and the "modelled" note. */
  readonly windLg = computed(() => {
    const idx = this.windSvc.index();
    if (!this.state.windOn() || !idx || this.heights()) return null;
    const w = this.i18n.t().wind;
    const level = this.state.windLevel();
    const vmax = idx.levels[level].vmax;
    const nf = new Intl.NumberFormat(this.i18n.t().htmlLang, { maximumFractionDigits: 0 });
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    return {
      levelLine: w.levelLine[level],
      top: `${nf.format(vmax)}+ ${w.ms} · ${nf.format(vmax * 3.6)}+ ${w.kmh}`,
      note: reduced ? `${w.legendNote} ${w.legendStatic}` : w.legendNote
    };
  });

  /** Day vs seasonal baseline of the selected dataset. */
  readonly displayOptions = computed<SwitcherOption<DisplayMode>[]>(() => {
    const t = this.i18n.t();
    const off = this.state.isImagery() || !this.data.meta()?.baseline;
    return (['day', 'base'] as DisplayMode[]).map(m => ({
      value: m,
      label: t.displayModeNames[m],
      tooltip: m === 'base' && off ? t.baselineUnavailable : t.displayModeHints[m],
      disabled: m === 'base' && off
    }));
  });

  /** Why the gap-mode group is inactive (baseline or UV colour pictures), else null. */
  readonly gapOffNote = computed(() => {
    const t = this.i18n.t();
    return this.state.isImagery() ? t.gapOffImagery : this.state.baselineOn() ? t.gapOffBaseline : null;
  });

  readonly gapOptions = computed<SwitcherOption<GapMode>[]>(() => {
    const t = this.i18n.t();
    const climOk = this.state.species() === 'h2o' && !!this.data.meta()?.climGain && !!this.data.climIndex();
    const off = !!this.gapOffNote();
    return (['raw', 'A', 'C', 'D', 'E'] as GapMode[]).map(g => {
      const needsClim = CLIMATOLOGY_MODES.includes(g);
      return {
        value: g,
        label: this.bp.mobile() && g !== 'raw' ? g : t.gapNames[g],
        tooltip: needsClim && !climOk ? `${t.gapHints[g]} (${t.gapNeedsH2o})` : t.gapHints[g],
        disabled: off || (needsClim && !climOk)
      };
    });
  });

  readonly styleOptions = computed<SwitcherOption<CloudStyle>[]>(() => {
    const t = this.i18n.t();
    return STYLES.map(s => ({ value: s, label: t.styleNames[s], tooltip: t.styleHints[s] }));
  });

  readonly basemapOptions = computed<SwitcherOption<Basemap>[]>(() => {
    const t = this.i18n.t();
    return BASEMAPS.map(b => ({ value: b, label: t.basemapNames[b], tooltip: t.basemapHints[b] }));
  });

  /** CSS class for the legend ramp: the natural look depends on the species, value scales do not. */
  readonly rampClass = computed(() => {
    const style = this.state.style();
    return style === 'natural' ? `dock__ramp--natural-${this.state.species()}` : `dock__ramp--${style}`;
  });

  readonly legendKeysText = computed(() => {
    const t = this.i18n.t();
    return [t.legendNoData, t.legendFilled, t.legendModel, t.legendCap, `${t.legendCapGrow} / ${t.legendCapShrink}`].join(' · ');
  });

  readonly timelineLabels = computed<DualTimelineLabels>(() => {
    const t = this.i18n.t();
    return { lang: t.htmlLang, marsYear: t.marsYearShort, seasons: t.seasons, northernShort: t.northernShort, ariaLabel: t.timelineLabel, gapLabel: t.panel.gapLabel };
  });

  /** Earth and Mars dates of the selected day, plus per-day stats. */
  readonly readout = computed(() => {
    const f = this.state.frame();
    const meta = this.data.meta();
    const t = this.i18n.t();
    if (!f || !meta) return null;
    const earth = new Intl.DateTimeFormat(t.htmlLang, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(f.date));
    const mixShares = f.shares
      ? Object.entries(f.shares)
          .map(([k, v]) => `${k} ${Math.round(v * 100)}%`)
          .join(' · ')
      : null;
    return {
      earth,
      // "MY 38 · Ls 245° · northern autumn"
      mars: `${t.marsYearShort} ${f.my} · Ls ${Math.round(f.ls) % 360}° · ${t.seasonsNorthern[northernSeason(f.ls)]}`,
      aphelion: isAphelionCloudSeason(f.ls),
      mean: f.mean === null ? '—' : f.mean.toFixed(f.mean < 0.1 ? 3 : 2),
      mixShares
    };
  });

  /** Coverage of the composed day: observed / estimated / missing cells with counts and shares. */
  readonly cov = computed(() => {
    const c = this.state.coverage();
    const t = this.i18n.t();
    if (!c || this.state.shownIndex() !== this.state.frameIndex()) return null;
    const nf = new Intl.NumberFormat(t.htmlLang);
    const pf = new Intl.NumberFormat(t.htmlLang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const row = (key: 'observed' | 'estimated' | 'missing', label: string) => {
      const n = c[key];
      const pct = (n / c.total) * 100;
      return { key, label, count: nf.format(n), pct, pctText: `${pf.format(pct)}%`, text: t.panel.covOfTotal.replace('{pct}', pf.format(pct)).replace('{n}', nf.format(c.total)) };
    };
    const base = this.state.baselineInfo();
    return {
      note: this.state.baselineOn() && base ? t.panel.covBaselineNote.replace('{n}', pf.format(base.avgDays)) : t.panel.covEstimatedHint,
      observedPct: `${pf.format((c.observed / c.total) * 100)}%`,
      total: nf.format(c.total),
      rows: [row('observed', t.panel.covObserved), row('estimated', t.panel.covEstimated), row('missing', t.panel.covMissing)],
      /** Screen-reader summary of the segmented bar. */
      summary: [row('observed', t.panel.covObserved), row('estimated', t.panel.covEstimated), row('missing', t.panel.covMissing)]
        .map(r => `${r.label} ${r.count} ${t.panel.covCells} (${r.pctText})`)
        .join(', ')
    };
  });

  readonly prevObsOk = computed(() => this.state.hasObservation(-1));
  readonly nextObsOk = computed(() => this.state.hasObservation(1));

  /** Instruments behind the current layer (dust and CO₂ always come from MCS). */
  private sourceNames(): string {
    const meta = this.data.meta();
    const inst = this.i18n.t().panel.instruments;
    const sp = this.state.species();
    const ids = sp === 'h2o' || sp === 'none' ? (meta?.sources ?? []) : ['mcs'];
    return ids.map(id => inst[id] ?? id.toUpperCase()).join(' · ');
  }

  /** "Water-ice · MARCI MY36 · MRO/MARCI" */
  readonly activeLayerText = computed(() => {
    const t = this.i18n.t();
    const meta = this.data.meta();
    if (!meta) return '';
    const id = this.state.datasetId() ?? meta.id;
    const base = this.state.baselineOn() ? [t.displayModeNames.base] : [];
    if (meta.imagery) return [t.datasetShort[id] ?? meta.title, this.sourceNames()].join(' · ');
    return [t.speciesNames[this.state.species()], ...base, t.datasetShort[id] ?? meta.title, this.sourceNames()].join(' · ');
  });

  /** Calendar days without observations that the last step or playback tick passed over. */
  readonly gapNote = computed(() => {
    const g = this.state.gapNotice();
    const t = this.i18n.t();
    if (!g) return null;
    const fmt = new Intl.DateTimeFormat(t.htmlLang, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    const from = fmt.format(new Date(g.from));
    const to = fmt.format(new Date(g.to));
    return (from === to ? t.panel.noObsDay : t.panel.noObsRange).replace('{from}', from).replace('{to}', to);
  });

  /** Inline notice when the layer has nothing to show for this day (never a silent blank). */
  readonly emptyNotice = computed(() => {
    const t = this.i18n.t();
    const f = this.state.frame();
    const sp = this.state.species();
    if (!f || this.loadingDay() || sp === 'none' || this.state.isImagery() || this.state.baselineOn()) return null;
    const layer = t.speciesNames[sp];
    if (!this.state.availableSpecies().includes(sp)) return t.panel.emptyNotMeasured.replace('{layer}', layer);
    if (f.coverage <= 0) return (this.state.gapMode() === 'raw' ? t.panel.emptyNoObs : t.panel.emptyNoObsFilled).replace('{layer}', layer);
    return null;
  });

  /** Legend for the selected species and dataset encoding: meaning, unit (never a physical unit for an index), range. */
  readonly legend = computed(() => {
    const meta = this.data.meta();
    const sp = this.state.species();
    const t = this.i18n.t();
    if (!meta || sp === 'none' || meta.imagery) return null;
    const e = meta.encoding;
    const max = sp === 'dust' ? e.dustDisplayMax : sp === 'co2' ? e.co2DisplayMax : e.displayMax;
    const v = t.panel.variables;
    const kind = sp === 'co2' ? 'co2' : sp === 'dust' ? 'dust' : e.kind === 'tau' ? 'tau' : e.kind === 'tau-ir' ? 'tauIr' : 'index';
    const name = kind === 'co2' ? v.co2 : kind === 'dust' ? v.dust : kind === 'tau' ? v.h2o.tau : kind === 'tauIr' ? v.h2o.tauIr : v.h2o.index;
    const maxText = max === undefined ? '' : max < 0.1 ? max.toFixed(3) : max.toFixed(max < 1 ? 2 : 0);
    return {
      name,
      interp: t.panel.legendInterp[kind],
      unitLine: t.panel.legendUnit[kind],
      max: maxText,
      range: maxText ? `0–${maxText}` : '',
      source: this.sourceNames(),
      raw: this.state.baselineOn() || this.state.gapMode() === 'raw',
      derived: sp === 'co2'
    };
  });

  /** UV-colour pictures: no scale, a short reading guide with the three wavelength bands. */
  readonly imageryLegend = computed(() => {
    const ch = this.data.meta()?.imagery?.channels;
    const t = this.i18n.t();
    if (!ch) return null;
    const nm = (k: 'r' | 'g' | 'b') => `${ch[k][0]}–${ch[k][1]}`;
    return { title: t.panel.imgTitle, body: t.panel.imgBody.replace('{r}', nm('r')).replace('{g}', nm('g')).replace('{b}', nm('b')), note: t.panel.imgNote };
  });

  /** One-line baseline description: "Seasonal baseline · Ls 150–155° · average of 9 days of MAVEN/IUVS". */
  readonly baselineLine = computed(() => {
    const b = this.state.baselineInfo();
    if (!b || !this.state.baselineOn()) return null;
    const t = this.i18n.t();
    const forms = t.panel.dayCount;
    const form = new Intl.PluralRules(t.htmlLang).select(b.days);
    const days = (form === 'one' ? forms.one : form === 'few' ? forms.few : forms.other).replace('{n}', String(b.days));
    return t.panel.baselineLine
      .replace('{from}', String(b.lsFrom % 360))
      .replace('{to}', String(b.lsTo))
      .replace('{days}', days)
      .replace('{source}', this.sourceNames());
  });

  layerLabel(k: keyof Layers): string {
    const t = this.i18n.t();
    return { clouds: t.layerClouds, caps: t.layerCaps, regions: t.layerRegions, rovers: t.layerRovers, landers: t.layerLanders }[k];
  }

  layerSwatch(k: keyof Layers): string {
    return { clouds: '#eef2fb', caps: '#f3f5f8', regions: '#2f6fb0', rovers: '#d37400', landers: '#5b6478' }[k];
  }

  openGlossary(): void {
    this.popup.open({
      id: 'glossary',
      title: computed(() => this.i18n.t().glossary),
      description: computed(() => `${this.i18n.t().glossaryBody}\n\n${this.i18n.t().shortcuts}: ${this.i18n.t().shortcutsBody}`),
      size: 'md',
      actions: [{ label: computed(() => this.i18n.t().close), variant: 'default' }]
    });
  }

  openSources(): void {
    const t = this.i18n.t();
    this.popup.open({
      id: 'sources',
      title: computed(() => this.i18n.t().dataSources),
      component: SourcesBrowserComponent,
      componentInputs: {
        lang: this.i18n.lang(),
        labels: {
          intro: t.sourcesIntro,
          status: t.sourceStatus,
          coverage: t.sourceCoverage,
          latency: t.sourceLatency,
          method: t.sourceMethod,
          access: t.sourceAccess,
          show: t.sourceShow,
          showing: t.sourceShowing,
          website: t.sourceWebsite,
          notInApp: t.sourceNotInApp
        },
        datasets: this.data.index()?.datasets ?? [],
        activeDataset: this.state.datasetId(),
        onSelect: (id: string) => {
          void this.state.selectDataset(id);
          this.popup.close();
        }
      },
      size: 'lg',
      actions: [{ label: computed(() => this.i18n.t().close), variant: 'default' }]
    });
  }
}
