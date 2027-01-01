import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { LucideAngularModule, Pause, Play, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, ChevronUp, ChevronDown, Info, Loader, RefreshCw, Shapes } from 'lucide-angular';
import { ButtonComponent, ToggleComponent, TooltipDirective, BreakpointService } from '@kmd/design-system';
import { I18nService } from '../../core/i18n/i18n.service';
import { Dict } from '../../core/i18n/i18n.types';
import { DatasetMeta, Species } from '../../core/models/clouds.model';
import { CloudsDataService } from '../../core/services/clouds-data.service';
import { WindService } from '../../core/services/wind.service';
import { ShapesService } from '../../core/services/shapes.service';
import { TWILIGHT_DATASETS, TwilightDay, TwilightService } from '../../core/services/twilight.service';
import { VmcService } from '../../core/services/vmc.service';
import { AcsService } from '../../core/services/acs.service';
import { windRampCss } from '../../core/constants/wind-ramp';
import { isBriefing, DEFAULT_START, MarsStateService } from '../../core/services/mars-state.service';
import { isAphelionCloudSeason, northernSeason } from '../../core/utils/mars-season';
import { baselineLineText, layerSources, sourceNames } from '../../core/utils/layer-text';
import { DualTimelineComponent, DualTimelineLabels } from '../dual-timeline/dual-timeline.component';
import { AnalysisPanelComponent } from '../panels/analysis-panel.component';
import { DatasetPanelComponent } from '../panels/dataset-panel.component';
import { VisualPanelComponent } from '../panels/visual-panel.component';
import { CitedComponent } from '../cited/cited.component';
import { InfoTipComponent } from '../info/info-tip.component';
import { citeToken } from '../../core/utils/cite';
import { TerminatorNoteComponent } from '../terminator-note/terminator-note.component';
import { playHint } from './play-hint';
import { ScreenService } from '../../core/services/screen.service';
import { DayNoteButtonComponent, DayNoteComponent } from '../day-notes/day-note.component';

const SCALES_KEY = 'mars-clouds.scales';
/** Folded unless the visitor opened it. */
function loadScales(): boolean {
  try {
    return localStorage.getItem(SCALES_KEY) === 'on';
  } catch {
    return false;
  }
}

/** Data set and key publication behind each instrument, linked in the pictures' legend. */
const DATA_REFS: Record<string, string[]> = {
  acs: ['acs-data', 'stcherbinine2022'],
  marci: ['wolff2019', 'marci-maps'],
  mcs: ['mcs-ddr', 'kleinbohl2009'],
  exi: ['emm-sdc', 'jones2021'],
  iuvs: ['iuvs-l1b', 'mcclintock2015'],
  tes: ['tes-pds', 'christensen2001'],
  moc: ['mgs-mdgm', 'wang2002'],
  vmc: ['vmc-psa']
};

@Component({
  selector: 'app-dock',
  standalone: true,
  imports: [LucideAngularModule, ButtonComponent, ToggleComponent, TooltipDirective, DualTimelineComponent, AnalysisPanelComponent, DatasetPanelComponent, VisualPanelComponent, CitedComponent, InfoTipComponent, TerminatorNoteComponent, NgTemplateOutlet, DayNoteComponent, DayNoteButtonComponent],
  templateUrl: './dock.component.html',
  styleUrl: './dock.component.scss'
})
export class DockComponent {
  readonly i18n = inject(I18nService);
  readonly state = inject(MarsStateService);
  readonly data = inject(CloudsDataService);
  readonly bp = inject(BreakpointService);
  readonly screen = inject(ScreenService);
  private readonly windSvc = inject(WindService);
  readonly shapes = inject(ShapesService);
  readonly twilight = inject(TwilightService);
  readonly vmc = inject(VmcService);
  readonly acs = inject(AcsService);

  /** One-time highlight around the play button. */
  readonly playHint = playHint();

