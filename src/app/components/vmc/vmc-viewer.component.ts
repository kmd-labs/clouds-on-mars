import { Component, computed, inject, input } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { VMC_DIR, VmcImage, VmcService } from '../../core/services/vmc.service';

/** The camera's own view at full size, shown in the popup. */
@Component({
  selector: 'app-vmc-viewer',
  standalone: true,
  template: `
    @let t = i18n.t();
    <figure>
      <img [src]="src()" [width]="image().view.width" [height]="image().view.height" [alt]="t.vmc.title + ', ' + when()" />
      <figcaption>
        <span>{{ when() }}</span>
        <span>{{ t.vmc.viewerNote }}</span>
        <span>{{ vmc.index()?.credit }} · {{ vmc.index()?.license }} · <a [href]="image().sourceUrl" target="_blank" rel="noopener">{{ t.vmc.source }}</a></span>
      </figcaption>
    </figure>
  `,
  styles: `
    figure { margin: 0; display: grid; gap: 8px; }
    img { display: block; width: 100%; height: auto; max-height: 62dvh; object-fit: contain; background: #000; border-radius: var(--hud-radius-sm); }
    figcaption { display: grid; gap: 2px; font-size: 12px; line-height: 1.45; color: var(--color-text-desc); }
    a { color: var(--color-link-color, #9cc4f2); }
  `
})
export class VmcViewerComponent {
  readonly i18n = inject(I18nService);
  readonly vmc = inject(VmcService);
  readonly image = input.required<VmcImage>();
  readonly src = computed(() => VMC_DIR + this.image().view.file);
  readonly when = computed(
    () => `${new Intl.DateTimeFormat(this.i18n.t().htmlLang, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' }).format(new Date(this.image().utc))} UTC`
  );
}
