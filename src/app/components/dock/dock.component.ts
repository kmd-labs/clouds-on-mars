import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { LucideAngularModule, Pause, Play, ChevronLeft, ChevronRight, BookOpen, Database, SlidersHorizontal, Info, Loader, Columns2, RotateCcw, ChevronDown } from 'lucide-angular';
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
import { BASEMAPS, Basemap, CloudStyle, Layers, MarsStateService, SPEEDS, STYLES, WINDOWS } from '../../core/services/mars-state.service';
import { isAphelionCloudSeason, northernSeason } from '../../core/utils/mars-season';
import { CLIMATOLOGY_MODES, GapMode } from '../../core/utils/compose';
import { Species } from '../../core/models/clouds.model';
import { DualTimelineComponent, DualTimelineLabels } from '../dual-timeline/dual-timeline.component';
import { SourcesBrowserComponent } from '../sources-browser/sources-browser.component';

type DockTab = 'datasets' | 'layers' | 'visual' | 'time';

@Component({
  selector: 'app-dock',
  standalone: true,
  imports: [LucideAngularModule, ButtonComponent, DropdownComponent, SwitcherComponent, ToggleComponent, TooltipDirective, DualTimelineComponent, NgTemplateOutlet],
  templateUrl: './dock.component.html',
  styleUrl: './dock.component.scss'
})
export class DockComponent {
  readonly i18n = inject(I18nService);
  readonly state = inject(MarsStateService);
  readonly data = inject(CloudsDataService);
  readonly bp = inject(BreakpointService);
  private readonly popup = inject(PopupService);

  readonly icons = { Pause, Play, ChevronLeft, ChevronRight, BookOpen, Database, SlidersHorizontal, Info, Loader, Columns2, RotateCcw, ChevronDown };

  /** Split-screen comparison: any other dataset, or off. */
  readonly compareOptions = computed<DropdownOption<string>[]>(() => {
    const t = this.i18n.t();
    const current = this.state.datasetId();
    return [
      { value: '', label: t.compareNone },
      ...(this.data.index()?.datasets ?? [])
        .filter(d => d.id !== current)
        .map(d => ({ value: d.id, label: t.datasetShort[d.id] ?? d.title, description: t.datasetDesc[d.id] }))
    ];
  });

  setCompare(id: string): void {
    void this.state.selectCompare(id || null);
  }

  /** Settings are grouped in four titled tabs so the dock stays compact. */
  readonly tab = signal<DockTab>('layers');
  readonly tabOptions = computed<SwitcherOption<DockTab>[]>(() => {
    const p = this.i18n.t().panel;
    return (['datasets', 'layers', 'visual', 'time'] as DockTab[]).map(k => ({ value: k, label: p.groupsShort[k], tooltip: p.groups[k] }));
  });
  readonly groupTitle = computed(() => this.i18n.t().panel.groups[this.tab()]);

  /** "Advanced" disclosure: comparison, window length and playback speed. */
  readonly advancedOpen = signal(false);

  readonly datasetOptions = computed<DropdownOption<string>[]>(() => {
    const t = this.i18n.t();
    return (this.data.index()?.datasets ?? []).map(d => ({ value: d.id, label: t.datasetShort[d.id] ?? d.title, description: t.datasetDesc[d.id] }));
  });

  setDataset(id: string): void {
    if (id) void this.state.selectDataset(id);
  }

  /** Focus presets on the globe (latitude, east longitude, camera altitude). */
  readonly focusPresets: { key: 'tharsis' | 'north' | 'south'; lat: number; lon: number; altitude: number }[] = [
    { key: 'tharsis', lat: 1, lon: -112, altitude: 3.2 },
    { key: 'north', lat: 80, lon: 0, altitude: 2.6 },
    { key: 'south', lat: -80, lon: 0, altitude: 2.6 }
  ];

  focus(p: { lat: number; lon: number; altitude: number }): void {
    if (this.state.view() !== 'globe') {
      this.state.view.set('globe');
      // let the globe leave the map view first, it ignores fly requests while a map is shown
      setTimeout(() => this.state.flyTo(p.lat, p.lon, p.altitude), 80);
    } else this.state.flyTo(p.lat, p.lon, p.altitude);
  }

  /** The selected day is still being loaded or composed. */
  readonly loadingDay = computed(() => this.data.status() === 'ready' && this.state.shownIndex() !== this.state.frameIndex());

  readonly legendKeysText = computed(() => {
    const t = this.i18n.t();
    return [t.legendNoData, t.legendFilled, t.legendModel, t.legendCap, `${t.legendCapGrow} / ${t.legendCapShrink}`].join(' · ');
  });
  /** On phones the dock starts collapsed to date + timeline; the options open on demand. */
  private readonly optionsOpen = signal(false);
  readonly showOptions = computed(() => !this.bp.mobile() || this.optionsOpen());