  readonly icons = { Pause, Play, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, ChevronUp, ChevronDown, Info, Loader, RefreshCw, Shapes };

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
  /** The latitude x height chart has its own controls: the dock keeps only the dates and the timeline there. */
  readonly heights = computed(() => this.state.view() === 'heights');
  readonly showOptions = computed(() => this.bp.mobile() && this.optionsOpen());

  toggleOptions(): void {
    this.optionsOpen.update(v => !v);
  }

  closeOptions(): void {
    this.optionsOpen.set(false);
  }

  /** "Values and scales": the lower block, folded until the visitor asks for it. Remembered in this browser. */
  readonly scalesOpen = signal(loadScales());

  toggleScales(): void {
    const open = !this.scalesOpen();
    this.scalesOpen.set(open);
    try {
      localStorage.setItem(SCALES_KEY, open ? 'on' : 'off');
    } catch {
      // localStorage unavailable: for this visit only
    }
  }

  /** While folded, short words for what the opened block would warn of, with the full wording behind each. */
  readonly flags = computed(() => {
    if (this.scalesOpen() || this.heights()) return [];
    const t = this.i18n.t();
    const f = t.panel.flags;
    const lg = this.occLegend() ? null : this.legend();
    const out: { text: string; full: string }[] = [];
    const base = this.baselineLine();
    if (base) out.push({ text: f.base, full: base });
    else if (lg && !lg.raw) out.push({ text: f.estimated, full: t.panel.qualityEstimated });
    if (lg?.derived) out.push({ text: f.derived, full: t.panel.qualityDerived });
    if (this.windLg()) out.push({ text: f.wind, full: t.wind.notice });
    return out;
  });

  /** Coverage cell counts: open on wide screens, collapsed to the bar on narrow ones. */
  readonly covOpen = signal(!this.bp.tablet());

  // ---- modelled wind layer

