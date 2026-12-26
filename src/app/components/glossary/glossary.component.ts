import { Component, computed, inject } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { WIND_LAYER_READY } from '../../core/services/wind.service';
import { CitedComponent } from '../cited/cited.component';

/** The glossary popup: term and definition pairs, with the publication behind each claim. */
@Component({
  selector: 'app-glossary',
  standalone: true,
  imports: [CitedComponent],
  template: `
    <dl>
      @for (e of entries(); track e.term) {
        <dt>{{ e.term }}</dt>
        <dd><app-cited [text]="e.def" mode="author" /></dd>
      }
    </dl>
    <p><b>{{ i18n.t().shortcuts }}:</b> {{ i18n.t().shortcutsBody }}</p>
  `,
  styles: `
    :host { display: block; font-size: 13px; line-height: 1.5; }
    dl { margin: 0; }
    dt { margin-top: 10px; font-weight: 600; color: var(--color-text-main); }
    dt:first-child { margin-top: 0; }
    dd { margin: 2px 0 0; color: var(--color-text-desc); }
    p { margin: 14px 0 0; font-size: 12px; color: var(--color-text-dim); }
  `
})
export class GlossaryComponent {
  readonly i18n = inject(I18nService);
  readonly entries = computed(() => {
    const t = this.i18n.t();
    return WIND_LAYER_READY ? [...t.glossaryTerms, t.glossaryWind] : t.glossaryTerms;
  });
}
