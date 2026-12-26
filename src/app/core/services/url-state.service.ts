import { Injectable, effect, inject, signal } from '@angular/core';
import { BASEMAPS, Basemap, CloudStyle, MarsStateService, STYLES, View, WINDOWS } from './mars-state.service';
import { REGIONS } from '../constants/regions';
import { GapMode } from '../utils/compose';
import { Species } from '../models/clouds.model';
import { WIND_LAYER_READY, WIND_LEVELS, WindLevel } from './wind.service';

const GAPS: GapMode[] = ['raw', 'A', 'C', 'D', 'E'];
/** Hash `s`: an unknown value (such as the retired s=none) falls back to the default, water ice. */
const SPECIES: Species[] = ['h2o', 'co2', 'dust'];

/**
 * Keeps the view in the URL hash (#d=dataset&t=date&v=view&s=species&m=base&g=gaps&w=window&c=colours&b=planet&wnd=sfc|cld),
 * so a reload restores it and a copied link opens the same day and settings.
 */
@Injectable({ providedIn: 'root' })
export class UrlStateService {
  private readonly state = inject(MarsStateService);
  private writeTimer = 0;
  /** Off until the initial dataset and day are restored, so the hash is not overwritten too early. */
  private readonly enabled = signal(false);

  constructor() {
    effect(() => {
      // The landing page shows its own view of the globe: never write that into the link
      if (!this.enabled() || this.state.entry() !== null) return;
      const p = new URLSearchParams();
      const id = this.state.datasetId();
      const f = this.state.frame();
      if (id) p.set('d', id);
      if (f) p.set('t', f.date.slice(0, 10));
      p.set('v', this.state.view());
      p.set('s', this.state.species());
      if (this.state.displayMode() === 'base') p.set('m', 'base');
      if (this.state.displayMode() === 'base' && this.state.baselineWindow() !== 30) p.set('bw', String(this.state.baselineWindow()));
      p.set('g', this.state.gapMode());
      if (this.state.gapMode() === 'A') p.set('w', String(this.state.windowDays()));
      p.set('c', this.state.style());
      p.set('b', this.state.basemap());
      if (this.state.windOn()) p.set('wnd', this.state.windLevel());
      const cmp = this.state.compareId();
      if (cmp) p.set('x', cmp);
      const pin = this.state.comparePin();
      const pinned = pin === null ? null : this.state.dateAt(pin);
      if (pinned) p.set('p', pinned.slice(0, 10));
      const hash = `#${p.toString()}`;
      clearTimeout(this.writeTimer);
      this.writeTimer = window.setTimeout(() => {
        if (location.hash !== hash) history.replaceState(null, '', hash);
      }, 250);
    });
  }

  /** Apply the hash's settings now; returns the dataset id and date (YYYY-MM-DD) to open, if any. */
  restore(): { dataset: string | null; date: string | null; compare: string | null; pin: string | null } {
    const p = new URLSearchParams(location.hash.replace(/^#/, ''));
    const pick = <T extends string>(key: string, allowed: readonly T[]): T | null => {
      const v = p.get(key) as T | null;
      return v && allowed.includes(v) ? v : null;
    };
    const views: View[] = ['globe', 'heights', ...REGIONS.map(r => r.id)];
    const view = pick('v', views);
    const species = pick('s', SPECIES);
    const gaps = pick('g', GAPS);
    const style = pick<CloudStyle>('c', STYLES);
    const base = pick<Basemap>('b', BASEMAPS);
    const win = Number(p.get('w'));
    if (view) this.state.view.set(view);
    if (species) this.state.species.set(species);
    if (gaps) this.state.gapMode.set(gaps);
    if (p.get('m') === 'base') this.state.displayMode.set('base');
    if (p.get('bw') === '10') this.state.baselineWindow.set(10);
    if (style) this.state.style.set(style);
    if (base) this.state.basemap.set(base);
    const wnd = pick<WindLevel>('wnd', WIND_LEVELS);
    if (wnd && WIND_LAYER_READY) {
      this.state.windLevel.set(wnd);
      this.state.windOn.set(true);
    }
    if ((WINDOWS as readonly number[]).includes(win)) this.state.windowDays.set(win);
    const date = p.get('t');
    const pin = p.get('p');
    const isDate = (v: string | null): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
    return { dataset: p.get('d'), date: isDate(date) ? date : null, compare: p.get('x'), pin: isDate(pin) ? pin : null };
  }

  /** Start mirroring state into the hash (debounced, replaceState so history is not flooded). */
  track(): void {
    this.enabled.set(true);
  }
}