  toggleOptions(): void {
    this.optionsOpen.update(v => !v);
  }
  readonly layerKeys: (keyof Layers)[] = ['clouds', 'caps', 'regions', 'rovers', 'landers'];

  readonly speedOptions = computed<SwitcherOption<number>[]>(() =>
    SPEEDS.map(s => ({ value: s, label: `${s}×`, tooltip: `${s} ${this.i18n.t().daysPerSecond}` }))
  );

  readonly windowOptions = computed<SwitcherOption<number>[]>(() =>
    WINDOWS.map(w => ({ value: w, label: `${w}`, tooltip: `${w} ${this.i18n.t().days}` }))
  );

  readonly speciesOptions = computed<SwitcherOption<Species>[]>(() => {
    const t = this.i18n.t();
    const avail = this.state.availableSpecies();
    return (['h2o', 'co2', 'dust'] as Species[]).map(s => ({
      value: s,
      label: t.speciesNames[s],
      tooltip: avail.includes(s) ? t.speciesHints[s] : `${t.speciesNames[s]}: ${t.speciesUnavailable}`,
      disabled: !avail.includes(s)
    }));
  });

  readonly gapOptions = computed<SwitcherOption<GapMode>[]>(() => {
    const t = this.i18n.t();
    const climOk = this.state.species() === 'h2o' && !!this.data.meta()?.climGain && !!this.data.climIndex();
    return (['raw', 'A', 'C', 'D', 'E'] as GapMode[]).map(g => {
      const needsClim = CLIMATOLOGY_MODES.includes(g);
      return {
        value: g,
        label: this.bp.mobile() && g !== 'raw' ? g : t.gapNames[g],
        tooltip: needsClim && !climOk ? `${t.gapHints[g]} (${t.gapNeedsH2o})` : t.gapHints[g],
        disabled: needsClim && !climOk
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
      mars: `${t.marsYear} ${f.my} · Ls ${f.ls.toFixed(1)}° · ${t.northernPrefix} ${t.seasons[northernSeason(f.ls)]}`,
      aphelion: isAphelionCloudSeason(f.ls),
      coverage: `${Math.round(f.coverage * 100)}%`,
      coveragePct: Math.round(f.coverage * 100),
      mean: f.mean === null ? "—" : f.mean.toFixed(f.mean < 0.1 ? 3 : 2),
      mixShares
    };
  });

  /** Instruments behind the current layer (dust and CO₂ always come from MCS). */
  private sourceNames(): string {
    const meta = this.data.meta();
    const inst = this.i18n.t().panel.instruments;
    const ids = this.state.species() === 'h2o' ? (meta?.sources ?? []) : ['mcs'];
    return ids.map(id => inst[id] ?? id.toUpperCase()).join(' · ');
  }

  /** "Water-ice · MARCI MY36 · MRO/MARCI" */
  readonly activeLayerText = computed(() => {
    const t = this.i18n.t();
    const meta = this.data.meta();
    if (!meta) return '';
    const id = this.state.datasetId() ?? meta.id;
    return [t.speciesNames[this.state.species()], t.datasetShort[id] ?? meta.title, this.sourceNames()].join(' · ');
  });

  /** Inline notice when the layer has nothing to show for this day (never a silent blank). */
  readonly emptyNotice = computed(() => {
    const t = this.i18n.t();
    const f = this.state.frame();
    const sp = this.state.species();
    if (!f || this.loadingDay()) return null;
    const layer = t.speciesNames[sp];
    if (!this.state.availableSpecies().includes(sp)) return t.panel.emptyNotMeasured.replace('{layer}', layer);
    if (f.coverage <= 0) return (this.state.gapMode() === 'raw' ? t.panel.emptyNoObs : t.panel.emptyNoObsFilled).replace('{layer}', layer);
    return null;
  });

  /** Legend for the selected species and dataset encoding (no invented units). */
  readonly legend = computed(() => {
    const meta = this.data.meta();
    const sp = this.state.species();
    const t = this.i18n.t();
    if (!meta) return null;
    const e = meta.encoding;
    const unit = sp === 'dust' ? e.dustUnit : sp === 'co2' ? e.co2Unit : e.unit;
    const max = sp === 'dust' ? e.dustDisplayMax : sp === 'co2' ? e.co2DisplayMax : e.displayMax;
    const v = t.panel.variables;
    const name = sp === 'co2' ? v.co2 : sp === 'dust' ? v.dust : e.kind === 'tau' ? v.h2o.tau : e.kind === 'tau-ir' ? v.h2o.tauIr : v.h2o.index;
    return {
      name,
      unit: unit ?? '',
      unitLine: [unit, t.panel.dimensionless].filter(Boolean).join(' · '),
      max: max === undefined ? '' : max < 0.1 ? max.toFixed(3) : max.toFixed(max < 1 ? 2 : 0),
      source: this.sourceNames(),
      raw: this.state.gapMode() === 'raw',
      derived: sp === 'co2'
    };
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
