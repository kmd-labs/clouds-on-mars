import { Component, computed, inject, input } from '@angular/core';
import { BreakpointService, SwitcherComponent, SwitcherOption } from '@kmd/design-system';
import { I18nService } from '../../core/i18n/i18n.service';
import { InfoTipComponent } from '../info/info-tip.component';
import { CloudsDataService } from '../../core/services/clouds-data.service';
import { AnalysisMode, BASELINE_WINDOWS, MarsStateService, WINDOWS } from '../../core/services/mars-state.service';
import { CLIMATOLOGY_MODES, GapMode } from '../../core/utils/compose';
import { BaselineWindow, Species } from '../../core/models/clouds.model';
import { baselineLineText, sourceNames } from '../../core/utils/layer-text';

let nextId = 0;

/**
 * "Analysis": how the numbers are made. The atmospheric layer, then day by day or the seasonal baseline, then gap
 * filling ("full images instead of stripes"). Shown in the header Analysis pill, and in the dock's settings sheet
 * on phones.
 */
@Component({
  selector: 'app-analysis-panel',
  standalone: true,
  imports: [SwitcherComponent, InfoTipComponent],
  templateUrl: './analysis-panel.component.html',
  styleUrl: './analysis-panel.component.scss'
})
export class AnalysisPanelComponent {
  readonly i18n = inject(I18nService);
  readonly state = inject(MarsStateService);
  private readonly data = inject(CloudsDataService);
  private readonly bp = inject(BreakpointService);

  /** Inside the phone settings sheet (bigger targets). */
  readonly sheet = input(false);
  readonly uid = `analysis-${nextId++}`;

  /** Day by day, shot by shot (where the dataset has single photos) or the seasonal baseline. */
  readonly displayOptions = computed<SwitcherOption<AnalysisMode>[]>(() => {
    const t = this.i18n.t();
    // Single photos carry no baseline of their own: the dataset's daily maps do
    const off = this.state.isImagery() || (!this.state.shots() && !this.data.meta()?.baseline);
    const modes: AnalysisMode[] = this.state.shotsOffered() ? ['day', 'shot', 'base'] : ['day', 'base'];
    return modes.map(m => ({
      value: m,
      label: modes.length > 2 ? t.mode.short[m] : t.displayModeNames[m],
      tooltip: m === 'base' && off ? (this.picture()?.noBaseline ?? t.baselineUnavailable) : t.displayModeHints[m],
      disabled: m === 'base' && off
    }));
  });

  /** Averaging window of the baseline: 10 days (one 5° Ls bin) or 30 days (±15 days, lightly smoothed). */
  readonly baselineWindowOptions = computed<SwitcherOption<BaselineWindow>[]>(() => {
    const w = this.i18n.t().mode.baselineWindows;
    return BASELINE_WINDOWS.map(v => ({ value: v, label: v === 10 ? w.w10 : w.w30, disabled: v === 30 && !this.data.meta()?.baseline30 }));
  });

  /** The chosen picture dataset's own texts (null for numeric datasets). */
  private picture() {
    return this.data.meta()?.imagery ? (this.i18n.t().panel.pictures[this.data.meta()!.id] ?? null) : null;
  }

  /** The dataset's own wording for a layer, else the generic one. */
  private speciesHint(s: Species): string {
    const t = this.i18n.t();
    const own = s === 'co2' ? undefined : t.panel.layerText[this.data.meta()?.id ?? '']?.[s];
    return own?.hint ?? t.speciesHints[s];
  }

  /** Why gap filling is inactive (single photo, baseline or pictures), else null. */
  readonly gapOffNote = computed(() => {
    const t = this.i18n.t();
    if (this.state.shots()) return t.shots.gapOff;
    return this.picture()?.gapOff ?? (this.state.baselineOn() ? t.gapOffBaseline : null);
  });

  readonly gapOptions = computed<SwitcherOption<GapMode>[]>(() => {
    const t = this.i18n.t();
    const climOk = this.state.species() === 'h2o' && !!this.data.meta()?.climGain && !!this.data.climIndex();
    const off = !!this.gapOffNote();
    return (['raw', 'A', 'C', 'D', 'E'] as GapMode[]).map(g => {
      const needsClim = CLIMATOLOGY_MODES.includes(g);
      return {
        value: g,
        label: t.gapNames[g],
        tooltip: needsClim && !climOk ? `${t.gapHints[g]} (${t.gapNeedsH2o})` : t.gapHints[g],
        disabled: off || (needsClim && !climOk)
      };
    });
  });

  readonly windowOptions = computed<SwitcherOption<number>[]>(() =>
    WINDOWS.map(w => ({ value: w, label: `${w}`, tooltip: `${w} ${this.i18n.t().days}` }))
  );

  readonly speciesOptions = computed<SwitcherOption<Species>[]>(() => {
    const t = this.i18n.t();
    const avail = this.state.availableSpecies();
    const picture = this.picture();
    return (['h2o', 'co2', 'dust'] as Species[]).map(s => {
      // Single profiles have no map layer to choose
      const ok = avail.includes(s) && !this.state.isPoints();
      return {
        value: s,
        label: t.speciesNames[s],
        tooltip: picture ? picture.layer : ok ? this.speciesHint(s) : `${t.speciesNames[s]}: ${t.speciesUnavailable}`,
        disabled: !ok
      };
    });
  });

  /** The layers this dataset does not measure, said in words (a disabled button shows no tooltip on touch screens). */
  readonly layerOffNote = computed(() => {
    if (this.picture() || this.state.isPoints()) return null;
    const t = this.i18n.t();
    const off = (['h2o', 'co2', 'dust'] as Species[]).filter(s => !this.state.availableSpecies().includes(s));
    return off.length ? t.speciesOffNote.replace('{list}', off.map(s => t.speciesNames[s]).join(', ')) : null;
  });

  /** "Seasonal baseline · Ls 150–155° · average of 9 days of MAVEN/IUVS" (baseline on), else null. */
  readonly baselineLine = computed(() => {
    const b = this.state.baselineInfo();
    if (!b || !this.state.baselineOn()) return null;
    const t = this.i18n.t();
    return baselineLineText(t, b, sourceNames(t, this.data.meta()?.sources, this.state.species()));
  });

  readonly analysisHint = computed(() => {
    const t = this.i18n.t();
    if (this.state.shots()) return `${t.displayModeHints.shot} ${t.shots.about[this.state.shotKind()]}`;
    if (this.state.isImagery()) return this.picture()?.noBaseline ?? t.baselineUnavailable;
    return this.state.baselineOn() ? t.baselineHint : t.displayModeHints.day;
  });

  readonly layerHint = computed(() => {
    return this.picture()?.layer ?? this.speciesHint(this.state.species());
  });
}
