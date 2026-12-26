import { Component, computed, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { LucideAngularModule, ChevronLeft, ChevronRight, CalendarSearch, Globe } from 'lucide-angular';
import { ButtonComponent, TooltipDirective } from '@kmd/design-system';
import { I18nService } from '../../core/i18n/i18n.service';
import { MarsStateService } from '../../core/services/mars-state.service';
import { REGIONS, regionName } from '../../core/constants/regions';
import { CitedComponent } from '../cited/cited.component';
import { CloudsDataService } from '../../core/services/clouds-data.service';

/** Floating card for a regional map view: what the area is known for, when to look, quick navigation. */
@Component({
  selector: 'app-region-card',
  standalone: true,
  imports: [DecimalPipe, LucideAngularModule, ButtonComponent, TooltipDirective, CitedComponent],
  templateUrl: './region-card.component.html',
  styleUrl: './region-card.component.scss'
})
export class RegionCardComponent {
  readonly i18n = inject(I18nService);
  readonly state = inject(MarsStateService);
  private readonly data = inject(CloudsDataService);
  readonly icons = { ChevronLeft, ChevronRight, CalendarSearch, Globe };

  readonly region = computed(() => REGIONS.find(r => r.id === this.state.view()) ?? null);
  /** Set after a season jump found no matching day in the current dataset. */
  readonly noSeason = signal(false);

  readonly lang = computed(() => (this.i18n.lang() === 'pl' ? 'pl' : 'en'));

  readonly name = computed(() => {
    const r = this.region();
    return r ? regionName(r, this.lang()) : '';
  });

  /** Selected dataset's name. */
  readonly datasetName = computed(() => {
    const id = this.state.datasetId();
    return id ? (this.i18n.t().datasetShort[id] ?? this.data.meta()?.title ?? id) : '';
  });

  /** Cells with an observation inside the region box on the shown day (raw plane, no gap filling). */
  readonly observed = computed(() => {
    const r = this.region();
    const c = r ? this.state.regionCoverage()[r.id] : null;
    if (!c || this.state.shownIndex() !== this.state.frameIndex()) return null;
    const t = this.i18n.t();
    const pct = c.total ? (c.observed / c.total) * 100 : 0;
    const fmt = new Intl.NumberFormat(t.htmlLang);
    return {
      none: c.observed === 0,
      pct: pct,
      text: t.regionCoverageValue.replace('{pct}', pct < 10 && c.observed > 0 ? pct.toFixed(1) : String(Math.round(pct))).replace('{n}', fmt.format(c.total))
    };
  });

  readonly coords = computed(() => {
    const r = this.region();
    if (!r) return '';
    const lat = `${Math.abs(r.lat).toFixed(1)}°${r.lat >= 0 ? 'N' : 'S'}`;
    const lon = `${(((r.lon % 360) + 360) % 360).toFixed(1)}°E`;
    return `${lat} · ${lon}`;
  });

  readonly seasons = computed(() => {
    // A window that runs over the new year is stored as [x, 360] + [0, y]: show it as one
    let ranges = this.region()?.bestLs ?? [];
    const [first, last] = [ranges[0], ranges[ranges.length - 1]];
    if (ranges.length > 1 && first[1] === 360 && last[0] === 0) ranges = [[first[0], last[1]], ...ranges.slice(1, -1)];
    return ranges.map(([a, b]) => `Ls ${a}–${b}°`).join(' · ');
  });

  /** Is the day on the timeline inside one of the region's best seasons? */
  readonly inSeason = computed(() => {
    const r = this.region();
    const ls = this.state.frame()?.ls;
    return !!r && ls !== undefined && r.bestLs.some(([a, b]) => ls >= a && ls <= b);
  });

  jump(): void {
    const r = this.region();
    if (r) this.noSeason.set(!this.state.jumpToSeason(r.bestLs));
  }

  go(delta: number): void {
    const i = REGIONS.findIndex(r => r.id === this.state.view());
    const next = REGIONS[(i + delta + REGIONS.length) % REGIONS.length];
    this.noSeason.set(false);
    this.state.view.set(next.id);
  }

  back(): void {
    this.noSeason.set(false);
    this.state.view.set('globe');
  }
}
