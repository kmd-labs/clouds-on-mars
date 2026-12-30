import { Component, computed, inject, input } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { RoverWeather } from '../../core/models/clouds.model';

/** Older than this many days, the card also says how old the measurement is. */
const OLD_DAYS = 2;

/** The latest sol of a rover's weather station, with the day it was measured in plain view. */
@Component({
  selector: 'app-rover-weather',
  standalone: true,
  template: `
    @let t = i18n.t().weather;
    <section class="rw" [attr.aria-label]="t.title">
      <h3>{{ t.title }}</h3>
      <p class="rw__when">
        {{ when() }}
        @if (age(); as a) {
          <b>{{ a }}</b>
        }
      </p>
      <dl>
        @for (row of rows(); track row.label) {
          <dt>{{ row.label }}</dt>
          <dd>{{ row.value }}</dd>
        }
      </dl>
      <p class="rw__credit">{{ t.credit }}</p>
    </section>
  `,
  styles: `
    h3 {
      margin: 0 0 2px;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: var(--hud-caps);
      text-transform: uppercase;
      color: var(--hud-ice);
    }

    p {
      margin: 0;
    }

    .rw__when {
      font-size: 12px;
      color: var(--color-text-main);

      b {
        margin-left: 4px;
        font-weight: 600;
        color: var(--hud-ice-dim);
      }
    }

    dl {
      display: grid;
      grid-template-columns: 1fr max-content;
      gap: 2px var(--s-3);
      margin: 4px 0;
      font-size: 12px;
    }

    dt {
      color: var(--color-text-dim);
    }

    dd {
      margin: 0;
      font-family: var(--font-family-mono);
      text-align: right;
    }

    .rw__credit {
      font-size: 11px;
      color: var(--color-text-dim);
    }
  `
})
export class RoverWeatherComponent {
  readonly weather = input.required<RoverWeather>();
  readonly i18n = inject(I18nService);

  readonly when = computed(() => {
    const w = this.weather();
    const t = this.i18n.t();
    const date = new Intl.DateTimeFormat(t.htmlLang, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(w.date));
    return `${date} · ${t.solShort} ${w.sol}`;
  });

  readonly age = computed(() => {
    const t = this.i18n.t();
    const days = Math.floor((Date.now() - Date.parse(this.weather().date)) / 86400000);
    if (days <= OLD_DAYS) return '';
    const forms = t.weather.daysAgo;
    const form = new Intl.PluralRules(t.htmlLang).select(days);
    return (form === 'one' ? forms.one : form === 'few' ? forms.few : forms.other).replace('{n}', String(days));
  });

  /** Only what was measured: a missing value has no row. */
  readonly rows = computed(() => {
    const w = this.weather();
    const t = this.i18n.t().weather;
    const num = (v: number) => new Intl.NumberFormat(this.i18n.t().htmlLang).format(v);
    const rows: { label: string; value: string }[] = [];
    if (w.minC !== null) rows.push({ label: t.min, value: `${num(w.minC)} °C` });
    if (w.maxC !== null) rows.push({ label: t.max, value: `${num(w.maxC)} °C` });
    if (w.pressurePa !== null) rows.push({ label: t.pressure, value: `${num(w.pressurePa)} Pa` });
    if (w.sunrise) rows.push({ label: t.sunrise, value: w.sunrise });
    if (w.sunset) rows.push({ label: t.sunset, value: w.sunset });
    return rows;
  });
}
