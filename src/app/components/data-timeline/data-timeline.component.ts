import { Component, ElementRef, HostListener, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { DATASET_ROWS } from '../../core/constants/science';
import { TIMELINE_ARCHIVE, TIMELINE_SETS, TIMELINE_YEARS } from '../../core/constants/data-timeline';
import { timeFraction } from './time-scale';
import { EventLaneComponent } from './event-lane.component';
import { EventLinesComponent } from './event-lines.component';

type Kind = 'map' | 'picture' | 'profile';

const PICTURES = new Set(['moc-my25', 'iuvs-color-2025', 'vmc-2025', 'twilight']);

/** Days without data that still fit inside one bar: on this axis two weeks are about a pixel. */
const JOIN_GAP = 14;

const dayNumber = (iso: string) => Date.parse(iso) / 864e5;
const isoDay = (day: number) => new Date(day * 864e5).toISOString().slice(0, 10);
const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (m, k) => String(values[k] ?? m));
const pct = (fraction: number) => +(fraction * 100).toFixed(3);

/** A bar, in % of the axis. */
interface Bar {
  left: number;
  width: number;
}

interface Row {
  id: string;
  kind: Kind;
  from: string;
  to: string;
  days: number;
  span: number;
  profiles?: number;
  bars: Bar[];
  /** The shown dates stand under the side of the axis where the bar is. */
  right: boolean;
  /** What the public archive holds. */
  archive: Bar & { from: string; to: string; open: boolean; source?: string };
  /** A combined map: the two datasets it is made of. */
  parts?: [string, string];
}

const PARTS: Record<string, [string, string]> = { 'mix-uv-2025': ['exi-2025', 'iuvs-2025'], 'mix-2025': ['exi-2025', 'mcs-2025'] };

/** The day after the last day of a month ("2022-12" gives "2023-01-01"). */
const monthEnd = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
};

const row = (id: string): Row => {
  const set = TIMELINE_SETS[id];
  const kind: Kind = set.profiles ? 'profile' : PICTURES.has(id) ? 'picture' : 'map';
  /** First day and the day after the last one, of each bar. */
  const joined: [number, number][] = [];
  for (const [from, n] of set.runs) {
    const first = dayNumber(from);
    const last = joined[joined.length - 1];
    if (last && first - last[1] < JOIN_GAP) last[1] = first + n;
    else joined.push([first, first + n]);
  }
  const bars = joined.map(([a, b]) => {
    const left = timeFraction(isoDay(a));
    return { left: pct(left), width: pct(timeFraction(isoDay(b)) - left) };
  });
  const first = joined[0][0];
  const after = joined[joined.length - 1][1];
  const archive = TIMELINE_ARCHIVE[id];
  const since = timeFraction(`${archive.from}-01`);
  return {
    id,
    kind,
    from: set.runs[0][0],
    to: isoDay(after - 1),
    days: set.runs.reduce((sum, [, n]) => sum + n, 0),
    span: after - first,
    profiles: set.profiles,
    bars,
    right: bars[0].left > 50,
    archive: { from: archive.from, to: archive.to, open: !!archive.open, source: archive.source, left: pct(since), width: pct(timeFraction(monthEnd(archive.to)) - since) },
    parts: PARTS[id]
  };
};

/**
 * When each dataset has data: a Gantt-like chart on one linear time axis (time-scale.ts). A thin faint bar for what
 * the public archive holds, and on it the days shown on this page. The days come from
 * core/constants/data-timeline.ts (scripts/build-data-timeline.mjs). Event marks go into .tl__marks (vertical, over
 * the rows) and .tl__lane (under the axis).
 */
