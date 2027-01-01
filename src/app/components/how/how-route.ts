import { Injectable, inject, signal } from '@angular/core';
import { HOW_PREFIX, HowId, howFromHash, isHowHash } from '../../core/constants/how-pages';
import { MapCodeService } from '../../core/services/map-code.service';
import { MarsStateService } from '../../core/services/mars-state.service';

/**
 * What is kept with each history entry: `how` = subpages opened in a row since the introduction, `y` = where the
 * page was scrolled when it was left, `map` = the entry shows the map (pushed on leaving a subpage for the map).
 */
interface Kept {
  how?: number;
  y?: number;
  map?: boolean;
}

const kept = (): Kept => (history.state as Kept | null) ?? {};
const bare = () => location.pathname + location.search;

/** Which subpage of the introduction is open, kept in the address (`#how=...`) and the browser's history. */
@Injectable({ providedIn: 'root' })
export class HowRoute {
  private readonly state = inject(MarsStateService);
  private readonly mapCode = inject(MapCodeService);

  readonly page = signal<HowId | null>(howFromHash(location.hash));
  /** Where to scroll once the page now asked for is on screen. */
  scrollY = kept().y ?? 0;
  /** A section of the introduction to go to after leaving a subpage by the top bar. */
  section: string | null = null;

  constructor() {
    // An unknown subpage opens the introduction
    if (isHowHash(location.hash) && !this.page()) history.replaceState(history.state, '', bare());
    addEventListener('popstate', () => this.follow());
  }

  open(id: HowId, scrollY: number): void {
    // Back from here must return to the introduction, not to a map left open before it
    const now: Kept = { ...kept(), y: scrollY, map: this.page() === null ? false : kept().map };
    history.replaceState(now, '');
    // 0: opened by its address, so there is no introduction below to go back to
    const how = this.page() === null ? 1 : now.how ? now.how + 1 : 0;
    history.pushState({ how }, '', HOW_PREFIX + id);
    this.scrollY = 0;
    this.page.set(id);
  }

  /** From a subpage to the introduction, where it was left. */
  back(section: string | null = null): void {
    this.section = section;
    const depth = kept().how ?? 0;
    if (depth > 0) {
      history.go(-depth);
      return;
    }
    // Opened by its address: there is nothing of ours to go back to
    history.replaceState(null, '', bare());
    this.scrollY = 0;
    this.page.set(null);
  }

  /** The map is on screen now: Back returns to the subpage. */
  leftForMap(scrollY: number): void {
    history.replaceState({ ...kept(), y: scrollY }, '');
    history.pushState({ map: true }, '', bare());
    this.page.set(null);
  }

  private follow(): void {
    const id = howFromHash(location.hash);
    if (!id && kept().map) {
      this.page.set(null);
      void this.mapCode.load();
      if (this.state.freshStart) void this.state.prepareMap();
      this.state.freshStart = false;
      this.state.entryDone.set(true);
      this.state.entry.set(null);
      return;
    }
    if (!id && this.page() === null && location.hash && !isHowHash(location.hash)) return;
    this.scrollY = kept().y ?? 0;
    this.page.set(id);
    this.state.playing.set(false);
    this.state.entry.set('intro');
  }
}
