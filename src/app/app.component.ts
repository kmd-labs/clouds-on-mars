import { Component, HostListener, afterNextRender, computed, effect, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { LucideAngularModule, Settings, Satellite, Archive, Globe, Mountain, BookOpenText, Layers } from 'lucide-angular';
import {
  BrandComponent,
  ButtonComponent,
  DropdownComponent,
  DropdownOption,
  PopupComponent,
  PopupService,
  SettingsPopupComponent,
  SplashComponent,
  SplashService,
  AboutService,
  ThemeService,
  TooltipComponent,
  TooltipDirective,
  BreakpointService,
  SeoService
} from '@kmd/design-system';
import { I18nService } from './core/i18n/i18n.service';
import { Lang } from './core/i18n/i18n.types';
import { GlobeComponent } from './components/globe/globe.component';
import { HeightsComponent } from './components/heights/heights.component';
import { DockComponent } from './components/dock/dock.component';
import { RegionCardComponent } from './components/region-card/region-card.component';
import { ObjectCardComponent } from './components/object-card/object-card.component';
import { EntryComponent, THEME_KEY } from './components/entry/entry.component';
import { REGIONS, regionName } from './core/constants/regions';
import { DEFAULT_START, View } from './core/services/mars-state.service';
import { UrlStateService } from './core/services/url-state.service';
import { CloudsDataService } from './core/services/clouds-data.service';
import { RoversService } from './core/services/rovers.service';
import { MarsStateService } from './core/services/mars-state.service';

/** Longest the loading screen waits for the first cloud map (slow connections still get in). */
const SPLASH_MAX_MS = 15000;

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    LucideAngularModule,
    BrandComponent,
    ButtonComponent,
    DropdownComponent,
    PopupComponent,
    SplashComponent,
    TooltipComponent,
    TooltipDirective,
    GlobeComponent,
    HeightsComponent,
    DockComponent,
    RegionCardComponent,
    ObjectCardComponent,
    EntryComponent
  ],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss'
})
export class AppComponent {
  readonly i18n = inject(I18nService);
  readonly bp = inject(BreakpointService);
  readonly popup = inject(PopupService);
  readonly about = inject(AboutService);
  readonly splash = inject(SplashService);
  readonly seo = inject(SeoService);
  readonly theme = inject(ThemeService);

  readonly settingsIcon = Settings;
  readonly introIcon = BookOpenText;
  readonly state = inject(MarsStateService);
  private readonly clouds = inject(CloudsDataService);
  private readonly rovers = inject(RoversService);

  constructor() {
    this.seo.update({
      title: 'KMD · Clouds on Mars',
      description: 'Daily global water-ice cloud maps of Mars on an interactive globe'
    });
    void this.start();
    // Keep the loading screen up until the first cloud map is on the globe (not an empty planet),
    // with a status line; never longer than SPLASH_MAX_MS, and an error also lets it go.
    effect(() => {
      const t = this.i18n.t();
      const shown = this.state.shownIndex() >= 0;
      const failed = this.clouds.status() === 'error';
      queueMicrotask(() => {
        if (shown || failed) {
          this.mapReady = true;
          this.splash.setProgress(100);
          this.tryFinishSplash();
        } else {
          const ready = this.clouds.status() === 'ready';
          this.splash.setProgress(ready ? 70 : 30, ready ? t.splashStatus.map : t.splashStatus.data);
        }
      });
    });
    setTimeout(() => {
      this.mapReady = true;
      this.tryFinishSplash();
    }, SPLASH_MAX_MS);
    void this.rovers.load();
    // The globe frames itself above the dock: report the dock height whenever it changes
    afterNextRender(() => {
      const dock = document.querySelector<HTMLElement>('.dock-wrap');
      if (!dock || typeof ResizeObserver === 'undefined') return;
      new ResizeObserver(() => { const inset = Math.max(0, Math.round(innerHeight - dock.getBoundingClientRect().top)); this.state.stageInsetBottom.set(inset); document.documentElement.style.setProperty('--dock-inset', `${inset}px`); }).observe(dock);
    });
    try {
      const saved = localStorage.getItem(THEME_KEY);
      // Dark ("Midnight") is the default look of this app; a saved choice wins
      this.theme.setMode(saved === 'light' ? 'light' : 'dark');
    } catch {
      this.theme.setMode('dark');
    }
  }

  private readonly url = inject(UrlStateService);

  private logoRevealed = false;
  private mapReady = false;

  /** The splash logo has played once; close it as soon as the first map is drawn too. */
  onSplashRevealed(): void {
    this.logoRevealed = true;
    this.tryFinishSplash();
  }

  private tryFinishSplash(): void {
    if (!this.logoRevealed || !this.mapReady) return;
    // One more frame so the freshly uploaded cloud texture is on screen under the fade
    // (with a timer as well: background tabs pause requestAnimationFrame)
    requestAnimationFrame(() => this.splash.finish());
    setTimeout(() => this.splash.finish(), 120);
  }

