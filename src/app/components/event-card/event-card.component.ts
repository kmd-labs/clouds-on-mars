import { Component, ElementRef, HostListener, computed, effect, inject, linkedSignal, viewChild } from '@angular/core';
import { LucideAngularModule, ChevronDown, ChevronLeft, ChevronRight, Crosshair, X } from 'lucide-angular';
import { BreakpointService, ButtonComponent } from '@kmd/design-system';
import { I18nService } from '../../core/i18n/i18n.service';
import { MarsStateService } from '../../core/services/mars-state.service';
import { CloudsDataService } from '../../core/services/clouds-data.service';
import { EventItem, EventsService } from '../../core/services/events.service';
import { MarsEvent, eventById } from '../../core/constants/events';
import { citeToken } from '../../core/utils/cite';
import { CitedComponent } from '../cited/cited.component';

/** The card of an event or a season, opened from the timeline or from its place on the planet. */
@Component({
  selector: 'app-event-card',
  standalone: true,
  imports: [LucideAngularModule, ButtonComponent, CitedComponent],
  templateUrl: './event-card.component.html',
  styleUrl: './event-card.component.scss'
})
export class EventCardComponent {
  readonly i18n = inject(I18nService);
  readonly state = inject(MarsStateService);
  readonly events = inject(EventsService);
  private readonly data = inject(CloudsDataService);
  private readonly bp = inject(BreakpointService);
  readonly icons = { ChevronDown, ChevronLeft, ChevronRight, Crosshair, X };

  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  /** What had the focus when the card opened, to give it back. */
  private opener: HTMLElement | null = null;

  /** Phones: once the planet has turned to the place, the card shrinks to its name so that the place shows. */
  readonly folded = linkedSignal({ source: () => this.events.card()?.current, computation: () => false });

  constructor() {
    effect(() => {
      const el = this.panel()?.nativeElement;
      if (!el) return;
      const active = document.activeElement as HTMLElement | null;
      if (active && !el.contains(active) && active !== document.body) this.opener = active;
      el.focus({ preventScroll: true });
    });
  }

  private readonly lang = computed(() => (this.i18n.lang() === 'pl' ? 'pl' : 'en'));

  private date(iso: string): string {
    return new Intl.DateTimeFormat(this.i18n.t().htmlLang, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso));
  }

  private when(e: MarsEvent, item: EventItem): string {
    const { from, to } = item.span;
    if (e.season) return this.i18n.t().events.seasonDates.replace('{from}', this.date(from)).replace('{to}', this.date(to));
    return e.when?.[this.lang()] ?? (from === to ? this.date(from) : `${this.date(from)} – ${this.date(to)}`);
  }

  private kind(e: MarsEvent): string {
    const k = this.i18n.t().events.kinds;
    return e.season ? `${k[e.kind]} · ${k.season}` : k[e.kind];
  }

  /** One event in full. */
  readonly view = computed(() => {
    const card = this.events.card();
    const item = card?.current;
    const e = item && eventById(item.id);
    if (!card || !item || !e) return null;
    const lang = this.lang();
    const moved = card.movedTo !== null && card.movedTo === this.state.frameIndex() ? this.data.frames()[card.movedTo] : null;
    return {
      kind: this.kind(e),
      shape: e.kind,
      title: e.title[lang],
      when: this.when(e, item),
      text: e.text[lang],
      refs: citeToken(e.refs),
      place: this.events.mapOn() && e.place ? e.place : null,
      note: e.place?.note[lang] ?? null,
      moved: moved ? this.i18n.t().events.nearest.replace('{date}', this.date(moved.date)) : null,
      list: card.items.length > 1
    };
  });

  /** The events of one mark, to pick from. */
  readonly list = computed(() => {
    const card = this.events.card();
    if (!card || card.current) return null;
    return card.items.flatMap(item => {
      const e = eventById(item.id);
      return e ? [{ item, shape: e.kind, title: e.title[this.lang()], when: this.when(e, item) }] : [];
    });
  });

  showOnPlanet(): void {
    const v = this.view();
    if (!v?.place) return;
    this.state.flyTo(v.place.lat, v.place.lon, 12);
    if (this.bp.mobile()) this.folded.set(true);
  }

  close(): void {
    this.events.close();
    if (this.opener?.isConnected) this.opener.focus({ preventScroll: true });
  }

  @HostListener('document:keydown.escape')
  escape(): void {
    if (this.events.card()) this.close();
  }
}
