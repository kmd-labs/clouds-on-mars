import { Component, DestroyRef, ElementRef, afterRenderEffect, computed, inject, input, output, signal } from '@angular/core';
import { MarsStateService } from '../../core/services/mars-state.service';
import { FrameInfo } from '../../core/models/clouds.model';
import { northernSeason } from '../../core/utils/mars-season';
import { timePositions } from '../../core/utils/shots';
import { EVENTS, MarsEvent } from '../../core/constants/events';
import { EventItem, EventsService } from '../../core/services/events.service';
import { dayMs, eventSpan, seasonSpans } from '../../core/utils/events';
import { I18nService } from '../../core/i18n/i18n.service';

interface Tick {
  /** 0..1 along the track. */
  f: number;
  label?: string;
  major: boolean;
  /** Every 5° of Ls among the 1° ticks. */
  mid?: boolean;
  /** Too close to the right end: the label goes to the left of its tick. */
  end?: boolean;
}

interface Band {
  from: number;
  to: number;
  label: string;
  /** Without the "(N)", for a narrow band. */
  short: string;
  season: string;
}

export interface DualTimelineLabels {
  lang: string;
  marsYear: string;
  seasons: Record<string, string>;
  northernShort: string;
  ariaLabel: string;
  /** Template for hover text inside a gap, `{n}` = missing days, e.g. "{n} days without observations". */
  gapLabel?: string;
}

/** One mark of the events lane: one event, or several that stand too close to tell apart. */
interface EventMark {
  /** Centre, px from the left edge. */
  x: number;
  kind: string;
  items: EventItem[];
  label: string;
}

interface SeasonBar {
  id: string;
  from: number;
  to: number;
  items: EventItem[];
  label: string;
}

interface Gap {
  from: number;
  to: number;
  days: number;
}

/**
 * A day slider with two calendars: Mars on top (Mars Year, solar longitude Ls, northern season bands)
 * and Earth below (months, days). A strip in the track shows each day's observed coverage.
 */
@Component({
  selector: 'app-dual-timeline',
  standalone: true,
  templateUrl: './dual-timeline.component.html',
  styleUrl: './dual-timeline.component.scss'
})
export class DualTimelineComponent {
  readonly frames = input.required<FrameInfo[]>();
  readonly index = input.required<number>();
  readonly labels = input.required<DualTimelineLabels>();
  readonly indexChange = output<number>();
  /** Days to mark on the line (frame indices), e.g. those with a photo. */
  readonly marks = input<number[]>([]);
  /** A second kind of marked days, drawn as rings under the line (those with a profile). */
  readonly rings = input<number[]>([]);
  /** Off for data that are single points: no coverage strip and no share in the bubble. */
  readonly showCoverage = input(true);
  /** Frames stand by their real time instead of evenly (single photos: many a day, days apart). */
  readonly byTime = input(false);

  /** Rendered width (px), so labels are thinned by real spacing rather than a share of the track. */
  private readonly width = signal(600);

  constructor() {
    const el = inject(ElementRef<HTMLElement>).nativeElement as HTMLElement;
    const ro = new ResizeObserver(([e]) => this.width.set(Math.max(120, e.contentRect.width)));
    ro.observe(el);
    // While playing the thumb and the lines that mark the day follow the playback clock, frame by frame
    const unsubscribe = inject(MarsStateService).onPlayPosition(p => {
      this.clock = p;
      this.place(p === null ? this.thumbF() : this.pos(p), p === null);
    });
    afterRenderEffect(() => {
      this.bands();
      this.width();
      this.fitBands();
    });
    void document.fonts?.ready.then(() => this.fitBands());
    afterRenderEffect(() => {
      const f = this.thumbF();
      if (this.clock === null) this.place(f, false);
    });
    this.el = el;
    inject(DestroyRef).onDestroy(() => {
      ro.disconnect();
      unsubscribe();
    });
  }

  private readonly el: HTMLElement;
  private clock: number | null = null;

