import { Component, DestroyRef, ElementRef, HostListener, afterNextRender, computed, effect, inject, untracked, viewChild } from '@angular/core';
import { LucideAngularModule, X } from 'lucide-angular';
import { ButtonComponent } from '@kmd/design-system';
import { I18nService } from '../../core/i18n/i18n.service';
import { MarsStateService } from '../../core/services/mars-state.service';
import { ReadoutService } from '../../core/services/readout.service';
import { CellValue, nearestPlace } from '../../core/utils/readout';
import { layerSources } from '../../core/utils/layer-text';

interface Card {
  badge: string;
  kind: 'measured' | 'estimated' | 'none' | 'other';
  value: string;
  lines: string[];
}

/** Wolff et al. 2019: about 0.03 in optical depth, not counting particle size effects. */
const MARCI_TYPICAL_ERROR = 0.03;

interface Meaning {
  value: string;
  text: string[];
  digits: number;
  /** An index of ours: it has no uncertainty, and its line says so. */
  unitless: boolean;
}

/** The pin on a tapped place and the small card with its value. */
@Component({
  selector: 'app-readout-card',
  standalone: true,
  imports: [LucideAngularModule, ButtonComponent],
  templateUrl: './readout-card.component.html',
  styleUrl: './readout-card.component.scss'
})
export class ReadoutCardComponent {
  readonly i18n = inject(I18nService);
  readonly state = inject(MarsStateService);
  readonly readout = inject(ReadoutService);
  readonly closeIcon = X;

  private readonly pin = viewChild<ElementRef<HTMLElement>>('pin');
  private readonly card = viewChild<ElementRef<HTMLElement>>('card');
  private at: [number, number, boolean] | null = null;

  readonly place = computed(() => {
    const p = this.readout.point();
    if (!p) return null;
    const lon = ((p.lon % 360) + 360) % 360;
    const near = nearestPlace(p.lat, p.lon);
    return {
      coords: `${Math.abs(p.lat).toFixed(1)}° ${p.lat >= 0 ? 'N' : 'S'} · ${lon.toFixed(1)}° E`,
      near: `${this.i18n.t().readout.near}: ${near.name}, ${this.number(near.km, 0)} km`
    };
  });

  /** Dataset, source instruments and the date (with the time for a single shot) of what was tapped. */
  readonly origin = computed(() => {
    const t = this.i18n.t();
    const target = this.readout.target();
    if (!target) return null;
    const { meta, index } = target;
    const frame = meta.frames[index];
    const sources = layerSources(meta.sources, this.state.species()).map(id => t.panel.instruments[id] ?? id.toUpperCase()).join(' · ');
    let date = '';
    if (frame) {
      date = new Intl.DateTimeFormat(t.htmlLang, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(frame.date));
      if (target.timed) date += `, ${frame.date.slice(11, 16)} UTC`;
      if (target.wholeDay) date += ` (${t.readout.wholeDay})`;
    }
    return { dataset: t.datasetShort[meta.id] ?? meta.id, sources, date };
  });

  readonly content = computed<Card>(() => {
    const t = this.i18n.t().readout;
    const plain = (badge: string, kind: Card['kind'], lines: string[] = [], value = ''): Card => ({ badge, kind, value, lines });
    if (this.state.playing()) return plain('', 'other', [t.playing]);
    const v = this.readout.value();
    if (!v) return plain('', 'other', [t.loading]);
    switch (v.kind) {
      case 'error':
        return plain('', 'other', [t.error]);
      case 'picture':
        return plain(t.picture, 'other', [t.pictureNote]);
      case 'points':
        return plain(t.noData, 'none', [t.pointsNote]);
      case 'none':
        return plain(t.noData, 'none', [t.noDataNote]);
      case 'occurrence':
        return v.share === null
          ? plain(t.noData, 'none', [t.noDataNote])
          : plain(t.detected, 'estimated', [`${t.occurrence}. ${t.noUncertainty}`], `${this.number(v.share * 100, 0)}%`);
      default: {
        const m = this.meaning(v.value);
        // A relative index and the CO₂ index already say that no uncertainty is given
        const none = (line: string) => (m.unitless ? line : `${line} ${t.noUncertainty}`);
        if (v.kind === 'measured') {
          const u = this.uncertainty(v, m);
          return plain(t.measured, 'measured', [...m.text, ...u.lines], u.value);
        }
        if (v.kind === 'average') {
          const range = t.lsRange.replace('{from}', String(v.lsFrom)).replace('{to}', String(v.lsTo));
          return plain(t.average, 'measured', [...m.text, range, none(t.averageDays.replace('{days}', String(v.days)) + '.')], m.value);
        }
        const how =
          v.method === 'A' ? t.fromEarlier.replace('{days}', String(v.age)) : v.method === 'C' ? t.interpolated : v.method === 'D' ? t.typical : t.modelled;
        return plain(t.estimated, 'estimated', [...m.text, none(how)], m.value);
      }
    }
  });

