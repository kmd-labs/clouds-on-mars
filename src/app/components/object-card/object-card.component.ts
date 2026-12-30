import { Component, computed, inject } from '@angular/core';
import { LucideAngularModule, X, Crosshair, ExternalLink, Camera } from 'lucide-angular';
import { ButtonComponent, TooltipDirective } from '@kmd/design-system';
import { I18nService } from '../../core/i18n/i18n.service';
import { MarsStateService } from '../../core/services/mars-state.service';
import { RoversService } from '../../core/services/rovers.service';
import { OBJECTS } from '../../core/constants/objects';
import { CitedComponent } from '../cited/cited.component';
import { RoverWeatherComponent } from './rover-weather.component';
import { LANDERS } from '../../core/constants/landers';
import { FLAGS, OBJECT_FLAGS } from '../../core/constants/flags';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';

/** Info card for the rover or lander clicked on the globe, with the rovers' latest raw images. */
@Component({
  selector: 'app-object-card',
  standalone: true,
  imports: [LucideAngularModule, ButtonComponent, TooltipDirective, CitedComponent, RoverWeatherComponent],
  templateUrl: './object-card.component.html',
  styleUrl: './object-card.component.scss'
})
export class ObjectCardComponent {
  readonly i18n = inject(I18nService);
  readonly state = inject(MarsStateService);
  private readonly roversSvc = inject(RoversService);
  readonly icons = { X, Crosshair, ExternalLink, Camera };

  readonly lang = computed(() => (this.i18n.lang() === 'pl' ? 'pl' : 'en'));
  private readonly sanitizer = inject(DomSanitizer);

  /** Country flags (our own static SVG strings, so trusting them is safe). */
  readonly flags = computed<{ svg: SafeHtml; name: string }[]>(() =>
    (OBJECT_FLAGS[this.state.selected() ?? ''] ?? []).map(code => ({
      svg: this.sanitizer.bypassSecurityTrustHtml(FLAGS[code].svg),
      name: FLAGS[code].name[this.lang()]
    }))
  );

  readonly item = computed(() => {
    const id = this.state.selected();
    const info = OBJECTS.find(o => o.id === id);
    if (!info) return null;
    const rover = this.roversSvc.rovers().find(r => r.id === id) ?? null;
    const lander = LANDERS.find(l => l.id === id) ?? null;
    const name = rover?.name ?? lander?.name ?? id!;
    const lat = rover?.lat ?? lander?.lat ?? 0;
    const lon = rover?.lon ?? lander?.lon ?? 0;
    return { info, rover, name, lat, lon };
  });

  readonly coords = computed(() => {
    const it = this.item();
    if (!it) return '';
    return `${Math.abs(it.lat).toFixed(2)}°${it.lat >= 0 ? 'N' : 'S'} · ${(((it.lon % 360) + 360) % 360).toFixed(2)}°E`;
  });

  date(iso: string, withYear = true): string {
    return new Intl.DateTimeFormat(this.i18n.t().htmlLang, {
      day: 'numeric',
      month: 'long',
      ...(withYear ? { year: 'numeric' } : {}),
      timeZone: 'UTC'
    }).format(new Date(iso));
  }

  /** Mission length in Earth years, for missions that ended. */
  years(from: string, to: string): string {
    const y = (Date.parse(to) - Date.parse(from)) / (365.25 * 86400000);
    return y < 1 ? `${Math.max(1, Math.round(y * 365))} ${this.i18n.t().objDays}` : `${y.toFixed(1)} ${this.i18n.t().objYears}`;
  }

  zoom(): void {
    const it = this.item();
    if (it) this.state.flyTo(it.lat, it.lon, it.rover ? 0.35 : 1.2);
  }

  close(): void {
    this.state.selected.set(null);
  }
}
