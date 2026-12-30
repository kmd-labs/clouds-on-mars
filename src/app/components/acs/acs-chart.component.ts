import { Component, DestroyRef, ElementRef, computed, inject, input, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { AcsProfile } from '../../core/models/profiles.model';

/** Plot margins (px): the altitude labels left, the extinction labels below. */
const M = { l: 38, r: 9, t: 8, b: 28 };

let nextId = 0;

/**
 * One profile: altitude (km above the surface) upwards, total aerosol extinction at 3.2 um across, with the
 * source's uncertainties; levels where the source detected water ice stand out, and the highest one is marked.
 * Values are drawn as they are (negative ones are noise around zero). Data and chart: CC BY-SA 4.0.
 */
@Component({
  selector: 'app-acs-chart',
  standalone: true,
  template: `
    @let t = i18n.t().acs;
    @let g = plot();
    <div class="box">
      @if (g) {
        <svg [attr.width]="g.w" [attr.height]="g.h" role="img" [attr.aria-label]="g.summary">
          <defs>
            <clipPath [attr.id]="clip"><rect [attr.x]="g.x0" [attr.y]="g.y0 - 4" [attr.width]="g.x1 - g.x0" [attr.height]="g.y1 - g.y0 + 4" /></clipPath>
          </defs>
          @for (k of g.yTicks; track k.v) {
            <line class="grid" [attr.x1]="g.x0" [attr.x2]="g.x1" [attr.y1]="k.at" [attr.y2]="k.at" />
            <text class="num" [attr.x]="g.x0 - 4" [attr.y]="k.at + 3" text-anchor="end">{{ k.v }}</text>
          }
          @for (k of g.xTicks; track k.label) {
            <line [class]="k.label === '0' ? 'zero' : 'grid'" [attr.x1]="k.at" [attr.x2]="k.at" [attr.y1]="g.y0" [attr.y2]="g.y1" />
            <text class="num" [attr.x]="k.at" [attr.y]="g.y1 + 12" text-anchor="middle">{{ k.label }}</text>
          }
          <path class="axis" [attr.d]="'M' + g.x0 + ' ' + g.y0 + 'V' + g.y1 + 'H' + g.x1" />
          <g [attr.clip-path]="'url(#' + clip + ')'">
            <path class="line" [attr.d]="g.line" />
            @for (q of g.points; track $index) {
              <g [class.ice]="q.ice">
                <path class="err" [attr.d]="q.bar" />
                <circle [attr.cx]="q.x" [attr.cy]="q.y" [attr.r]="q.ice ? 2.8 : 1.6"><title>{{ q.title }}</title></circle>
              </g>
            }
          </g>
          @if (g.top; as top) {
            <line class="top" [attr.x1]="g.x0" [attr.x2]="g.x1" [attr.y1]="top.at" [attr.y2]="top.at" />
            <text class="top-label" [attr.x]="g.x1" [attr.y]="top.at - 3" text-anchor="end">{{ top.label }}</text>
          }
          <text class="title" [attr.transform]="'translate(9 ' + (g.y0 + g.y1) / 2 + ') rotate(-90)'" text-anchor="middle">{{ g.short ? t.axisAltitudeShort : t.axisAltitude }}</text>
          <text class="title" [attr.x]="(g.x0 + g.x1) / 2" [attr.y]="g.h - 3" text-anchor="middle">{{ t.axisExtinction }}</text>
        </svg>
      }
    </div>
    <p class="key"><span class="key__ice"></span>{{ t.keyIce }}<span class="key__no"></span>{{ t.keyNoIce }}<span class="key__bar"></span>{{ t.keyError }}</p>
  `,
  styleUrl: './acs-chart.component.scss'
})
export class AcsChartComponent {
  readonly i18n = inject(I18nService);
  readonly profile = input.required<AcsProfile>();
  /** Top of the altitude scale (km), the same for every profile. */
  readonly ceiling = input.required<number>();

  readonly clip = `acs-clip-${nextId++}`;
  private readonly size = signal({ w: 0, h: 0 });

  constructor() {
    const host = inject(ElementRef<HTMLElement>).nativeElement as HTMLElement;
    const ro = new ResizeObserver(([e]) => this.size.set({ w: Math.floor(e.contentRect.width), h: Math.floor(e.contentRect.height) }));
    // The box is in the template from the start; it is there once the view is
    queueMicrotask(() => {
      const box = host.querySelector('.box');
      if (box) ro.observe(box);
    });
    inject(DestroyRef).onDestroy(() => ro.disconnect());
  }

  readonly plot = computed(() => {
    const { w, h } = this.size();
    if (w < 80 || h < 60) return null;
    const p = this.profile();
    const t = this.i18n.t().acs;
    const x0 = M.l;
    const x1 = w - M.r;
    const y0 = M.t;
    const y1 = h - M.b;

    const rows = p.alt
      .map((alt, i) => ({ alt, v: p.kext32[i], e: p.kext32Err[i] ?? 0, r: p.reff[i], re: p.reffErr[i] }))
      .filter((r): r is typeof r & { v: number } => r.v !== null)
      .sort((a, b) => a.alt - b.alt);
    const max = Math.max(...rows.map(r => r.v + r.e), 0.001);
    // Room left of zero for the noise, but not for a huge error bar
    const low = Math.max(Math.min(...rows.map(r => r.v - r.e), 0), -0.2 * max);
    const step = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1].find(s => (max - low) / s <= (x1 - x0 > 200 ? 5 : 4)) ?? 0.2;
    const lo = low < 0 ? low * 1.05 : -0.02 * max;
    const hi = max * 1.04;
    const x = (v: number) => +(x0 + ((v - lo) / (hi - lo)) * (x1 - x0)).toFixed(1);
    const y = (km: number) => +(y1 - (km / this.ceiling()) * (y1 - y0)).toFixed(1);

    const decimals = step < 0.01 ? 3 : 2;
    const xTicks: { at: number; label: string }[] = [];
    for (let k = Math.ceil(lo / step); k * step <= hi; k++) xTicks.push({ at: x(k * step), label: k === 0 ? '0' : (k * step).toFixed(decimals) });
    const yTicks = Array.from({ length: this.ceiling() / 10 + 1 }, (_, i) => ({ v: i * 10, at: y(i * 10) }));

    const points = rows.map(r => ({
      x: x(r.v),
      y: y(r.alt),
      ice: r.r !== null,
      bar: `M${x(r.v - r.e)} ${y(r.alt)}H${x(r.v + r.e)}M${x(r.v - r.e)} ${y(r.alt) - 2}v4M${x(r.v + r.e)} ${y(r.alt) - 2}v4`,
      title: `${r.alt} km · ${r.v} ± ${r.e} km⁻¹` + (r.r !== null ? ` · ${t.radius} ${r.r}${r.re !== null ? ' ± ' + r.re : ''} µm` : '')
    }));

    const top = p.iceTop === null ? null : { at: y(p.iceTop), label: t.iceTop.replace('{km}', String(p.iceTop)) };
    const summary = t.chartSummary
      .replace('{n}', String(rows.length))
      .replace('{from}', String(rows[0]?.alt))
      .replace('{to}', String(rows[rows.length - 1]?.alt))
      .replace('{top}', String(p.iceTop ?? '–'));
    // A very low window: the axis title has to be shorter than the axis
    const short = h < 135;
    return { w, h, short, x0, x1, y0, y1, xTicks, yTicks, points, top, summary, line: points.map((q, i) => `${i ? 'L' : 'M'}${q.x} ${q.y}`).join('') };
  });
}
