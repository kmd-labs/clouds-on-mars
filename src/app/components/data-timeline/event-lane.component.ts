import { Component, DestroyRef, ElementRef, HostListener, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { EVENTS, MarsEvent } from '../../core/constants/events';
import { citeToken } from '../../core/utils/cite';
import { CitedComponent } from '../cited/cited.component';
import { timeFraction } from './time-scale';

/** Marks keep this far apart (px): nearer events share one mark with a count. */
const APART = 28;

interface Mark {
  id: string;
  /** Centre, px from the start of the axis. */
  x: number;
  events: MarsEvent[];
}

/**
 * The events lane of the introduction's chart: the planet-encircling storms by their year, the other events as small
 * marks. Loaded apart from the introduction, with the catalogue of events.
 */
@Component({
  selector: 'app-event-lane',
  standalone: true,
  imports: [CitedComponent],
  templateUrl: './event-lane.component.html',
  styleUrl: './event-lane.component.scss'
})
export class EventLaneComponent {
  readonly i18n = inject(I18nService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly width = signal(600);
  readonly active = signal<string | null>(null);
  readonly lang = computed(() => (this.i18n.lang() === 'pl' ? 'pl' : 'en'));

  constructor() {
    const ro = new ResizeObserver(([e]) => this.width.set(Math.max(120, e.contentRect.width)));
    ro.observe(this.host.nativeElement);
    inject(DestroyRef).onDestroy(() => ro.disconnect());
  }

  readonly marks = computed<Mark[]>(() => {
    const w = this.width();
    const x = (e: MarsEvent) => timeFraction(e.start) * w;
    const groups: { x: number; events: MarsEvent[] }[] = [];
    for (const e of EVENTS.filter(e => !e.season && !e.global).sort((a, b) => a.start.localeCompare(b.start))) {
      groups.push({ x: x(e), events: [e] });
      while (groups.length > 1 && groups[groups.length - 1].x - groups[groups.length - 2].x < APART) {
        const b = groups.pop()!;
        const a = groups[groups.length - 1];
        a.events.push(...b.events);
        a.x = a.events.reduce((sum, i) => sum + x(i), 0) / a.events.length;
      }
    }
    const storms = EVENTS.filter(e => e.global).map(e => ({ x: x(e), events: [e] }));
    return [...storms, ...groups]
      .sort((a, b) => a.x - b.x)
      .map(g => ({ id: g.events[0].id, x: Math.max(12, Math.min(w - 12, g.x)), events: g.events }));
  });

  /** Left edge of the readout: centred on its mark, kept on the chart. */
  tipLeft(m: Mark): number {
    const w = this.width();
    return Math.max(0, Math.min(w - Math.min(320, w), m.x - 160));
  }

  when(e: MarsEvent): string {
    if (e.when) return e.when[this.lang()];
    const format = new Intl.DateTimeFormat(this.i18n.t().htmlLang, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    return e.end ? `${format.format(new Date(e.start))} – ${format.format(new Date(e.end))}` : format.format(new Date(e.start));
  }

  refs(e: MarsEvent): string {
    return citeToken(e.refs);
  }

  label(m: Mark): string {
    const titles = m.events.map(e => e.title[this.lang()]);
    return m.events.length > 1
      ? `${this.i18n.t().events.count.replace('{n}', String(m.events.length))}: ${titles.join(', ')}`
      : `${titles[0]}, ${this.when(m.events[0])}`;
  }

  hover(e: PointerEvent, id: string | null): void {
    // Touch has no hover: a tap is the click
    if (e.pointerType === 'mouse') this.active.set(id);
  }

  leave(e: FocusEvent): void {
    const to = e.relatedTarget as Node | null;
    if (to && !(e.currentTarget as HTMLElement).contains(to)) this.active.set(null);
  }

  @HostListener('document:keydown.escape')
  escape(): void {
    this.active.set(null);
  }

  @HostListener('document:pointerdown', ['$event.target'])
  outside(target: EventTarget | null): void {
    if (!this.host.nativeElement.contains(target as Node | null)) this.active.set(null);
  }
}