  /** A season's name is shown whole or not at all: with "(N)" where it fits, else without, else nothing. */
  private fitBands(): void {
    this.el.querySelectorAll<HTMLElement>('.dt__band').forEach(band => {
      const fits = (which: string) => {
        band.dataset['fit'] = which;
        return band.querySelector<HTMLElement>(`.dt__band-${which}`)!.offsetWidth <= band.clientWidth;
      };
      if (!fits('label') && !fits('short')) band.dataset['fit'] = 'none';
    });
  }

  /** Move to `f` (0..1) without layout work; `settle` eases there (after a pause). */
  private place(f: number, settle: boolean): void {
    const k = Math.max(0, Math.min(1, f));
    const ease = settle ? 'transform 0.5s ease-in-out' : 'none';
    this.el.querySelectorAll<HTMLElement>('[data-ride], [data-grow]').forEach(e => {
      e.style.transition = ease;
      e.style.transform = e.hasAttribute('data-grow') ? `scaleX(${k})` : `translateX(${k * 100}%)`;
    });
  }

  private readonly n = computed(() => Math.max(1, this.frames().length - 1));
  private readonly times = computed(() => (this.byTime() ? timePositions(this.frames()) : null));
  /** 0..1 along the track of a frame index (fractional while playing). */
  readonly pos = (i: number) => {
    const t = this.times();
    if (!t) return i / this.n();
    const k = Math.max(0, Math.min(t.length - 1, Math.floor(i)));
    return t[k] + ((t[Math.min(t.length - 1, k + 1)] ?? t[k]) - t[k]) * (i - k);
  };
  /** The frame index (fractional between two frames) at `f` along the track. */
  private indexAt(f: number): number {
    const t = this.times();
    const x = Math.max(0, Math.min(1, f));
    if (!t) return x * (this.frames().length - 1);
    let k = 0;
    while (k < t.length - 2 && t[k + 1] <= x) k++;
    return k + Math.max(0, Math.min(1, (x - t[k]) / Math.max(1e-9, t[k + 1] - t[k])));
  }
  /** The range input counts frames, or thousandths of a percent of the time span. */
  readonly inputMax = computed(() => (this.byTime() ? 100000 : this.frames().length - 1));
  readonly inputValue = computed(() => (this.byTime() ? Math.round(this.thumbF() * 100000) : this.index()));
  /** The date as shown: with the time of day where there are several a day. */
  private earthDate(f: FrameInfo): string {
    const date = new Intl.DateTimeFormat(this.labels().lang, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(f.date));
    return this.byTime() ? `${date}, ${f.date.slice(11, 16)} UTC` : date;
  }

  readonly thumbF = computed(() => this.pos(this.index()));

  /** Northern-season bands with their names. */
  readonly bands = computed<Band[]>(() => {
    const fr = this.frames();
    const l = this.labels();
    const out: Band[] = [];
    let start = 0;
    for (let i = 1; i <= fr.length; i++) {
      const s0 = northernSeason(fr[start].ls);
      if (i === fr.length || northernSeason(fr[i].ls) !== s0) {
        out.push({ from: this.pos(start), to: this.pos(Math.max(start, i - 1)), season: s0, label: `${l.seasons[s0]} ${l.northernShort}`, short: l.seasons[s0] });
        start = i;
      }
    }
    return out;
  });

  /** Ls ticks: every 1° (15° for long spans), labelled every 5/10/30°, plus Mars Year starts. */
  readonly marsTicks = computed<Tick[]>(() => {
    const fr = this.frames();
    if (fr.length < 2) return [];
    const span = this.lsSpan(fr);
    const minor = span > 120 ? 15 : 1;
    const major = span > 120 ? 30 : span > 40 ? 10 : 5;
    const out: Tick[] = [];
    for (let i = 1; i < fr.length; i++) {
      const a = fr[i - 1].ls;
      const b = fr[i].ls < a ? fr[i].ls + 360 : fr[i].ls;
      for (let v = Math.ceil(a / minor) * minor; v <= b; v += minor) {
        if (v <= a && i > 1) continue;
        const ls = v % 360;
        const isMajor = ls % major === 0;
        const yearStart = ls === 0;
        out.push({
          f: this.pos(i - 1 + (v - a) / Math.max(1e-6, b - a)),
          major: isMajor,
          mid: ls % 5 === 0,
          label: yearStart ? `${this.labels().marsYear} ${fr[i].my}` : isMajor ? `Ls ${ls}°` : undefined
        });
      }
    }
    return this.fit(out);
  });