  private async start(): Promise<void> {
    const fresh = !location.hash;
    // A fresh visit starts at the landing page; a shared link opens the map directly
    if (fresh) this.state.entry.set('intro');
    const wanted = this.url.restore();
    await this.clouds.init();
    const idx = this.clouds.index();
    const has = (d: string | null) => !!d && !!idx?.datasets.some(x => x.id === d);
    // A shared link opens exactly what it names; a fresh visit opens the default start view
    const id = has(wanted.dataset) ? wanted.dataset! : has(DEFAULT_START.dataset) ? DEFAULT_START.dataset : idx?.default;
    const date = wanted.date ?? (id === DEFAULT_START.dataset ? DEFAULT_START.date : null);
    if (id) await this.state.selectDataset(id, date);
    if (fresh && DEFAULT_START.autoplay && this.state.entry() === null) this.state.togglePlay();
    if (wanted.compare && wanted.compare !== id && idx?.datasets.some(d => d.id === wanted.compare)) {
      await this.state.selectCompare(wanted.compare);
    }
    if (wanted.pin) {
      const pinned = this.clouds.indexForDate(this.clouds.meta()!, wanted.pin);
      if (pinned >= 0 && !this.state.compareId()) this.state.pinDate(pinned);
    }
    this.url.track();
  }

  /** Reopen the landing page (introduction and the science). */
  openIntro(): void {
    this.state.playing.set(false);
    this.state.entry.set('intro');
  }

  /** Keyboard: space play/pause, arrows day (shift = week), Home/End, G globe, 1-4 regions. */
  @HostListener('document:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    const el = e.target as HTMLElement | null;
    const tag = el?.tagName;
    // Leave typing, buttons/switches (space/enter activate them) and the timeline's own range input alone
    if (this.state.entry() !== null) return;
    if (e.ctrlKey || e.metaKey || e.altKey || tag === 'INPUT' || tag === 'TEXTAREA' || el?.isContentEditable || this.isPopupOpen()) return;
    const onControl = tag === 'BUTTON' || el?.getAttribute('role') === 'switch' || el?.getAttribute('role') === 'radio';
    switch (e.key) {
      case 'Escape':
        if (!this.state.selected()) return;
        this.state.selected.set(null);
        break;
      case ' ':
        if (onControl) return;
        this.state.togglePlay();
        break;
      case 'ArrowLeft':
      case 'ArrowRight':
        if (onControl) return;
        this.state.step((e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 7 : 1));
        break;
      case 'Home':
        this.state.setFrame(0);
        break;
      case 'End':
        this.state.setFrame(this.state.frameCount() - 1);
        break;
      case 'g':
      case 'G':
        this.state.view.set('globe');
        break;
      case 'h':
      case 'H':
        void this.state.openHeights();
        break;
      case '1':
      case '2':
      case '3':
      case '4':
      case '5':
      case '6':
      case '7':
        this.state.view.set(REGIONS[Number(e.key) - 1].id);
        break;
      default:
        return;
    }
    e.preventDefault();
  }

  openSettings() {
    const t = this.i18n.t();
    this.popup.open({
      id: 'settings',
      title: computed(() => this.i18n.t().settingsTitle),
      component: SettingsPopupComponent,
      componentInputs: {
        themeLabel: t.themeLabel,
        lightLabel: t.themeLight,
        darkLabel: t.themeDark,
        langLabel: t.changeLanguage,
        languages: this.i18n.langs.map(id => ({ id, label: this.i18n.dicts[id].langName })),
        activeLang: this.i18n.lang(),
        onThemeChange: (mode: 'light' | 'dark') => {
          try {
            localStorage.setItem(THEME_KEY, mode);
          } catch {}
        },
        onLangChange: (lang: string) => this.i18n.setLang(lang as Lang)
      },
      size: 'sm',
      actions: [{ label: computed(() => this.i18n.t().close), variant: 'default' }]
    });
  }

  /** The top-right switcher picks the dataset (recent multi-source mixes or the MARCI archive). */
  readonly viewOptions = computed<DropdownOption<string>[]>(() => {
    const t = this.i18n.t();
    const fmt = new Intl.DateTimeFormat(t.htmlLang, { month: 'short', year: 'numeric', timeZone: 'UTC' });
    return (this.clouds.index()?.datasets ?? []).map(d => {
      const from = fmt.format(new Date(d.from));
      const to = fmt.format(new Date(d.to));
      return {
        value: d.id,
        label: t.datasetShort[d.id] ?? d.title,
        shortLabel: t.datasetShort[d.id] ?? d.title,
        description: t.datasetDesc[d.id],
        badge: from === to ? from : `${from} – ${to}`,
        icon: d.group === 'archive' ? Archive : Satellite
      };
    });
  });

  readonly currentViewIcon = computed(
    () => this.viewOptions().find(o => o.value === this.state.datasetId())?.icon ?? Satellite
  );

  /** Globe, one of the regional map views, or the latitude x height chart of MCS profiles. */
  readonly regionOptions = computed<DropdownOption<View>[]>(() => [
    { value: 'globe', label: this.i18n.t().viewGlobe, icon: Globe },
    { value: 'heights', label: this.i18n.t().heights.view, description: this.i18n.t().heights.viewDesc, icon: Layers },
    ...REGIONS.map(r => ({ value: r.id as View, label: regionName(r, this.i18n.lang() === 'pl' ? 'pl' : 'en'), description: r.highlight[this.i18n.lang() === 'pl' ? 'pl' : 'en'], icon: Mountain }))
  ]);

  readonly currentRegionIcon = computed(() => (this.state.view() === 'globe' ? Globe : this.state.view() === 'heights' ? Layers : Mountain));

  /** The view dropdown: the heights chart also picks the MCS dataset; the others just switch the view. */
  setView(v: View): void {
    if (v === 'heights') void this.state.openHeights();
    else this.state.view.set(v);
  }

  readonly isPopupOpen = computed(() => this.popup.config() !== null);
}
