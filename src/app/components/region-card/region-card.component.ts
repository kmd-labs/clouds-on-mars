import { Component, computed, inject, signal } from '@angular/core';
import { LucideAngularModule, ChevronLeft, ChevronRight, CalendarSearch, Globe } from 'lucide-angular';
import { ButtonComponent, TooltipDirective } from '@kmd/design-system';
import { I18nService } from '../../core/i18n/i18n.service';
import { MarsStateService } from '../../core/services/mars-state.service';
import { REGIONS } from '../../core/constants/regions';

/** Floating card for a regional map view: what the area is known for, when to look, quick navigation. */
@Component({
  selector: 'app-region-card',
  standalone: true,
  imports: [LucideAngularModule, ButtonComponent, TooltipDirective],
  templateUrl: './region-card.component.html',
  styleUrl: './region-card.component.scss'
})
export class RegionCardComponent {
  readonly i18n = inject(I18nService);
  readonly state = inject(MarsStateService);
  readonly icons = { ChevronLeft, ChevronRight, CalendarSearch, Globe };

  readonly region = computed(() => REGIONS.find(r => r.id === this.state.view()) ?? null);
  /** Set after a season jump found no matching day in the current dataset. */
  readonly noSeason = signal(false);

  readonly lang = computed(() => (this.i18n.lang() === 'pl' ? 'pl' : 'en'));

  readonly coords = computed(() => {
    const r = this.region();
    if (!r) return '';
    const lat = `${Math.abs(r.lat).toFixed(1)}°${r.lat >= 0 ? 'N' : 'S'}`;
    const lon = `${(((r.lon % 360) + 360) % 360).toFixed(1)}°E`;
    return `${lat} · ${lon}`;
  });

  readonly seasons = computed(() => (this.region()?.bestLs ?? []).map(([a, b]) => `Ls ${a}–${b}°`).join(' · '));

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