  /** Earth ticks: month starts labelled; days (short spans) or weeks as minor ticks. */
  readonly earthTicks = computed<Tick[]>(() => {
    const fr = this.frames();
    if (fr.length < 2) return [];
    const lang = this.labels().lang;
    const t0 = Date.parse(fr[0].date);
    const t1 = Date.parse(fr[fr.length - 1].date);
    const days = (t1 - t0) / 86400000;
    const fmtMonth = new Intl.DateTimeFormat(lang, { month: 'short', year: days > 300 ? '2-digit' : 'numeric', timeZone: 'UTC' });
    const fmtDay = new Intl.DateTimeFormat(lang, { day: 'numeric', timeZone: 'UTC' });
    const out: Tick[] = [];
    // Frames are not always exactly daily: interpolate time -> position through the frame list
    const times = fr.map(f => Date.parse(f.date));
    const posOf = (t: number) => {
      let k = 0;
      while (k < times.length - 2 && times[k + 1] <= t) k++;
      const a = times[k];
      const b = times[k + 1];
      return this.pos(k + Math.max(0, Math.min(1, (t - a) / Math.max(1, b - a))));
    };
    const d = new Date(t0);
    d.setUTCHours(0, 0, 0, 0);
    if (d.getTime() < t0) d.setUTCDate(d.getUTCDate() + 1);
    // Name the starting month at the left edge unless the data begins on the 1st
    if (new Date(t0).getUTCDate() !== 1) out.push({ f: 0, major: true, label: fmtMonth.format(new Date(t0)) });
    const minorEvery = days <= 90 ? 1 : days <= 240 ? 7 : 0;
    for (; d.getTime() <= t1; d.setUTCDate(d.getUTCDate() + 1)) {
      const isMonth = d.getUTCDate() === 1;
      const isWeekLabel = days <= 90 && (d.getUTCDate() === 8 || d.getUTCDate() === 15 || d.getUTCDate() === 22);
      if (isMonth) out.push({ f: posOf(d.getTime()), major: true, label: fmtMonth.format(d) });
      else if (isWeekLabel) out.push({ f: posOf(d.getTime()), major: false, label: fmtDay.format(d) });
      else if (minorEvery && (d.getUTCDate() - 1) % minorEvery === 0) out.push({ f: posOf(d.getTime()), major: false });
    }
    return this.fit(out);
  });

  // ---- events (EventsService): marks and season bands in a lane of their own, under the Earth scale

  private readonly events = inject(EventsService);
  private readonly i18n = inject(I18nService);

  /** First and last day of the frames. */
  private readonly days = computed(() => {
    const fr = this.frames();
    return fr.length < 2 ? null : { first: fr[0].date.slice(0, 10), last: fr[fr.length - 1].date.slice(0, 10) };
  });

  /** 0..1 along the track of an instant, between the frames round it. */
  private posOfTime(t: number): number {
    const fr = this.frames();
    let k = 0;
    while (k < fr.length - 2 && Date.parse(fr[k + 1].date) <= t) k++;
    const a = Date.parse(fr[k].date);
    const b = Date.parse(fr[k + 1].date);
    return this.pos(k + Math.max(0, Math.min(1, (t - a) / Math.max(1, b - a))));
  }

  private readonly inRange = computed<{ e: MarsEvent; from: string; to: string }[]>(() => {
    const d = this.days();
    if (!d || !this.events.marksOn()) return [];
    return EVENTS.filter(e => !e.global && !e.season)
      .map(e => ({ e, ...eventSpan(e) }))
      .filter(s => s.to >= d.first && s.from <= d.last)
      .sort((a, b) => a.from.localeCompare(b.from));
  });

