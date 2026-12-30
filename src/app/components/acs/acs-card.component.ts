import { Component, DestroyRef, computed, inject } from '@angular/core';
import { LucideAngularModule, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Crosshair, ExternalLink } from 'lucide-angular';
import { BreakpointService } from '@kmd/design-system';
import { I18nService } from '../../core/i18n/i18n.service';
import { AcsProfile } from '../../core/models/profiles.model';
import { AcsService, acsDate } from '../../core/services/acs.service';
import { MarsStateService } from '../../core/services/mars-state.service';
import { SideWindowsService } from '../../core/services/side-windows.service';
import { localTime, place } from '../../core/utils/profile-text';
import { FoldWindowComponent } from '../fold-window/fold-window.component';
import { InfoTipComponent } from '../info/info-tip.component';
import { AcsChartComponent } from './acs-chart.component';

/**
 * The shown day's ACS profile beside the globe: where and when it was measured and the chart; or the way to a day
 * that has one. On wide screens it is the "PROFILE" window, which can be folded away; on phones a small strip.
 */
@Component({
  selector: 'app-acs-card',
  standalone: true,
  imports: [LucideAngularModule, InfoTipComponent, FoldWindowComponent, AcsChartComponent],
  templateUrl: './acs-card.component.html',
  // The first is the window style of the IMAGE window
  styleUrls: ['../vmc/vmc-card.component.scss', './acs-card.component.scss']
})
export class AcsCardComponent {
  readonly i18n = inject(I18nService);
  readonly state = inject(MarsStateService);
  readonly acs = inject(AcsService);
  readonly bp = inject(BreakpointService);
  private readonly column = inject(SideWindowsService);

  readonly icons = { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Crosshair, ExternalLink };
  readonly compact = computed(() => this.bp.mobile() || this.bp.mobileLandscape());
  readonly open = computed(() => this.column.expanded() === 'profile');
  readonly profile = this.acs.current;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      if (this.column.expanded() === 'profile') this.column.expanded.set(null);
    });
  }

  private day(iso: string, year = true): string {
    return new Intl.DateTimeFormat(this.i18n.t().htmlLang, { day: 'numeric', month: 'short', year: year ? 'numeric' : undefined, timeZone: 'UTC' }).format(new Date(iso));
  }

  /** "24 Nov 2025 · 02:09 UTC", or the shown day when it has no profile. */
  readonly when = computed(() => {
    const p = this.profile();
    if (p) return `${this.day(p.utc)} · ${p.utc.slice(11, 16)} UTC`;
    const date = this.acs.date();
    return date ? this.day(date) : '';
  });

  /** "05:43 local · morning terminator" */
  readonly local = computed(() => {
    const p = this.profile();
    if (!p) return '';
    const t = this.i18n.t().acs;
    return `${t.local.replace('{time}', localTime(p.lt))} · ${t.terminator[p.terminator]}`;
  });

  readonly where = computed(() => {
    const p = this.profile();
    return p ? place(p.lat, p.lon) : '';
  });

  readonly nearestLabel = computed(() => {
    const n = this.acs.nearest();
    return n ? this.i18n.t().acs.nearest.replace('{date}', this.day(n.utc, false)) : '';
  });

  /** For a dataset with no profile days at all: what the profiles cover. */
  readonly coverage = computed(() => {
    const all = this.acs.index()?.profiles;
    if (!all?.length) return '';
    return this.i18n.t().acs.outside.replace('{from}', this.day(acsDate(all[0]))).replace('{to}', this.day(acsDate(all[all.length - 1])));
  });

  time(p: AcsProfile): string {
    return p.utc.slice(11, 16);
  }

  toggle(): void {
    this.column.expanded.set(this.open() ? null : 'profile');
  }

  turn(): void {
    const p = this.profile();
    if (p) this.acs.turn(p);
  }

  step(profile: AcsProfile | null): void {
    if (profile) this.acs.go(profile);
  }
}
