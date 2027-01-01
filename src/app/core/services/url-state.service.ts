import { Injectable, effect, inject, signal } from '@angular/core';
import { BASEMAPS, Basemap, CloudStyle, INDEX_SCALES, LINK_DEFAULTS, MarsStateService, STYLES, View, WINDOWS } from './mars-state.service';
import { VmcService } from './vmc.service';
import { AcsService } from './acs.service';
import { TwilightService } from './twilight.service';
import { LEGACY_VIEWS } from '../constants/map-places';
import { GapMode } from '../utils/compose';
import { CloudsDataService } from './clouds-data.service';
import { Species } from '../models/clouds.model';
import { WIND_LAYER_READY, WIND_LEVELS, WindLevel } from './wind.service';
import { SHOTS_BY_DEFAULT, hasTime } from '../utils/shots';

const GAPS: GapMode[] = ['raw', 'A', 'C', 'D', 'E'];
/** Hash `s`: an unknown value (such as the retired s=none) falls back to the default, water ice. */
const SPECIES: Species[] = ['h2o', 'co2', 'dust'];

/**
 * Keeps the view in the URL hash (#d=dataset&t=date&v=view&s=species&m=base&g=gaps&w=window&c=colours&cs=colour-scale-top&b=planet&wnd=sfc|cld&sh=shape-outlines&oc=occurrence-class&op=year&ph=photo&ac=profile&tn=day-and-night),
 * so a reload restores it and a copied link opens the same day and settings.
 */
@Injectable({ providedIn: 'root' })
export class UrlStateService {
  private readonly state = inject(MarsStateService);
  private readonly data = inject(CloudsDataService);
  private readonly vmc = inject(VmcService);
  private readonly acs = inject(AcsService);
  private readonly twilight = inject(TwilightService);
  private writeTimer = 0;
  /** The link to what is on screen, up to date before the address bar is. */
  hash = '';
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
      // A single photo is named by its id (date and time), a day by its date
      const stamp = (x: { id: string; date: string }) => (this.state.shots() ? x.id : x.date.slice(0, 10));
      if (f) p.set('t', stamp(f));
      p.set('v', this.state.view());
      p.set('s', this.state.species());
      if (this.state.displayMode() === 'base') p.set('m', 'base');
      else if (id && this.state.shotsOffered() && this.state.shots() !== SHOTS_BY_DEFAULT.has(id)) p.set('m', this.state.shots() ? 'shot' : 'day');
      if (this.state.displayMode() === 'base' && this.state.baselineWindow() !== 30) p.set('bw', String(this.state.baselineWindow()));
      p.set('g', this.state.gapMode());
      if (this.state.gapMode() === 'A') p.set('w', String(this.state.windowDays()));
      p.set('c', this.state.style());
      if (this.state.indexMax() !== LINK_DEFAULTS.indexMax) p.set('cs', String(this.state.indexMax()));
      p.set('b', this.state.basemap());
      if (this.state.windOn()) p.set('wnd', this.state.windLevel());
      if (this.state.shapesOn()) p.set('sh', '1');
      const occ = this.state.occurrence();
      if (occ !== 'off') p.set('oc', occ);
      if (occ !== 'off' && this.state.shapePeriod() === 'year') p.set('op', 'year');
      if (this.state.vmcOn()) p.set('ph', String(this.state.vmcPick() + 1));
      if (this.state.acsOn()) p.set('ac', String(this.state.acsPick() + 1));
      if (this.state.terminatorOn()) p.set('tn', '1');
      const cmp = this.state.compareId();
      if (cmp) p.set('x', cmp);
      const pin = this.state.comparePin();
      const pinned = pin === null ? null : this.data.frames()[pin];
      if (pinned) p.set('p', stamp(pinned));
      const hash = (this.hash = `#${p.toString()}`);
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
    const views: View[] = ['globe', 'map', 'heights'];
    const view = pick('v', views);
    const legacy = LEGACY_VIEWS[p.get('v') ?? ''];
    const species = pick('s', SPECIES);
    const gaps = pick('g', GAPS);
    const style = pick<CloudStyle>('c', STYLES);
    // The grey planet was removed: its old links open the plain sphere, where colour also comes only from the data
    const base = p.get('b') === 'grey' ? 'none' : pick<Basemap>('b', BASEMAPS);
    const win = Number(p.get('w'));
    if (view) this.state.view.set(view);
    else if (legacy) {
      this.state.view.set('map');
      this.state.focusBox(legacy);
    }
    if (species) this.state.species.set(species);
    // A link that leaves these out keeps the meaning it had when it was made, not today's starting state
    if (location.hash) {
      this.state.gapMode.set(gaps ?? LINK_DEFAULTS.gapMode);
      this.state.style.set(style ?? LINK_DEFAULTS.style);
      this.state.indexMax.set(INDEX_SCALES.find(v => String(v) === p.get('cs')) ?? LINK_DEFAULTS.indexMax);
      this.state.basemap.set(base ?? LINK_DEFAULTS.basemap);
      this.state.terminatorOn.set(p.get('tn') === '1');
    }
    this.state.shapesOn.set(p.get('sh') === '1');
    this.state.shapeMap.set(pick('oc', ['disk', 'wave'] as const) ?? 'off');
    this.state.shapePeriod.set(p.get('op') === 'year' ? 'year' : 'season');
    const photo = p.get('ph');
    this.state.vmcOn.set(photo === '1' || photo === '2');
    this.state.vmcPick.set(photo === '2' ? 1 : 0);
    if (this.state.vmcOn()) this.vmc.openedFromLink();
    const profile = Number(p.get('ac'));
    this.state.acsOn.set(profile >= 1);
    this.state.acsPick.set(profile >= 1 ? profile - 1 : 0);
    if (this.state.acsOn()) this.acs.openedFromLink();
    // A photo or a profile in the link is what to turn to first
    if (this.state.shapesOn() && !this.state.vmcOn() && !this.state.acsOn()) this.twilight.openedFromLink(!hasTime(p.get('t') ?? ''));
    if (p.get('m') === 'base') this.state.displayMode.set('base');
    // m=shot / m=day say which frames where they are not the dataset's own default. A time of day names a single
    // photo, so it does the same for a dataset that opens day by day; elsewhere it must not count as a choice
    const m = p.get('m');
    if (m === 'shot' || (m !== 'day' && hasTime(p.get('t') ?? '') && !SHOTS_BY_DEFAULT.has(p.get('d') ?? ''))) this.state.shotPick.set(true);
    else if (m === 'day') this.state.shotPick.set(false);
    if (p.get('bw') === '10') this.state.baselineWindow.set(10);
    const wnd = pick<WindLevel>('wnd', WIND_LEVELS);
    if (wnd && WIND_LAYER_READY) {
      this.state.windLevel.set(wnd);
      this.state.windOn.set(true);
    }
    if ((WINDOWS as readonly number[]).includes(win)) this.state.windowDays.set(win);
    const date = p.get('t');
    const pin = p.get('p');
    const isDate = (v: string | null): v is string => !!v && /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(v);
    return { dataset: p.get('d'), date: isDate(date) ? date : null, compare: p.get('x'), pin: isDate(pin) ? pin : null };
  }

  /** Start mirroring state into the hash (debounced, replaceState so history is not flooded). */
  track(): void {
    this.enabled.set(true);
  }
}