  readonly windRamp = windRampCss();
  /** Legend of the wind streaks: colour scale in m/s and km/h, what height, and that it is a model of another year. */
  readonly windLg = computed(() => {
    const idx = this.windSvc.index();
    if (!this.state.windOn() || !idx || this.heights() || this.windSvc.blocked()) return null;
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

  /**
   * CSS class for the legend ramp: the natural look depends on the species, value scales do not. On the dark
   * briefing planets the Ice and dust ramps run the other way (as in the globe shader).
   */
  readonly rampClass = computed(() => {
    const style = this.state.style();
    const species = this.state.species();
    const basemap = this.state.basemap();
    // Briefing Mars has its own ground colour, ice scale and dust colours on top of the dark ramps
    const dark = isBriefing(basemap) ? ' dock__ramp--dark' + (basemap === 'briefing-mars' ? ' dock__ramp--mars' : '') : '';
    if (style === 'natural') return `dock__ramp--natural-${species}${dark}`;
    // The Ice colours draw the dust layer in browns, on every planet
    if (style === 'ice') return `dock__ramp--${species === 'dust' ? 'dust' : 'ice'}${dark}`;
    return `dock__ramp--${style}`;
  });

  readonly legendKeysText = computed(() => {
    const t = this.i18n.t();
    const lg = this.legend();
    // The scale's unit and source live here, not in the panel itself
    const about = lg ? [lg.interp, `${t.panel.unit}: ${lg.unitLine}`, `${t.panel.source}: ${lg.source}`] : [];
    const note = lg && t.panel.datasetNote[this.numeric()?.id ?? ''];
    if (note) about.push(note);
    const noData = this.state.basemap() === 'briefing' ? t.legendNoDataHatched : t.legendNoData;
    const caps = this.state.layers().caps ? [t.legendCap, `${t.legendCapGrow} / ${t.legendCapShrink}`] : [];
    if (lg && this.numeric()?.encoding.kind === 'index' && this.state.species() === 'h2o') about.push(t.panel.legendIndexZero);
    return [...about, noData, ...(this.state.shots() ? [] : [t.legendFilled, t.legendModel]), ...caps].join(' · ');
  });

  readonly timelineLabels = computed<DualTimelineLabels>(() => {
    const t = this.i18n.t();
    const gapLabel = t.panel.pictures[this.data.meta()?.id ?? '']?.gapLabel ?? t.panel.gapLabel;
    const ariaLabel = this.state.shots() ? t.shots.timeline[this.state.shotKind()] : t.timelineLabel;
    return { lang: t.htmlLang, marsYear: t.marsYearShort, seasons: t.seasons, northernShort: t.northernShort, ariaLabel, gapLabel };
  });

  /** Earth and Mars dates of the selected day, plus per-day stats. */
  readonly readout = computed(() => {
    const f = this.state.frame();
    const meta = this.data.meta();
    const t = this.i18n.t();
    if (!f || !meta) return null;
    const earth = new Intl.DateTimeFormat(t.htmlLang, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(f.date));
    // A single photo: when it was taken (a MAVEN scan: from start to end) and which of the day's it is
    const clock = (iso: string) => iso.slice(11, 16);
    const shot =
      this.state.shots() && f.n && f.of
        ? { time: `${f.scan ? `${clock(f.scan[0])}–${clock(f.scan[1])}` : clock(f.date)} UTC`, of: t.shots.of[this.state.shotKind()](f.n, f.of) }
        : null;
    const mixShares = f.shares
      ? Object.entries(f.shares)
          .map(([k, v]) => `${k} ${Math.round(v * 100)}%`)
          .join(' · ')
      : null;
    return {
      earth,
      shot,
      // "MY 38 · Ls 245° · northern autumn"
      mars: `${t.marsYearShort} ${f.my} · Ls ${Math.round(f.ls) % 360}° · ${t.seasonsNorthern[northernSeason(f.ls)]}`,
      aphelion: isAphelionCloudSeason(f.ls),
      mixShares
    };
  });

  /**
   * Coverage of the composed day: observed / estimated / missing cells with counts and shares. While the next day
   * loads, the last day's figures stay (marked stale) so the panel keeps its size.
   */
  readonly cov = computed(() => {
    const c = this.state.coverage();
    const t = this.i18n.t();
    if (!c) return null;
    const stale = this.state.shownIndex() !== this.state.frameIndex();
    const nf = new Intl.NumberFormat(t.htmlLang);
    const pf = new Intl.NumberFormat(t.htmlLang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const row = (key: 'observed' | 'estimated' | 'missing', label: string) => {
      const n = c[key];
      const pct = (n / c.total) * 100;
      return { key, label, count: nf.format(n), pct, pctText: `${pf.format(pct)}%`, text: t.panel.covOfTotal.replace('{pct}', pf.format(pct)).replace('{n}', nf.format(c.total)) };
    };
    const base = this.state.baselineInfo();
    return {
      stale,
      title: this.state.shots() ? t.shots.coverageTitle : t.panel.coverageTitle,
      hint: this.state.shots() ? t.shots.coverageNote : t.coverageHint,
      note: this.state.shots() ? '' : this.state.baselineOn() && base ? t.panel.covBaselineNote.replace('{n}', pf.format(base.avgDays)) : t.panel.covEstimatedHint,
      observedPct: `${pf.format((c.observed / c.total) * 100)}%`,
      rows: [row('observed', t.panel.covObserved), row('estimated', t.panel.covEstimated), row('missing', t.panel.covMissing)],
      /** Screen-reader summary of the segmented bar. */
      summary: [row('observed', t.panel.covObserved), row('estimated', t.panel.covEstimated), row('missing', t.panel.covMissing)]
        .map(r => `${r.label} ${r.count} ${t.panel.covCells} (${r.pctText})`)
        .join(', ')
    };
  });

  /** "Follow photo" is there only where there is a picture to go to: never on day maps of the whole planet. */
  readonly followOffered = computed(() => {
    if (this.heights() || this.state.baselineOn()) return false;
    return this.vmc.isDataset() || (this.state.view() === 'globe' && (this.acs.on() || this.state.shots()));
  });

  /** The step and skip buttons, named after what they move by. */
  readonly stepLabels = computed(() => {
    const t = this.i18n.t();
    if (!this.state.shots()) return { prev: t.prevDay, next: t.nextDay, skipPrev: t.panel.prevObs, skipNext: t.panel.nextObs };
    const kind = this.state.shotKind();
    return { prev: t.shots.previous[kind], next: t.shots.next[kind], skipPrev: t.shots.previousDay, skipNext: t.shots.nextDay };
  });

  readonly prevObsOk = computed(() => this.state.hasObservation(-1));
  readonly nextObsOk = computed(() => this.state.hasObservation(1));

  /** The dataset with values on screen: the chosen one, or the one beside a picture dataset in a split screen. */
  private readonly numeric = computed(() => {
    const meta = this.data.meta();
    if (!meta?.imagery) return meta;
    const other = this.data.compareMeta();
    return other && !other.imagery ? other : null;
  });

  /** The picture dataset on screen, on either side. */
  private readonly picture = computed(() => {
    const meta = this.data.meta();
    if (meta?.imagery) return meta;
    const other = this.state.comparePin() === null ? this.data.compareMeta() : null;
    return other?.imagery ? other : null;
  });

  /** Instruments behind the current layer. */
  private sourceNames(): string {
    return sourceNames(this.i18n.t(), this.numeric()?.sources, this.state.species());
  }

  /** Calendar days without observations that the last step or playback tick passed over. */
  readonly gapNote = computed(() => {
    const g = this.state.gapNotice();
    const asked = this.state.shotDayNotice();
    const t = this.i18n.t();
    if (!g && !asked) return null;
    const fmt = new Intl.DateTimeFormat(t.htmlLang, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    if (!g) return t.shots.dayNotice.replace('{asked}', fmt.format(new Date(asked!.asked))).replace('{shown}', fmt.format(new Date(asked!.shown)));
    const from = fmt.format(new Date(g.from));
    const to = fmt.format(new Date(g.to));
    const own = t.panel.pictures[this.data.meta()?.id ?? ''];
    return (from === to ? (own?.noObsDay ?? t.panel.noObsDay) : (own?.noObsRange ?? t.panel.noObsRange)).replace('{from}', from).replace('{to}', to);
  });

  /** Inline notice when the layer has nothing to show for this day (never a silent blank). */
  readonly emptyNotice = computed(() => {
    const t = this.i18n.t();
    const f = this.state.frame();
    const sp = this.state.species();
    if (!f || this.loadingDay() || this.state.isImagery() || this.state.baselineOn()) return null;
    const layer = t.speciesNames[sp];
    if (!this.state.availableSpecies().includes(sp)) return t.panel.emptyNotMeasured.replace('{layer}', layer);
    if (f.coverage <= 0 && this.state.shots()) return t.shots.empty.replace('{layer}', layer);
    if (f.coverage <= 0) return (this.state.gapMode() === 'raw' ? t.panel.emptyNoObs : t.panel.emptyNoObsFilled).replace('{layer}', layer);
    return null;
  });

  /** Legend of the occurrence map while it is on the globe or the 2D map. */
  readonly occLegend = computed(() => {
    const map = this.shapes.map();
    if (!map) return null;
    const t = this.i18n.t();
    const ls = map.period === 'season' ? `Ls ${map.bin * 30}–${(map.bin + 1) * 30}°` : null;
    return {
      name: t.shapes.legendName[map.cls],
      max: `${Math.round(map.max * 100)}%${map.period === 'season' ? '+' : ''}`,
      period: ls ?? t.shapes.periods.year,
      noData: this.state.basemap() === 'briefing' ? t.shapes.noDataHatched : t.shapes.noData,
      about: `${t.shapes.mapHint} ${t.shapes.about}`
    };
  });

  /** One line on the shown day's outlines, floating above the dock (so the dock never moves). */
  readonly shapeCount = computed(() => {
    // Each half that can have detections; in a split screen each is named
    const halves = this.shapes.halves().filter(h => this.shapes.hasSet(h.dataset));
    if (!halves.length || this.shapes.loading() || this.shapes.outlinesFailed()) return null;
    const t = this.i18n.t();
    const rules = new Intl.PluralRules(t.htmlLang);
    return halves
      .map(half => {
        let text = t.shapes.notAnalysed;
        if (half.list) {
          const parts = (['disk', 'wave'] as const).flatMap(cls => {
            const n = half.list!.filter(d => d[0] === cls).length;
            const forms = t.shapes.count[cls];
            const form = rules.select(n) as keyof typeof forms;
            return n ? [(forms[form] ?? forms.other).replace('{n}', String(n))] : [];
          });
          // Listed twilight clouds join the day's count; where there are none, nothing is said about them
          const listed = this.twilight.halves().find(h => h.side === half.side)?.day.clouds.length;
          if (listed) {
            const forms = t.shapes.twilight.count;
            parts.push((forms[rules.select(listed) as keyof typeof forms] ?? forms.other).replace('{n}', String(listed)));
          }
          text = parts.join(', ') || (TWILIGHT_DATASETS.has(half.dataset) ? t.shapes.twilight.noDisks : t.shapes.none);
          if (half.wavesSkipped) text += ` · ${t.shapes.wavesSkipped}`;
        }
        const split = half.side !== 'all' && this.state.comparePin() === null;
        const name = split ? `${t.datasetShort[half.dataset] ?? half.dataset}: ` : '';
        return name + text;
      })
      .join(' | ');
  });

  /** The (i) beside the count on a day with listed twilight clouds: when, how big, how high, and how sure. */
  readonly twilightInfo = computed(() => {
    const t = this.i18n.t();
    const s = t.shapes.twilight;
    const num = (v: number) => new Intl.NumberFormat(t.htmlLang, { maximumFractionDigits: 0 }).format(v);
    const span = (values: number[]) => {
      const lo = num(Math.min(...values));
      const hi = num(Math.max(...values));
      return lo === hi ? lo : `${lo}–${hi}`;
    };
    // Both halves of a split screen can show the same day: told once
    const days = [...new Map(this.twilight.halves().map(h => [h.day.date, h.day])).values()];
    if (!days.length) return null;
    const each = days.map(day => {
      const times = [...new Set([day.clouds[0], day.clouds[day.clouds.length - 1]].map(c => c.utc.slice(11, 16)))];
      return s.info
        .replace('{date}', this.dayName(day, true))
        .replace('{time}', times.join('–'))
        .replace('{sizes}', day.clouds.map(c => `${num(c.length_along_km)} × ${num(c.width_across_km)} km`).join(', '))
        .replace('{km}', span(day.clouds.map(c => c.min_height_km)))
        .replace('{screened}', span(day.clouds.map(c => c.min_height_screened_km)))
        .replace('{sza}', span([...day.clouds.map(c => c.sza_min), ...day.clouds.map(c => c.sza_max)]));
    });
    return [...each, s.caveat].join(' ');
  });

  /** The way from a MAVEN day without listed twilight clouds to the closest day that has some. */
  readonly twilightLink = computed(() => {
    const day = this.twilight.nearest();
    return day ? { day, text: this.i18n.t().shapes.twilight.nearest.replace('{date}', this.dayName(day, false)) } : null;
  });

  private dayName(day: TwilightDay, year: boolean): string {
    const options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', timeZone: 'UTC' };
    if (year) options.year = 'numeric';
    return new Intl.DateTimeFormat(this.i18n.t().htmlLang, options).format(new Date(`${day.date}T00:00:00Z`));
  }

  /** Legend for the selected species and dataset encoding: meaning, unit (never a physical unit for an index), range. */
  readonly legend = computed(() => {
    const meta = this.numeric();
    const sp = this.state.species();
    const t = this.i18n.t();
    if (!meta) return null;
    const e = meta.encoding;
    const max = sp === 'dust' ? e.dustDisplayMax : sp === 'co2' ? e.co2DisplayMax : e.displayMax;
    const v = t.panel.variables;
    const kind = sp === 'co2' ? 'co2' : sp === 'dust' ? 'dust' : e.kind === 'tau' ? 'tau' : e.kind === 'tau-ir' ? 'tauIr' : 'index';
    const name = kind === 'co2' ? v.co2 : kind === 'dust' ? v.dust : kind === 'tau' ? v.h2o.tau : kind === 'tauIr' ? v.h2o.tauIr : v.h2o.index;
    // The index scale is the visitor's choice and prints as offered (0.3 / 0.5 / 0.8)
    const maxText = kind === 'index' ? String(this.state.indexMax()) : max === undefined ? '' : max < 0.1 ? max.toFixed(3) : max.toFixed(max < 1 ? 2 : 0);
    const own = sp === 'co2' ? undefined : t.panel.layerText[meta.id]?.[sp];
    const raw = this.state.baselineOn() || this.state.gap() === 'raw';
    return {
      see: this.seeText(meta, sp, kind, raw),
      name: own?.name ?? name,
      interp: own?.interp ?? t.panel.legendInterp[kind],
      unitLine: own?.unit ?? t.panel.legendUnit[kind],
      max: maxText,
      range: maxText ? `0–${maxText}` : '',
      source: this.sourceNames(),
      raw,
      derived: sp === 'co2'
    };
  });

  /** What the colours mean, when it was seen and why parts are empty, in plain words. */
  private seeText(meta: DatasetMeta, sp: Species, kind: keyof Dict['panel']['see']['colour'], raw: boolean): string {
    const see = this.i18n.t().panel.see;
    const other = this.data.compareMeta();
    // Ice comes from Hope where it looked and from MCS elsewhere; dust and CO2 are MCS alone
    const source = meta.id === 'mix-2025' && sp === 'h2o' ? 'mix' : meta.id === 'mix-2025' || meta.id === 'mcs-2025' ? 'mcs' : null;
    const own = { 'marci-my36': 'marci', 'tes-my25': 'tes', 'exi-2025': 'exi', 'iuvs-2025': 'iuvs', 'mix-uv-2025': 'mixUv' } as const;
    const shot = meta.shots ? (this.state.shotKind() === 'image' ? 'image' : 'scan') : null;
    let when: keyof typeof see.when = source ?? own[meta.id as keyof typeof own] ?? 'split';
    if (this.state.baselineOn()) when = 'base';
    else if (other && !other.imagery && other.id !== meta.id) when = 'split';
    else if (sp === 'co2') when = 'co2';
    else if (shot) when = shot === 'image' ? 'exiShot' : 'iuvsShot';
    const tracks = meta.id === 'tes-my25' || source === 'mcs';
    const empty = this.state.baselineOn() ? 'base' : !raw ? 'filled' : (shot ?? (tracks ? 'track' : 'day'));
    // The blue briefing planet hatches what has no value; every other planet greys or darkens it
    const shade = this.state.basemap() === 'briefing' ? see.hatched : see.shaded;
    return [see.colour[kind], see.when[when], see.empty[empty].replace('{shade}', shade)].join(' ');
  }

  /** Pictures: no scale, a short reading guide with what the colours are, and the credit. */
  readonly imageryLegend = computed(() => {
    const meta = this.picture();
    const text = meta && this.i18n.t().panel.pictures[meta.id];
    if (!meta || !text) return null;
    const ch = meta.imagery?.channels;
    const nm = (k: 'r' | 'g' | 'b') => (ch ? `${ch[k][0]}–${ch[k][1]}` : '');
    const refs = citeToken(meta.sources.flatMap(id => DATA_REFS[id] ?? []));
    // The plain words stay under the title; bands, filters and stretch are read behind the (i)
    const about = `${text.body.replace('{r}', nm('r')).replace('{g}', nm('g')).replace('{b}', nm('b'))} ${text.about}`;
    return { refs, title: text.title, about, see: (meta.shots && text.seeShot) || text.see, note: text.note };
  });

  /** One-line baseline description: "Seasonal baseline · Ls 150–155° · average of 9 days of MAVEN/IUVS". */
  readonly baselineLine = computed(() => {
    const b = this.state.baselineInfo();
    if (!b || !this.state.baselineOn()) return null;
    return baselineLineText(this.i18n.t(), b, this.sourceNames());
  });
}
