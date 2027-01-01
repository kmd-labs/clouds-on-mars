import { Component, DestroyRef, computed, inject } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { LucideAngularModule, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Crosshair, ExternalLink, Maximize2 } from 'lucide-angular';
import { PopupService } from '@kmd/design-system';
import { ScreenService } from '../../core/services/screen.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { MarsStateService } from '../../core/services/mars-state.service';
import { SideWindowsService } from '../../core/services/side-windows.service';
import { VMC_DIR, VmcImage, VmcService, vmcDate } from '../../core/services/vmc.service';
import { InfoTipComponent } from '../info/info-tip.component';
import { FoldWindowComponent } from '../fold-window/fold-window.component';
import { VmcViewerComponent } from './vmc-viewer.component';

/**
 * The shown day's VMC photo beside the globe: the camera's own view, when it was taken and how far to trust its
 * place; or the way to a day that has one. On wide screens it is the "IMAGE" window, which can be folded away; on
 * phones a small strip that opens on demand.
 */
@Component({
  selector: 'app-vmc-card',
  standalone: true,
  imports: [NgTemplateOutlet, LucideAngularModule, InfoTipComponent, FoldWindowComponent],
  templateUrl: './vmc-card.component.html',
  styleUrl: './vmc-card.component.scss'
})
export class VmcCardComponent {
  readonly i18n = inject(I18nService);
  readonly state = inject(MarsStateService);
  readonly vmc = inject(VmcService);
  private readonly popup = inject(PopupService);

  readonly icons = { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Crosshair, ExternalLink, Maximize2 };

  readonly compact = inject(ScreenService).compactWindows;
  /** Phones: the details are folded away until asked for (one strip of the column at a time). */
  private readonly column = inject(SideWindowsService);
  readonly open = computed(() => this.column.expanded() === 'image');

  readonly image = this.vmc.current;
  readonly src = computed(() => {
    const i = this.image();
    return i ? VMC_DIR + i.view.file : '';
  });

  private day(iso: string, year = true): string {
    return new Intl.DateTimeFormat(this.i18n.t().htmlLang, { day: 'numeric', month: 'short', year: year ? 'numeric' : undefined, timeZone: 'UTC' }).format(new Date(iso));
  }

  /** The shown day, for the window's date line when there is no photo. */
  readonly shownDay = computed(() => {
    const date = this.vmc.date();
    return date ? this.day(date) : '';
  });

  readonly photoDay = computed(() => {
    const i = this.image();
    return i ? this.day(i.utc) : '';
  });

  /** The window's info tip: everything about how far to trust the photo on screen. */
  readonly about = computed(() => {
    const t = this.i18n.t().vmc;
    // With the photos as the dataset there is no cloud map or EXI image to set them against
    const own = this.vmc.isDataset();
    const photo = this.image() ? [own ? '' : this.exiLine(), this.accuracy(), this.wide() ? t.wide : '', own ? '' : t.light] : [];
    return [own ? t.aboutDataset : t.about, ...photo].filter(Boolean).join(' ');
  });

  time(image: VmcImage): string {
    return image.utc.slice(11, 16);
  }

  readonly when = computed(() => {
    const i = this.image();
    return i ? `${this.day(i.utc)}, ${this.time(i)} UTC` : '';
  });

  readonly exiLine = computed(() => {
    const min = this.image()?.nearestExiImage?.minutesFromVmc;
    if (min === undefined) return '';
    const t = this.i18n.t().vmc;
    const gap = Math.abs(min) < 90 ? `${Math.abs(min)} min` : `${Math.round(Math.abs(min) / 60)} h`;
    return (min < 0 ? t.exiEarlier : t.exiLater).replace('{t}', gap);
  });

  /** The check of this picture: surface markings, else (thin crescents) the edge, no finer than a camera pixel. */
  readonly accuracy = computed(() => {
    const r = this.image()?.registration;
    if (!r) return '';
    const km = r.residualKm !== null && r.patches >= 4 ? r.residualKm : Math.max(11, Math.abs(r.limbOffsetKm ?? 0));
    return this.i18n.t().vmc.accuracy.replace('{km}', String(km));
  });

  readonly wide = computed(() => (this.image()?.map.maxEmissionDeg ?? 0) > (this.vmc.index()?.projection.maxEmissionDeg ?? 90));

  readonly nearestLabel = computed(() => {
    const n = this.vmc.nearest();
    return n ? this.i18n.t().vmc.nearest.replace('{date}', this.day(n.utc, false)) : '';
  });

  /** For a dataset with no photo dates at all: what the photos cover. */
  readonly coverage = computed(() => {
    const all = this.vmc.index()?.images;
    if (!all?.length) return '';
    return this.i18n.t().vmc.outside.replace('{from}', this.day(vmcDate(all[0]))).replace('{to}', this.day(vmcDate(all[all.length - 1])));
  });

  readonly openLabel = computed(() => this.i18n.t().vmc.open.replace('{date}', this.day(this.vmc.showcaseDate)));

  pickLabel(image: VmcImage): string {
    return this.i18n.t().vmc.pick.replace('{time}', this.time(image));
  }

  toggle(): void {
    this.column.expanded.set(this.open() ? null : 'image');
  }

  constructor() {
    // Phones have no fold window: register here, so that leaving the screen also closes the strip
    inject(DestroyRef).onDestroy(() => {
      if (this.column.expanded() === 'image') this.column.expanded.set(null);
    });
  }

  turn(): void {
    const i = this.image();
    if (i) this.vmc.turn(i);
  }

  step(image: VmcImage | null): void {
    if (image) this.vmc.go(image);
  }

  enlarge(): void {
    const image = this.image();
    if (!image) return;
    this.popup.open({
      id: 'vmc',
      title: computed(() => this.i18n.t().vmc.title),
      component: VmcViewerComponent,
      componentInputs: { image },
      size: 'lg'
    });
  }
}