@Component({
  selector: 'app-data-timeline',
  standalone: true,
  // Both are used inside @defer only: they and the events' catalogue are a separate download
  imports: [EventLaneComponent, EventLinesComponent],
  templateUrl: './data-timeline.component.html',
  styleUrl: './data-timeline.component.scss'
})
export class DataTimelineComponent {
  readonly i18n = inject(I18nService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly text = computed(() => this.i18n.t().dataTimeline);
  readonly kinds: Kind[] = ['map', 'picture', 'profile'];
  /** The table's rows in the table's order; below the separator, other layers with dates of their own. */
  readonly groups: Row[][] = [DATASET_ROWS.filter(d => TIMELINE_SETS[d.id]).map(d => row(d.id)), [row('twilight'), row('shapes')]];
  readonly active = signal<string | null>(null);

  /** One tick a year; labels every second year on wide screens, every fifth on narrow ones. */
  readonly ticks = Array.from({ length: TIMELINE_YEARS.to - TIMELINE_YEARS.from }, (_, i) => {
    const year = TIMELINE_YEARS.from + i;
    const at = pct(timeFraction(`${year}-01-01`));
    // A label close to the right end is centred on its tick instead of running off the chart
    return { year, at, wide: year % 2 === 0, narrow: year % 5 === 0, last: at > (year % 2 ? 92 : 97) };
  });

  name(id: string): string {
    if (id === 'twilight') return this.text().twilight;
    if (id === 'shapes') return this.text().shapes;
    return this.i18n.t().datasetShort[id] ?? id;
  }

  /** Beside the bar: the months and the days with data. */
  dates(r: Row): string {
    const format = new Intl.DateTimeFormat(this.i18n.t().htmlLang, { month: 'short', year: 'numeric', timeZone: 'UTC' });
    const months =
      r.from.slice(0, 7) === r.to.slice(0, 7)
        ? format.format(new Date(r.from))
        : format.formatRange(new Date(r.from), new Date(r.to)).replace(/\u2009/g, ' ');
    return `${months} · ${fill(this.text().nDays, { n: this.num(r.days) })}`;
  }

  period(r: Row): string {
    return `${this.date(r.from)} – ${this.date(r.to)}`;
  }

  count(r: Row): string {
    const days = fill(this.text().days, { days: this.num(r.days), span: this.num(r.span) });
    return r.profiles ? `${days}. ${fill(this.text().profiles, { n: this.num(r.profiles) })}` : days;
  }

  /** Under the bar or beside the name: the years the archive covers. */
  years(r: Row): string {
    const a = r.archive;
    const years = `${a.from.slice(0, 4)}–${a.to.slice(0, 4)}${a.open ? ' →' : ''}`;
    return fill(a.source ? this.text().sourceShort : this.text().archiveShort, { source: a.source?.split(' ').pop() ?? '', years });
  }

  /** The archive period in words, for the readout. */
  archiveText(r: Row): string {
    const format = new Intl.DateTimeFormat(this.i18n.t().htmlLang, { month: 'short', year: 'numeric', timeZone: 'UTC' });
    const a = r.archive;
    const values = { source: a.source ?? '', from: format.format(new Date(`${a.from}-01`)), to: format.format(new Date(`${a.to}-01`)) };
    const text = fill(a.source ? this.text().sourceData : this.text().inArchive, values);
    return a.open ? `${text}, ${this.text().growing}` : text;
  }

  partsText(r: Row): string {
    return r.parts ? fill(this.text().parts, { a: this.name(r.parts[0]), b: this.name(r.parts[1]) }) : '';
  }

  /** Everything the readout says, for those who cannot see it. */
  label(r: Row): string {
    const parts = r.parts ? ` ${this.partsText(r)}.` : '';
    return `${this.name(r.id)}. ${this.text().kinds[r.kind]}. ${this.text().shown}: ${this.period(r)}. ${this.count(r)}. ${this.archiveText(r)}.${parts}`;
  }

  private num(v: number): string {
    return new Intl.NumberFormat(this.i18n.t().htmlLang).format(v);
  }

  private date(iso: string): string {
    return new Intl.DateTimeFormat(this.i18n.t().htmlLang, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso));
  }

  hover(e: PointerEvent, id: string | null): void {
    // Touch has no hover: a tap is the click
    if (e.pointerType === 'mouse') this.active.set(id);
  }

  @HostListener('document:pointerdown', ['$event.target'])
  outside(target: EventTarget | null): void {
    if (!this.host.nativeElement.contains(target as Node | null)) this.active.set(null);
  }
}