  readonly eventMarks = computed<EventMark[]>(() => {
    const w = this.width();
    const lang = this.i18n.lang() === 'pl' ? 'pl' : 'en';
    const format = new Intl.DateTimeFormat(this.labels().lang, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    const out: { x: number; list: { e: MarsEvent; from: string; to: string; x: number }[] }[] = [];
    for (const s of this.inRange()) {
      const x = 8 + this.posOfTime(dayMs(s.e.day ?? s.from) + 432e5) * (w - 16);
      out.push({ x, list: [{ ...s, x }] });
      // Marks keep a finger's width apart: nearer ones become one with a count
      while (out.length > 1 && out[out.length - 1].x - out[out.length - 2].x < 26) {
        const b = out.pop()!;
        const a = out[out.length - 1];
        a.list.push(...b.list);
        a.x = a.list.reduce((sum, i) => sum + i.x, 0) / a.list.length;
      }
    }
    return out.map(({ x, list }) => ({
      x: Math.max(12, Math.min(w - 12, x)),
      kind: list[0].e.kind,
      items: list.map(({ e, from, to }) => ({ id: e.id, span: { from, to } })),
      label: list.length === 1
        ? `${list[0].e.title[lang]}, ${format.format(new Date(list[0].e.day ?? list[0].from))}`
        : `${this.i18n.t().events.count.replace('{n}', String(list.length))}: ${list.map(i => i.e.title[lang]).join(', ')}`
    }));
  });

  /** Thin lines under the marks for events that lasted days. */
  readonly eventRanges = computed(() =>
    this.inRange()
      .filter(s => s.to > s.from)
      .map(s => ({ id: s.e.id, from: this.posOfTime(dayMs(s.from)), to: this.posOfTime(dayMs(s.to) + 864e5) }))
  );

  readonly seasonBars = computed<SeasonBar[]>(() => {
    const d = this.days();
    if (!d || !this.events.mapOn()) return [];
    const lang = this.i18n.lang() === 'pl' ? 'pl' : 'en';
    return EVENTS.filter(e => e.season).flatMap(e =>
      seasonSpans(e, d.first, d.last).map(span => ({
        id: e.id + span.from,
        from: this.posOfTime(dayMs(span.from)),
        to: this.posOfTime(dayMs(span.to) + 864e5),
        items: [{ id: e.id, span }],
        label: e.title[lang]
      }))
    // A sliver at an end of the line cannot be seen or tapped
    ).filter(b => (b.to - b.from) * this.width() >= 10);
  });

  readonly eventsName = computed(() => this.i18n.t().events.toggle);

  openEvents(items: EventItem[]): void {
    this.events.openMarks(items);
  }

  /** Calendar holes: consecutive frames more than one UTC day apart. */
  readonly gaps = computed<Gap[]>(() => {
    const fr = this.frames();
    const out: Gap[] = [];
    const day = (d: string) => Math.floor(Date.parse(d) / 86400000);
    for (let i = 1; i < fr.length; i++) {
      const diff = day(fr[i].date) - day(fr[i - 1].date);
      if (diff > 1) out.push({ from: this.pos(i - 1), to: this.pos(i), days: diff - 1 });
    }
    return out;
  });

  /** Gap lookup by the index of the frame that ends it. */
  private readonly gapByEnd = computed(() => {
    const m = new Map<number, number>();
    const fr = this.frames();
    const day = (d: string) => Math.floor(Date.parse(d) / 86400000);
    for (let i = 1; i < fr.length; i++) {
      const diff = day(fr[i].date) - day(fr[i - 1].date);
      if (diff > 1) m.set(i, diff - 1);
    }
    return m;
  });

  /** Accessible description of the current day. */
  readonly valueText = computed(() => {
    const f = this.frames()[this.index()];
    if (!f) return '';
    const l = this.labels();
    const earth = this.earthDate(f);
    return `${earth} · ${l.marsYear} ${f.my} · Ls ${f.ls.toFixed(1)}°`;
  });

  /** Coverage strip as an SVG path, one column per day. */
  readonly coveragePath = computed(() => {
    const fr = this.frames();
    const y = (f: FrameInfo) => (1 - Math.min(1, f.coverage * 1.6)).toFixed(3);
    if (!this.byTime()) return fr.map((f, i) => `M${i} 1V${y(f)}`).join('');
    // Short strokes where each photo stands (a viewBox 1000 wide)
    return fr.map((f, i) => `M${(this.pos(i) * 1000).toFixed(2)} 1V${y(f)}`).join('');
  });

  /** Hovered day (index), shown as a bubble with both calendars before clicking. */
  readonly hover = signal<number | null>(null);
  /** Missing days when the pointer is inside a gap, else null. */
  readonly hoverGap = signal<number | null>(null);
  readonly hoverGapText = computed(() => {
    const n = this.hoverGap();
    if (n === null) return '';
    const t = this.labels().gapLabel;
    return t ? t.replace('{n}', String(n)) : `−${n} d`;
  });
  readonly hoverInfo = computed(() => {
    const i = this.hover();
    const f = i === null ? null : this.frames()[i];
    if (!f) return null;
    const l = this.labels();
    const earth = this.earthDate(f);
    return { f: this.pos(i!), earth, mars: `${l.marsYear} ${f.my} · Ls ${f.ls.toFixed(1)}°`, coverage: Math.round(f.coverage * 100) };
  });

  onHover(e: PointerEvent): void {
    if (e.pointerType === 'touch') return;
    const el = e.currentTarget as HTMLElement;
    const r = el.getBoundingClientRect();
    const f = (e.clientX - r.left - 8) / Math.max(1, r.width - 16);
    const x = this.indexAt(f);
    this.hover.set(Math.round(x));
    const k = Math.ceil(x);
    this.hoverGap.set(k - x > 1e-6 && x > k - 1 + 1e-6 ? (this.gapByEnd().get(k) ?? null) : null);
  }

  onInput(e: Event): void {
    const v = Number((e.target as HTMLInputElement).value);
    this.indexChange.emit(this.byTime() ? Math.round(this.indexAt(v / 100000)) : v);
  }

  onKey(e: KeyboardEvent): void {
    // The input counts time there: the arrows must still move by one photo
    if (this.byTime()) {
      const step: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, Home: -Infinity, End: Infinity };
      if (e.key in step) {
        e.preventDefault();
        this.indexChange.emit(Math.max(0, Math.min(this.frames().length - 1, this.index() + step[e.key])));
        return;
      }
      if (e.key === 'PageUp' || e.key === 'PageDown') {
        e.preventDefault();
        const fr = this.frames();
        const t = Date.parse(fr[this.index()].date) + (e.key === 'PageUp' ? 7 : -7) * 86400000;
        this.indexChange.emit(fr.reduce((best, f, i) => (Math.abs(Date.parse(f.date) - t) < Math.abs(Date.parse(fr[best].date) - t) ? i : best), 0));
        return;
      }
    }
    // Page keys jump a week, Home/End handled natively by the range input
    if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault();
      this.indexChange.emit(Math.max(0, Math.min(this.frames().length - 1, this.index() + (e.key === 'PageUp' ? 7 : -7))));
    }
  }

  private lsSpan(fr: FrameInfo[]): number {
    let span = 0;
    for (let i = 1; i < fr.length; i++) span += (fr[i].ls - fr[i - 1].ls + 360) % 360;
    return span;
  }

  /**
   * Keeps labels apart and inside the track: a label that would run past the right end goes left of its tick; one
   * that would touch an earlier label is dropped (the tick stays). Major ticks are placed first.
   */
  private fit(ticks: Tick[]): Tick[] {
    const w = this.width();
    const taken: [number, number][] = [];
    const out = ticks.map(t => ({ ...t }));
    for (const t of out.filter(o => o.label).sort((a, b) => Number(b.major) - Number(a.major) || a.f - b.f)) {
      const x = 8 + t.f * (w - 16);
      const lw = t.label!.length * 6.7; // 11 px mono
      t.end = x + 4 + lw > w;
      const from = t.end ? x - 4 - lw : x + 4;
      if (taken.some(([a, b]) => from < b + 10 && from + lw > a - 10)) t.label = undefined;
      else taken.push([from, from + lw]);
    }
    return out;
  }
}