  /**
   * The value with its ±, written to the same decimal place (two figures of the ±, never finer than the stored value),
   * and one line saying where the ± comes from, or that there is none.
   */
  private uncertainty(v: Extract<CellValue, { kind: 'measured' }>, m: Meaning): { value: string; lines: string[] } {
    const t = this.i18n.t().readout;
    const top = v.atTop ? '≥ ' : '';
    const meta = this.readout.target()!.meta;
    let value = top + m.value;
    let note = m.unitless ? '' : t.noUncertainty;
    let error: number | null = null;
    if (typeof v.uncertainty === 'number') {
      error = v.uncertainty;
      const digits = Math.max(0, Math.min(m.digits, 1 - Math.floor(Math.log10(error))));
      value = `${top}${this.number(v.value, digits)} ± ${this.number(error, digits)}`;
      note = t.plusMinus;
    } else if (v.uncertainty === 'failed') {
      note = t.uncertaintyFailed;
    } else if (meta.encoding.kind === 'tau' && this.state.species() === 'h2o') {
      // MARCI publishes no error per pixel, only a typical one for its method (Wolff et al. 2019)
      error = MARCI_TYPICAL_ERROR;
      value = `${top}${this.number(v.value, 2)} ± ≈${this.number(error, 2)}`;
      note = t.typicalError;
    }
    if (error !== null && v.value < error) note += ` ${t.withinError}`;
    const lines = note ? [note] : [];
    if (v.atTop) lines.push(t.atTop);
    return { value, lines };
  }

  constructor() {
    const stop = this.readout.watch((x, y, visible) => {
      this.at = [x, y, visible];
      this.move();
    });
    inject(DestroyRef).onDestroy(stop);
    // The card changes size with its content, and appears after the pin was first placed
    effect(() => {
      this.content();
      this.card();
      if (!this.readout.point()) this.at = null;
      untracked(() => queueMicrotask(() => this.move()));
    });
    effect(() => {
      // The height chart and the landing page have no map to pin to
      if (this.state.view() === 'heights' || this.state.entry() !== null) untracked(() => this.readout.close());
    });
    afterNextRender(() => this.move());
  }

  @HostListener('document:keydown.escape')
  close(): void {
    this.readout.close();
  }

  /** The value in the layer's own unit, and what it means on the colour scale. */
  private meaning(value: number): Meaning {
    const t = this.i18n.t();
    const meta = this.readout.target()!.meta;
    const species = this.state.species();
    const e = meta.encoding;
    const kind = species === 'co2' ? 'co2' : species === 'dust' ? 'dust' : e.kind === 'tau' ? 'tau' : e.kind === 'tau-ir' ? 'tauIr' : 'index';
    const max = species === 'dust' ? e.dustDisplayMax! : species === 'co2' ? e.co2DisplayMax! : kind === 'index' ? this.state.indexMax() : e.displayMax;
    const v = t.panel.variables;
    const own = species === 'co2' ? undefined : t.panel.layerText[meta.id]?.[species];
    const name = own?.name ?? (kind === 'co2' ? v.co2 : kind === 'dust' ? v.dust : kind === 'tau' ? v.h2o.tau : kind === 'tauIr' ? v.h2o.tauIr : v.h2o.index);
    const x = value / max;
    const l = t.readout.levels;
    const level = x < 0.1 ? l.veryLow : x < 0.35 ? l.low : x < 0.65 ? l.moderate : x < 1 ? l.high : l.top;
    const digits = max < 0.1 ? 4 : max < 0.5 && kind !== 'index' ? 3 : 2;
    const scale = this.number(max, max < 0.1 ? 3 : max < 1 ? 2 : 0);
    const text = [name, t.readout.onScale.replace('{level}', level).replace('{max}', scale)];
    if (kind === 'index') text.push(t.readout.relative);
    if (kind === 'co2') text.push(t.readout.co2);
    return { value: this.number(value, digits), text, digits, unitless: kind === 'index' || kind === 'co2' };
  }

  private number(v: number, digits: number): string {
    return new Intl.NumberFormat(this.i18n.t().htmlLang, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v);
  }

  /** Put the pin on the place and the card beside it, clear of the header, the dock and the screen's edges. */
  private move(): void {
    const pin = this.pin()?.nativeElement;
    const card = this.card()?.nativeElement;
    if (!pin || !card) return;
    const [x, y, visible] = this.at ?? [0, 0, false];
    pin.style.visibility = card.style.visibility = visible ? 'visible' : 'hidden';
    pin.style.transform = `translate(${x}px, ${y}px)`;
    const w = card.offsetWidth;
    const h = card.offsetHeight;
    const dock = parseFloat(document.documentElement.style.getPropertyValue('--dock-inset')) || 0;
    const top = 72;
    const bottom = innerHeight - dock - 8;
    const gap = 16;
    let left = x + gap;
    let at = y - 28;
    if (left + w > innerWidth - 8) left = x - gap - w;
    if (left < 8) {
      // Narrow screens: below or above the pin, never over it; over the dock where the room above it is too small
      left = Math.max(8, Math.min(innerWidth - w - 8, x - w / 2));
      if (y + gap + h <= bottom) at = y + gap;
      else if (y - gap - h >= top) at = y - gap - h;
      else at = y + gap + h <= innerHeight - 8 ? y + gap : Math.max(8, y - gap - h);
    } else {
      at = Math.max(top, Math.min(bottom - h, at));
    }
    card.style.transform = `translate(${Math.round(left)}px, ${Math.round(at)}px)`;
  }
}
