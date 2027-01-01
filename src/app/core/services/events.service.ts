import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { EVENTS, MarsEvent, eventById } from '../constants/events';
import { Span, dayMs, eventSpan, seasonSpans, within } from '../utils/events';
import { CloudsDataService } from './clouds-data.service';
import { MarsStateService } from './mars-state.service';

export interface EventItem {
  id: string;
  /** Which occurrence of a season. */
  span: Span;
}

interface EventCard {
  /** What the mark held: more than one opens as a list. */
  items: EventItem[];
  current: EventItem | null;
  /** The frame the timeline was sent to when it is not the event's day. */
  movedTo: number | null;
}

/** Which events the map shows and the card of the one that was tapped. The card never opens by itself. */
@Injectable({ providedIn: 'root' })
export class EventsService {
  private readonly state = inject(MarsStateService);
  private readonly data = inject(CloudsDataService);

  /** Timeline marks. Not over a seasonal average or the occurrence map: those are of no particular day. */
  readonly marksOn = computed(() => this.state.eventsOn() && !this.state.baselineOn() && this.state.occurrence() === 'off');
  /** Season bands and places on the planet: not in the cloud heights view either. */
  readonly mapOn = computed(() => this.marksOn() && this.state.view() !== 'heights');

  readonly card = signal<EventCard | null>(null);

  private readonly day = computed(() => this.state.frame()?.date.slice(0, 10) ?? null);

  /** Events with a place that stands on the planet now: the shown day is theirs, or their card is open. */
  readonly places = computed<ReadonlySet<string>>(() => {
    const day = this.day();
    const open = this.card()?.current?.id;
    const out = new Set<string>();
    if (!this.mapOn() || !day) return out;
    for (const e of EVENTS) {
      if (!e.place || e.global) continue;
      const spans = e.season ? seasonSpans(e, day, day) : [eventSpan(e)];
      if (e.id === open || spans.some(s => within(day, s))) out.add(e.id);
    }
    return out;
  });

  constructor() {
    effect(() => {
      if (this.state.playing() || !this.marksOn()) this.card.set(null);
    });
    // Another dataset has other days
    effect(() => {
      this.state.datasetId();
      untracked(() => this.card.set(null));
    });
    // One card on the left at a time
    effect(() => {
      if (this.state.selected()) this.card.set(null);
    });
  }

  /** A place's mark on the planet: the card only, the day and the camera stay. */
  openPlace(id: string): void {
    const e = eventById(id);
    const day = this.day();
    if (!e || !day) return;
    const item = { id, span: e.season ? (seasonSpans(e, day, day)[0] ?? { from: day, to: day }) : eventSpan(e) };
    this.state.selected.set(null);
    this.card.set({ items: [item], current: item, movedTo: null });
  }

  /** A mark on the timeline: one event goes to its day, several are listed. */
  openMarks(items: EventItem[]): void {
    this.state.selected.set(null);
    this.card.set({ items, current: null, movedTo: null });
    if (items.length === 1) this.choose(items[0]);
  }

  /** Show one event and take the timeline to the nearest day that has data. */
  choose(item: EventItem): void {
    const frames = this.data.frames();
    const e: MarsEvent | undefined = eventById(item.id);
    if (!e || !frames.length) return;
    this.state.playing.set(false);
    const index = this.state.frameIndex();
    const shown = frames[index]?.date.slice(0, 10) ?? '';
    // A season is long: a day inside it stays
    let target = index;
    if (!e.season || !within(shown, item.span)) {
      const t = dayMs(e.day ?? item.span.from) + 432e5;
      const inside = e.season ? frames.findIndex(f => within(f.date.slice(0, 10), item.span)) : -1;
      target = inside >= 0 ? inside : frames.reduce((best, f, i) => (Math.abs(Date.parse(f.date) - t) < Math.abs(Date.parse(frames[best].date) - t) ? i : best), 0);
      this.state.setFrame(target);
    }
    const day = frames[target].date.slice(0, 10);
    const off = e.season ? !within(day, item.span) : day !== (e.day ?? item.span.from);
    this.card.update(c => c && { ...c, current: item, movedTo: off ? target : null });
  }

  back(): void {
    this.card.update(c => c && { ...c, current: null, movedTo: null });
  }

  close(): void {
    this.card.set(null);
  }
}
