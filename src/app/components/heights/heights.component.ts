import { AfterViewInit, Component, ElementRef, OnDestroy, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { LucideAngularModule, Info } from 'lucide-angular';
import { ButtonComponent, BreakpointService, SwitcherComponent, SwitcherOption, ThemeService, TooltipDirective } from '@kmd/design-system';
import { I18nService } from '../../core/i18n/i18n.service';
import { displayFont } from '../../core/utils/fonts';
import { HEIGHTS_DATASETS, MarsStateService } from '../../core/services/mars-state.service';
import { CitedComponent } from '../cited/cited.component';
import { McsProfilesService, ProfileSection, decodeError, decodeLog } from '../../core/services/mcs-profiles.service';

type Qty = 'ice' | 'dust' | 'temp';
type Rgb = [number, number, number];

/** Opacity per km shown on a log scale from 1e-5 to 1e-2 (ice and dust share it); temperature is linear. */
const LOG_LO = -5;
const LOG_HI = -2; // real MCS day-side bins: median ~1e-4, 90th pct ~2e-3, 99th ~5e-3 /km
const T_LO = 100;
const T_HI = 220;
const MAX_KM = 90;
const OLYMPUS_KM = 22;
/** Earth reference heights above sea level (km); ranges from the standard cloud-height classes. */
const EARTH_BARS = [
  { id: 'cumulus', from: 0, to: 2 },
  { id: 'cirrus', from: 5, to: 13 },
  { id: 'noctilucent', from: 83, to: 83 }
] as const;
const EVEREST_KM = 8.8;

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const css = (c: Rgb, a = 1) => `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`;

/** Viridis (polynomial fit by Matt Zucker, CC0): the same scale the globe offers. */
function viridis(t: number): Rgb {
  t = Math.max(0, Math.min(1, t));
  const c = [
    [0.2777273272234177, 0.005407344544966578, 0.3340998053353061],
    [0.1050930431085774, 1.404613529898575, 1.384590162594685],
    [-0.3308618287255563, 0.214847559468213, 0.09509516302823659],
    [-4.634230498983486, -5.799100973351585, -19.33244095627987],
    [6.228269936347081, 14.17993336680509, 56.69055260068105],
    [4.776384997670288, -13.74514537774601, -65.35303263337234],
    [-5.435455855934631, 4.645852612178535, 26.3124352495832]
  ];
  return [0, 1, 2].map(k => c[0][k] + t * (c[1][k] + t * (c[2][k] + t * (c[3][k] + t * (c[4][k] + t * (c[5][k] + t * c[6][k])))))) as Rgb;
}

/** Colour of a 0..1 value. Light: pale -> deep (as the globe's ice/dust ramps); dark: deep -> pale, so high values glow. */
function ramp(qty: Qty, x: number, dark: boolean): Rgb {
  x = Math.max(0, Math.min(1, x));
  if (qty === 'temp') return viridis(x);
  if (qty === 'ice') return dark ? mix([0.12, 0.2, 0.42], [0.9, 0.97, 1], x ** 0.85) : mix([0.88, 0.94, 1], [0.08, 0.22, 0.6], x ** 0.85);
  return dark ? mix([0.32, 0.16, 0.07], [1, 0.86, 0.62], x) : mix([0.98, 0.86, 0.66], [0.5, 0.22, 0.08], x);
}

@Component({
  selector: 'app-heights',
  standalone: true,
  imports: [LucideAngularModule, ButtonComponent, SwitcherComponent, TooltipDirective, CitedComponent],
  templateUrl: './heights.component.html',
  styleUrl: './heights.component.scss'
})
export class HeightsComponent implements AfterViewInit, OnDestroy {
  readonly i18n = inject(I18nService);
  readonly state = inject(MarsStateService);
  readonly profiles = inject(McsProfilesService);
  readonly bp = inject(BreakpointService);
  private readonly theme = inject(ThemeService);
  readonly infoIcon = Info;

  private readonly canvasRef = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly barRef = viewChild.required<ElementRef<HTMLElement>>('bar');
  private readonly footRef = viewChild.required<ElementRef<HTMLElement>>('foot');

  readonly qty = signal<Qty>('ice');
  /** 0 = day side, 1 = night side. */
  readonly time = signal<0 | 1>(0);
  readonly aboutOpen = signal(false);
  readonly hover = signal<{ x: number; y: number; lines: { k: string; v: string }[]; notes: string[]; title: string } | null>(null);

  readonly dayIdx = computed(() => this.profiles.dayIndex(this.state.frame()?.date));
  readonly dayInfo = computed(() => this.profiles.index()?.days[this.dayIdx()] ?? null);
  readonly section = computed<ProfileSection | null>(() => (this.profiles.status() === 'ready' ? this.profiles.section(this.dayIdx(), this.time()) : null));
  readonly empty = computed(() => this.profiles.status() === 'ready' && this.dayIdx() < 0);

  readonly qtyOptions = computed<SwitcherOption<Qty>[]>(() => {
    const h = this.i18n.t().heights;
    return [
      { value: 'ice', label: h.ice },
      { value: 'dust', label: h.dust },
      { value: 'temp', label: h.temp }
    ];
  });
  readonly timeOptions = computed<SwitcherOption<string>[]>(() => {
    const h = this.i18n.t().heights;
    return [
      { value: '0', label: h.day, tooltip: h.dayHint },
      { value: '1', label: h.night, tooltip: h.nightHint }
    ];
  });

  readonly legendTitle = computed(() => {
    const h = this.i18n.t().heights;
    return this.qty() === 'ice' ? h.simpleIce : this.qty() === 'dust' ? h.simpleDust : h.simpleTemp;
  });
  /** The exact quantity behind the plain-language legend, as a small footnote. */
  readonly legendTech = computed(() => {
    const h = this.i18n.t().heights;
    return this.qty() === 'ice' ? h.legendIce : this.qty() === 'dust' ? h.legendDust : '';
  });
  readonly gradient = computed(() => {
    const dark = this.theme.isDark();
    const q = this.qty();
    const stops = Array.from({ length: 13 }, (_, i) => `${css(ramp(q, i / 12, dark))} ${(i / 12) * 100}%`);
    return `linear-gradient(90deg, ${stops.join(',')})`;
  });
  readonly ticks = computed(() => {
    const h = this.i18n.t().heights;
    // Temperature in °C (the data are in K); ice and dust as words at the low / middle / high end of the scale
    if (this.qty() === 'temp') return [-170, -130, -90, -55].map(c => ({ pos: Math.min(100, ((c + 273.15 - T_LO) / (T_HI - T_LO)) * 100), text: `${c}°` }));
    const words = this.qty() === 'ice' ? h.iceLevels : h.dustLevels;
    return [-4, -3, -2].map((e, i) => ({ pos: ((e - LOG_LO) / (LOG_HI - LOG_LO)) * 100, text: words[i] }));
  });
  readonly sourceLine = computed(() => {
    const d = this.dayInfo();
    if (!d) return '';
    const t = this.i18n.t();
    const date = new Intl.DateTimeFormat(t.htmlLang, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(d.date + 'T00:00:00Z'));
    const n = new Intl.NumberFormat(t.htmlLang).format(d.n[0] + d.n[1]);
    return t.heights.source.replace('{n}', n).replace('{date}', date);
  });
  readonly note = computed(() => this.state.heightsNote());

  private ro?: ResizeObserver;
  private raf = 0;
  private cell: { lat: number; alt: number } | null = null;
  private tipAt = { x: 0, y: 0 };
  /** Crossfade between days: the chart as it looked, fading out over the new one. */
  private readonly previous = document.createElement('canvas');
  private drawn: ProfileSection | null = null;
  private fadeFrom = 0;
  private fadeMs = 0;
  private layout = { left: 0, top: 0, right: 0, bottom: 0, rulerX: 0, rulerW: 0, w: 0, h: 0 };
  private stars: { x: number; y: number; r: number; a: number }[] = [];

  constructor() {
    void this.profiles.load();
    effect(() => {
      // Everything the chart depends on: a redraw is scheduled (never a signal write from here)
      this.i18n.t();
      this.theme.isDark();
      this.qty();
      this.time();
      this.section();
      this.empty();
      this.state.stageInsetBottom();
      this.aboutOpen();
      this.bp.mobile();
      this.profiles.status();
      this.schedule();
    });
    // An open readout gets its ± when the file arrives, and new figures when the day or the quantity changes
    effect(() => {
      this.profiles.errorsLoaded();
      this.i18n.t();
      this.section();
      this.qty();
      untracked(() => this.showTip());
    });
  }

  ngAfterViewInit(): void {
    this.ro = new ResizeObserver(() => this.schedule());
    this.ro.observe(this.canvasRef().nativeElement);
    this.ro.observe(this.barRef().nativeElement);
    this.ro.observe(this.footRef().nativeElement);
    this.schedule();
  }

  ngOnDestroy(): void {
    this.ro?.disconnect();
    cancelAnimationFrame(this.raf);
    this.state.heightsNote.set(false);
  }

  setQty(v: Qty | undefined): void {
    if (v) this.qty.set(v);
  }
  setTime(v: string | undefined): void {
    if (v !== undefined) this.time.set(v === '1' ? 1 : 0);
  }

  /** Empty state: jump to the first day with profiles (switching to the MCS dataset when needed). */
  async jump(): Promise<void> {
    const first = this.profiles.index()?.days[0]?.date;
    if (!first) return;
    const id = this.state.datasetId();
    if (!id || !(HEIGHTS_DATASETS as readonly string[]).includes(id)) await this.state.selectDataset('mcs-2025', first);
    for (let i = 0; i < this.state.frameCount(); i++) {
      if (this.profiles.dayIndex(this.state.dateAt(i)) >= 0) {
        this.state.setFrame(i);
        break;
      }
    }
  }

  private schedule(): void {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.draw();
    });
  }

  // ---------------------------------------------------------------- pointer

  onPointer(e: PointerEvent): void {
    const canvas = this.canvasRef().nativeElement;
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    const L = this.layout;
    const sec = this.section();
    const idx = this.profiles.index();
    if (!sec || !idx || x < L.left || x > L.right || y < L.top || y > L.bottom) {
      if (e.pointerType !== 'touch' || e.type === 'pointerdown') this.clearHover();
      return;
    }
    const { lat, alt } = idx.bins;
    const li = Math.min(lat.n - 1, Math.floor(((x - L.left) / (L.right - L.left)) * lat.n));
    const ai = Math.min(alt.n - 1, Math.floor(((L.bottom - y) / (L.bottom - L.top)) * alt.n));
    this.cell = { lat: li, alt: ai };
    this.tipAt = { x: e.clientX, y: e.clientY };
    this.showTip();
    this.schedule();
  }

  /** The box on the bin under the pointer: each value with its ±, or the words that none is given. */
  private showTip(): void {
    const sec = this.section();
    const idx = this.profiles.index();
    if (!this.cell || !sec || !idx) return;
    const { lat, alt } = idx.bins;
    const { lat: li, alt: ai } = this.cell;
    const t = this.i18n.t();
    const h = t.heights;
    const c = li * alt.n + ai;
    const lo = lat.from + li * lat.step;
    const fmtLat = (v: number) => `${Math.abs(v)}°${v < 0 ? h.south : v > 0 ? h.north : ''}`;
    const latText = `${fmtLat(lo)} … ${fmtLat(lo + lat.step)}`;
    const altText = `${ai * alt.step}–${(ai + 1) * alt.step}`;
    const q = this.qty();
    const errors = this.profiles.errors(this.dayIdx(), this.time());
    const error = errors ? decodeError(errors[q][c]) : null;
    const lines: { k: string; v: string }[] = [];
    let within = false;
    let shown = false;
    const nf = new Intl.NumberFormat(t.htmlLang, { maximumFractionDigits: 0 });
    if (q === 'temp') {
      const tq = sec.temp[c];
      // Whole degrees, as the value is stored: a smaller error is said as "under 1"
      const pm = error === null ? '' : ` ± ${error < 1 ? '<' : ''}${nf.format(Math.max(1, error))}`;
      shown = !!tq && error !== null;
      lines.push({ k: h.temp, v: tq ? `${nf.format(tq + 59 - 273.15)}${pm} °C (${nf.format(tq + 59)} K)` : h.noData });
    } else {
      const v = decodeLog((q === 'ice' ? sec.ice : sec.dust)[c]);
      const words = q === 'ice' ? h.iceLevels : h.dustLevels;
      // Level word (nearest of traces / thin / thick on the log scale) plus the value as a plain decimal
      const word = (x: number) => words[Math.max(0, Math.min(2, Math.round(Math.log10(x) + 4)))]; // 1e-4 / 1e-3 / 1e-2
      const plain = (x: number, digits?: number) =>
        new Intl.NumberFormat(t.htmlLang, digits === undefined ? { maximumSignificantDigits: 2, maximumFractionDigits: 8 } : { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(x);
      // Both to the same decimal place: two figures of the ±
      const digits = error === null ? undefined : Math.min(8, Math.max(0, 1 - Math.floor(Math.log10(error))));
      const below = v !== null && (v === 0 || v < 1e-5 * 1.0001);
      let text = h.noData;
      if (below) text = h.belowDetection;
      else if (v !== null) {
        text = `${word(v)} · ${plain(v, digits)}${error === null ? '' : `\u00a0±\u00a0${plain(error, digits)}`}\u00a0/km`;
        shown = error !== null;
        within = error !== null && v < error;
      }
      lines.push({ k: q === 'ice' ? h.ice : h.dust, v: text });
    }
    const m = sec.margin[c];
    if (m) lines.push({ k: h.marginRow, v: `${m - 41 > 0 ? '+' : m - 41 < 0 ? '−' : ''}${Math.abs(m - 41)}\u00a0°C` });
    const n = errors ? errors[`${q}N`][c] : null;
    if (n) lines.push({ k: h.averagedRow, v: String(n) + (n >= 255 ? '+' : '') });
    else lines.push({ k: h.profilesRow, v: String(sec.count[li]) + (sec.count[li] >= 255 ? '+' : '') });
    const notes: string[] = [];
    if (shown) notes.push(h.plusMinus);
    if (within) notes.push(h.withinError);
    if (m) notes.push(h.marginNoError);
    this.hover.set({ ...this.tipAt, title: h.latHeight.replace('{lat}', latText).replace('{alt}', altText), lines, notes });
  }

  clearHover(): void {
    if (!this.cell && !this.hover()) return;
    this.cell = null;
    this.hover.set(null);
    this.schedule();
  }

  // ---------------------------------------------------------------- drawing

  private draw(): void {
    const canvas = this.canvasRef().nativeElement;
    const dpr = window.devicePixelRatio || 1;
    const W = canvas.clientWidth;
    const H = canvas.clientHeight;
    if (!W || !H) return;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      this.stars = [];
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const now = performance.now();
    if (this.section() !== this.drawn) {
      if (this.drawn && canvas.width) {
        this.previous.width = canvas.width;
        this.previous.height = canvas.height;
        this.previous.getContext('2d')?.drawImage(canvas, 0, 0);
        this.fadeFrom = now;
        const reduced = !this.state.animation() || matchMedia('(prefers-reduced-motion: reduce)').matches;
        this.fadeMs = reduced ? 120 : this.state.playing() ? 600 / this.state.speed() : 350;
      }
      this.drawn = this.section();
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const t = this.i18n.t();
    const h = t.heights;
    const dark = this.theme.isDark();
    const font = this.theme.getFontFamily();
    const mobile = W <= 640;
    const fs = 11;
    // Numbers on the scales: the mono face
    const mono = getComputedStyle(document.documentElement).getPropertyValue('--font-family-mono').trim() || font;
    const edge = this.theme.getTokenColor('line-strong', 'rgba(170,208,255,0.34)');
    const text = this.theme.getTokenColor('text-main', '#1e293b');
    const dim = this.theme.getTokenColor('text-dim', '#64748b');
    const line = this.theme.getTokenColor('line', 'rgba(0,0,0,0.12)');
    const accent = this.theme.getTokenColor('accent', '#D37400');

    // Background of the stage (the globe is hidden): the globe's own colour, plus the dark-mode starfield
    ctx.fillStyle = this.theme.getTokenColor('globe-bg', dark ? '#050b18' : '#f5f7fb');
    ctx.fillRect(0, 0, W, H);
    if (dark) this.drawStars(ctx, W, H);

    // Plot rectangle: below the control bar, above the footer text and the dock
    const bar = this.barRef().nativeElement.getBoundingClientRect();
    const foot = this.footRef().nativeElement.getBoundingClientRect();
    // Earth ruler: as wide as its longest label needs. On phones a label of several words takes a line per word.
    const comma = (v: number) => String(v).replace('.', t.htmlLang === 'pl' ? ',' : '.');
    const lines = (name: string, value: string) => (mobile ? name.split(' ') : [`${name} ${value}`]);
    const earth = [
      ...EARTH_BARS.map(b => ({ km: (b.from + b.to) / 2, dy: 0, text: lines(h[b.id], b.from === b.to ? comma(b.from) : `${comma(b.from)}–${b.to}`) })),
      { km: EVEREST_KM, dy: 4, text: lines(h.everest, comma(EVEREST_KM)) }
    ];
    ctx.font = `${fs}px ${font}`;
    // Labels start right of the Everest peak marker, so they never run over it
    const labelX = mobile ? 29 : 37;
    const rulerW = labelX + Math.ceil(Math.max(...earth.flatMap(e => e.text.map(s => ctx.measureText(s).width))));
    const edgeGap = mobile ? 8 : 16;
    const gap = mobile ? 6 : 14;
    const L = this.layout;
    L.w = W;
    L.h = H;
    // Phones on their side: the controls stand left of the chart, not above it (as the stylesheet has them)
    const side = H <= 540 && W > H;
    L.left = side ? bar.right + 40 : mobile ? 32 : 48;
    L.top = side ? 76 : Math.max(60, bar.bottom + 28);
    L.bottom = Math.max(L.top + (side ? 80 : 120), foot.top - 22);
    L.rulerW = rulerW;
    L.rulerX = W - edgeGap - rulerW;
    L.right = L.rulerX - gap;
    const pw = L.right - L.left;
    const ph = L.bottom - L.top;
    const yOf = (km: number) => L.bottom - (km / MAX_KM) * ph;

    ctx.font = `${fs}px ${font}`;
    // Plot panel
    ctx.fillStyle = this.theme.getTokenColor('panel-bg', dark ? 'rgba(10,18,34,0.7)' : 'rgba(255,255,255,0.7)');
    ctx.fillRect(L.left, L.top, pw, ph);

    const idx = this.profiles.index();
    const sec = this.section();
    const q = this.qty();
    if (idx && sec) {
      const { lat, alt } = idx.bins;
      const cw = pw / lat.n;
      const ch = ph / alt.n;
      const field = q === 'ice' ? sec.ice : q === 'dust' ? sec.dust : sec.temp;
      for (let i = 0; i < lat.n; i++) {
        for (let j = 0; j < alt.n; j++) {
          const v = field[i * alt.n + j];
          if (!v) continue;
          let x: number;
          if (q === 'temp') x = (v + 59 - T_LO) / (T_HI - T_LO);
          else x = v === 1 ? 0 : (((v - 1) / 253) * 4 - 5 - LOG_LO) / (LOG_HI - LOG_LO);
          ctx.fillStyle = css(ramp(q, x, dark));
          ctx.fillRect(L.left + i * cw - 0.3, L.bottom - (j + 1) * ch - 0.3, cw + 0.6, ch + 0.6);
        }
      }
      // CO2 frost-point overlay: hatched where the median temperature is at or below the CO2 frost point
      ctx.save();
      ctx.beginPath();
      let any = false;
      for (let i = 0; i < lat.n; i++) {
        for (let j = 0; j < alt.n; j++) {
          const m = sec.margin[i * alt.n + j];
          if (m && m - 41 <= 0) {
            ctx.rect(L.left + i * cw, L.bottom - (j + 1) * ch, cw, ch);
            any = true;
          }
        }
      }
      if (any) {
        ctx.clip();
        ctx.strokeStyle = accent;
        ctx.globalAlpha = 0.95;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        for (let k = -ph; k < pw; k += 5) {
          ctx.moveTo(L.left + k, L.bottom);
          ctx.lineTo(L.left + k + ph, L.top);
        }
        ctx.stroke();
      }
      ctx.restore();
      // Hovered cell
      if (this.cell) {
        ctx.strokeStyle = text;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(L.left + this.cell.lat * cw, L.bottom - (this.cell.alt + 1) * ch, cw, ch);
      }
    }

    // Grid and axes
    ctx.strokeStyle = line;
    ctx.fillStyle = dim;
    ctx.lineWidth = 1;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    const kmStep = ph < 260 ? 30 : 10;
    ctx.beginPath();
    for (let km = 0; km <= MAX_KM; km += kmStep) {
      const y = Math.round(yOf(km)) + 0.5;
      ctx.moveTo(L.left, y);
      ctx.lineTo(L.right + 4, y);
    }
    ctx.stroke();
    // Ruler ticks: every 5 km and every 10° of latitude
    ctx.strokeStyle = edge;
    ctx.beginPath();
    for (let km = 0; km <= MAX_KM; km += 5) {
      const y = Math.round(yOf(km)) + 0.5;
      ctx.moveTo(L.left, y);
      ctx.lineTo(L.left - (km % kmStep === 0 ? 4 : 2), y);
    }
    for (let latv = -90; latv <= 90; latv += 10) {
      const x = Math.round(L.left + ((latv + 90) / 180) * pw) + 0.5;
      ctx.moveTo(x, L.bottom);
      ctx.lineTo(x, L.bottom + (latv % 30 === 0 ? 6 : 3));
    }
    ctx.stroke();
    ctx.font = `${fs}px ${mono}`;
    for (let km = 0; km <= MAX_KM; km += kmStep) ctx.fillText(String(km), L.left - 6, yOf(km));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let latv = -90; latv <= 90; latv += 30) {
      const x = L.left + ((latv + 90) / 180) * pw;
      ctx.fillText(latv === 0 ? '0°' : `${Math.abs(latv)}°${latv < 0 ? h.south : h.north}`, Math.min(Math.max(x, L.left + 10), L.right - 10), L.bottom + 8);
    }
    ctx.font = `${fs}px ${font}`;
    ctx.strokeStyle = line;
    ctx.strokeRect(L.left + 0.5, L.top + 0.5, pw, ph);
    // The lit top edge, as on the panels
    ctx.strokeStyle = 'rgba(196, 224, 255, 0.62)';
    ctx.beginPath();
    ctx.moveTo(L.left, L.top + 0.5);
    ctx.lineTo(L.right, L.top + 0.5);
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = dim;
    const title = displayFont();
    ctx.font = `600 ${fs}px ${title}`;
    ctx.fillText(h.axisHeight, L.left, L.top - 9);
    ctx.font = `${fs}px ${font}`;

    // Olympus Mons: Mars's highest summit, for scale
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = text;
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.moveTo(L.left, yOf(OLYMPUS_KM));
    ctx.lineTo(L.right, yOf(OLYMPUS_KM));
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = text;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText(`${h.olympus} ${OLYMPUS_KM} km`, L.left + 5, yOf(OLYMPUS_KM) - 2);

    // Earth ruler, same km scale
    const rx = L.rulerX;
    ctx.fillStyle = text;
    ctx.font = `600 ${fs}px ${title}`;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillText(h.earth, rx, L.top - 8);
    ctx.font = `${fs}px ${font}`;
    ctx.strokeStyle = dim;
    ctx.beginPath();
    ctx.moveTo(rx + 0.5, yOf(0));
    ctx.lineTo(rx + 0.5, yOf(MAX_KM));
    for (let km = 0; km <= MAX_KM; km += 10) {
      ctx.moveTo(rx, Math.round(yOf(km)) + 0.5);
      ctx.lineTo(rx + (km % 20 === 0 ? 5 : 3), Math.round(yOf(km)) + 0.5);
    }
    ctx.stroke();
    const bx = rx + 7;
    ctx.fillStyle = text;
    ctx.globalAlpha = 0.5;
    for (const b of EARTH_BARS) ctx.fillRect(bx, yOf(b.to), 7, Math.max(2, yOf(b.from) - yOf(b.to)));
    // Everest: a small peak marker at its height
    ctx.globalAlpha = 1;
    ctx.fillStyle = text;
    ctx.beginPath();
    const peak = mobile ? 14 : 22;
    ctx.moveTo(bx + peak, yOf(EVEREST_KM));
    ctx.lineTo(bx + peak - 4, yOf(EVEREST_KM) + 7);
    ctx.lineTo(bx + peak + 4, yOf(EVEREST_KM) + 7);
    ctx.closePath();
    ctx.fill();
    const lineH = fs + 2;
    const labels = earth.map(e => ({ y: yOf(e.km) + e.dy, text: e.text })).sort((a, b) => b.y - a.y);
    // Push crowded labels apart (bottom to top), keeping them on the page
    for (let i = 1; i < labels.length; i++) {
      const room = ((labels[i - 1].text.length + labels[i].text.length) / 2) * lineH + 1;
      if (labels[i - 1].y - labels[i].y < room) labels[i].y = labels[i - 1].y - room;
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = text;
    for (const l of labels) l.text.forEach((s, i) => ctx.fillText(s, rx + labelX, l.y + (i - (l.text.length - 1) / 2) * lineH));

    const k = this.fadeMs ? (now - this.fadeFrom) / this.fadeMs : 1;
    if (k < 1 && this.previous.width === canvas.width && this.previous.height === canvas.height) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1 - Math.max(0, k);
      ctx.drawImage(this.previous, 0, 0);
      ctx.restore();
      this.schedule();
    }
  }

  private drawStars(ctx: CanvasRenderingContext2D, W: number, H: number): void {
    if (this.stars.length === 0) {
      let s = 7;
      const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
      const n = Math.round((W * H) / 5000);
      for (let i = 0; i < n; i++) this.stars.push({ x: rnd() * W, y: rnd() * H, r: 0.4 + rnd() ** 3 * 1.1, a: 0.2 + rnd() * 0.7 });
    }
    for (const st of this.stars) {
      ctx.fillStyle = `rgba(230,238,255,${st.a})`;
      ctx.beginPath();
      ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
