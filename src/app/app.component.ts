import { Component, EffectRef, ElementRef, HostListener, computed, effect, inject, untracked, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { LucideAngularModule, BookOpenText, Database, Globe, Languages, Layers, Map as MapIcon, SlidersHorizontal } from 'lucide-angular';
import {
  ButtonComponent,
  DropdownOption,
  PopupComponent,
  PopupService,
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
// Used inside the @defer block only, so it is a separate download (see map-parts.ts)
import {
  AnalysisPanelComponent,
  BrandComponent,
  DatasetPanelComponent,
  DockComponent,
  DropdownComponent,
  GlobeComponent,
  HeaderMenuComponent,
  HeightsComponent,
  MinimapComponent,
  ObjectCardComponent,
  EventCardComponent,
  ReadoutCardComponent,
  ShareButtonComponent,
  SideWindowsComponent,
  VisualPanelComponent
} from './components/map-parts';
import { EntryComponent } from './components/entry/entry.component';
import { ScreenService } from './core/services/screen.service';
import { MapCodeService } from './core/services/map-code.service';
import { CameraLinkService } from './core/services/camera-link.service';
import { BootService } from './core/services/boot.service';
import { AcsService } from './core/services/acs.service';
import { VmcService } from './core/services/vmc.service';
import { LINK_DEFAULTS } from './core/services/mars-state.service';
import { dayOf, hasTime, shotIndex, utcMs } from './core/utils/shots';
import { UrlStateService } from './core/services/url-state.service';
import { isHowHash } from './core/constants/how-pages';
import { HowRoute } from './components/how/how-route';
import { CloudsDataService } from './core/services/clouds-data.service';
import { RoversService } from './core/services/rovers.service';
import { MarsStateService } from './core/services/mars-state.service';

/** Longest the loading screen waits for the first cloud map (slow connections still get in). */
const SPLASH_MAX_MS = 15000;

/** Run once the browser has a free moment (Safari has no requestIdleCallback). */
const whenIdle = (job: () => void): void => {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(job, { timeout: 1000 });
  else setTimeout(job, 200);
};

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
    ObjectCardComponent,
    EventCardComponent,
    EntryComponent,
    HeaderMenuComponent,
    DatasetPanelComponent,
    AnalysisPanelComponent,
    VisualPanelComponent,
    SideWindowsComponent,
    MinimapComponent,
    ReadoutCardComponent,
    ShareButtonComponent
  ],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss'
})
export class AppComponent {
  readonly i18n = inject(I18nService);
  readonly bp = inject(BreakpointService);
  readonly screen = inject(ScreenService);
  readonly popup = inject(PopupService);
  readonly about = inject(AboutService);
  readonly splash = inject(SplashService);
  readonly seo = inject(SeoService);
  readonly theme = inject(ThemeService);

  readonly introIcon = BookOpenText;
  readonly langIcon = Languages;
  readonly state = inject(MarsStateService);
  readonly vmc = inject(VmcService);
  readonly acs = inject(AcsService);
  private readonly clouds = inject(CloudsDataService);
  private readonly rovers = inject(RoversService);
  readonly mapCode = inject(MapCodeService);
  /** Created here so that a shared link's camera is read before the address is rewritten: the globe arrives later. */
  private readonly camLink = inject(CameraLinkService);
  readonly boot = inject(BootService);

  constructor() {
    this.seo.update({
      title: 'KMD · Clouds on Mars',
      description:
        'Daily maps of water-ice clouds, dust and CO₂ frost conditions on an interactive Mars globe, from MRO MARCI and MCS, Hope EXI, MAVEN IUVS, Mars Global Surveyor, Mars Express and ExoMars Trace Gas Orbiter observations.',
      canonicalUrl: 'https://kmd-labs.github.io/clouds-on-mars/'
    });
    // Created before anything else reads the address: `#how=` opens a subpage of the introduction
    inject(HowRoute);
    void this.start();
    // Loading screen. On a landing visit it waits for the introduction only (image, fonts); a shared link waits
    // until its first cloud map is on the globe. Never longer than SPLASH_MAX_MS, and an error also lets it go.
    this.splashWatch = effect(() => {
      const t = this.i18n.t();
      const intro = this.state.freshStart;
      const failed = this.clouds.status() === 'error' || this.mapCode.failed();
      const done = intro ? this.state.introReady() : this.state.shownIndex() >= 0 || failed;
      queueMicrotask(() => {
        if (this.mapReady) return;
        if (done) {
          this.mapReady = true;
          this.splash.setProgress(100);
          this.tryFinishSplash();
        } else if (intro) {
          this.splash.setProgress(40, t.splashStatus.intro);
        } else {
          const ready = this.clouds.status() === 'ready';
          this.splash.setProgress(ready ? 70 : 30, ready ? t.splashStatus.map : t.splashStatus.data);
        }
      });
    });
    // The first picture (index.html) is the loading screen of this first load; its logo plays once
    this.boot.whenRevealed(() => this.onSplashRevealed());
    // A shared link needs the map's code at once
    if (location.hash && !isHowHash(location.hash)) void this.mapCode.load();
    // The map's code and the starting map load behind the landing page, once the page itself is there
    const introWatch = effect(() => {
      if (!this.state.introReady() || !this.state.freshStart) return;
      introWatch.destroy();
      untracked(() => {
        whenIdle(() => void this.mapCode.load());
        setTimeout(() => void this.state.prepareMap());
      });
    });
    setTimeout(() => {
      this.state.introReady.set(true);
      this.mapReady = true;
      this.tryFinishSplash();
    }, SPLASH_MAX_MS);
    void this.rovers.load();
    // The globe frames itself above the dock: report the dock height whenever it changes (the dock arrives with the map's code)
    effect(onCleanup => {
      const dock = this.dockWrap()?.nativeElement;
      if (!dock || typeof ResizeObserver === 'undefined') return;
      const watch = new ResizeObserver(() => { const inset = Math.max(0, Math.round(innerHeight - dock.getBoundingClientRect().top)); this.state.stageInsetBottom.set(inset); document.documentElement.style.setProperty('--dock-inset', `${inset}px`); });
      watch.observe(dock);
      onCleanup(() => watch.disconnect());
    });
    // This app has one look: dark ("Midnight"). A light choice saved by an older version is ignored.
    this.theme.setMode('dark');
  }

  private readonly url = inject(UrlStateService);
  private readonly globe = viewChild<GlobeComponent>('globeView');
  private readonly dockWrap = viewChild<ElementRef<HTMLElement>>('dockWrap');
  private splashWatch?: EffectRef;
  private logoRevealed = false;
  private mapReady = false;

  /** The splash logo has played once; close it as soon as the first map is drawn too. */
  onSplashRevealed(): void {
    this.logoRevealed = true;
    this.tryFinishSplash();
  }

  private tryFinishSplash(): void {
    if (!this.logoRevealed || !this.mapReady) return;
    // Later loading screens ("Open the map") are driven by the landing page
    this.splashWatch?.destroy();
    this.splashWatch = undefined;
    // One more frame so the freshly uploaded cloud texture is on screen under the fade
    // (with a timer as well: background tabs pause requestAnimationFrame)
    requestAnimationFrame(() => this.splash.finish());
    setTimeout(() => this.splash.finish(), 120);
  }

  private async start(): Promise<void> {
    const fresh = !location.hash || isHowHash(location.hash);
    // A fresh visit starts at the landing page; a shared link opens the map directly
    if (fresh) {
      this.state.freshStart = true;
      this.state.entry.set('intro');
    }
    const wanted = this.url.restore();
    // The starting map is loaded once the landing page is up (state.prepareMap)
    if (fresh) {
      this.url.track();
      return;
    }
    await this.clouds.init();
    const idx = this.clouds.index();
    const has = (d: string | null) => !!d && !!idx?.datasets.some(x => x.id === d);
    // A shared link opens exactly what it names
    const id = has(wanted.dataset) ? wanted.dataset! : has(LINK_DEFAULTS.dataset) ? LINK_DEFAULTS.dataset : idx?.default;
    const date = wanted.date ?? (id === LINK_DEFAULTS.dataset ? LINK_DEFAULTS.date : null);
    if (id) await this.state.selectDataset(id, date);
    if (wanted.compare && id && this.clouds.canCompare(id, wanted.compare)) {
      await this.state.selectCompare(wanted.compare);
    }
    if (wanted.pin) {
      const meta = this.clouds.meta()!;
      let pinned = this.clouds.indexForDate(meta, wanted.pin);
      if (meta.shots && pinned >= 0) pinned = shotIndex(meta.frames, dayOf(wanted.pin), hasTime(wanted.pin) ? utcMs(wanted.pin) : null);
      if (pinned >= 0 && !this.state.compareId()) this.state.pinDate(pinned);
    }
    this.url.track();
  }

  reload(): void {
    location.reload();
  }

  /** Reopen the landing page (introduction and the science). */
  openIntro(): void {
    this.state.playing.set(false);
    this.state.entry.set('intro');
  }

  /** Keyboard: space play/pause, arrows day (shift = week), Home/End, G globe, M 2D map, H cloud heights, 0 default framing. */
  @HostListener('document:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    const el = e.target instanceof HTMLElement ? e.target : null;
    const tag = el?.tagName;
    // Leave typing, buttons/switches (space/enter activate them) and the timeline's own range input alone
    if (this.state.entry() !== null) return;
    if (e.ctrlKey || e.metaKey || e.altKey || tag === 'INPUT' || tag === 'TEXTAREA' || el?.isContentEditable || this.isPopupOpen()) return;
    const onControl = tag === 'BUTTON' || el?.getAttribute('role') === 'switch' || el?.getAttribute('role') === 'radio';
    switch (e.key) {
      case 'Escape':
        // An open header panel takes Escape for itself
        if (this.state.openMenu() || !this.state.selected()) return;
        this.state.selected.set(null);
        break;
      case ' ':
        if (onControl) return;
        this.state.togglePlay();
        break;
      case 'ArrowLeft':
      case 'ArrowRight':
        if (onControl) return;
        if (e.shiftKey) this.state.leap(e.key === 'ArrowLeft' ? -1 : 1);
        else this.state.step(e.key === 'ArrowLeft' ? -1 : 1);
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
      case '0':
        this.globe()?.reframe();
        break;
      case 'm':
      case 'M':
        this.state.view.set('map');
        break;
      case 'h':
      case 'H':
        void this.state.openHeights();
        break;
      default:
        return;
    }
    e.preventDefault();
  }

  /** The language pill (top left): EN / PL, each with its own name in the menu. */
  readonly langOptions: DropdownOption<Lang>[] = this.i18n.langs.map(id => ({ value: id, label: this.i18n.dicts[id].langName, shortLabel: id.toUpperCase() }));

  readonly menuIcons = { dataset: Database, analysis: SlidersHorizontal, views: { globe: Globe, map: MapIcon, heights: Layers } };

  readonly datasetName = computed(() => {
    const id = this.state.datasetId();
    return id ? (this.i18n.t().datasetShort[id] ?? id) : '';
  });

  /** "H₂O ice · Day by day" (the gap filling takes the place of "Day by day" when one is on: "H₂O ice · Model"). */
  readonly analysisSummary = computed(() => {
    const m = this.i18n.t().mode;
    if (this.state.isImagery()) return `${this.i18n.t().panel.pictures[this.state.datasetId() ?? '']?.short ?? ''} · ${this.state.shots() ? m.short.shot : m.short.day}`;
    const base = this.state.baselineOn();
    const gap = this.state.gap();
    const window = this.state.baselineWindow() === 10 ? m.baselineWindows.w10 : m.baselineWindows.w30;
    // A gap filling says more than "Day by day" (it only applies to single days), and the pill has room for one of them
    const mode = base ? `${m.short.base} (${window})` : this.state.shots() ? m.short.shot : gap !== 'raw' ? this.i18n.t().gapNames[gap] : m.short.day;
    return [m.layerShort[this.state.species()], mode].join(' · ');
  });

  /** Full wording for the Analysis pill's tooltip. */
  readonly analysisDetail = computed(() => {
    const t = this.i18n.t();
    const analysis = t.displayModeNames[this.state.analysisMode()];
    const gaps = this.state.baselineOn() || this.state.shots() || this.state.isImagery() ? '—' : t.gapNames[this.state.gapMode()];
    const layer = this.state.isImagery() ? (t.panel.pictures[this.state.datasetId() ?? '']?.title ?? '') : t.speciesNames[this.state.species()];
    return `${t.mode.layer}: ${layer} · ${t.mode.analysis}: ${analysis} · ${t.mode.gaps}: ${gaps}`;
  });

  readonly isPopupOpen = computed(() => this.popup.config() !== null);
}
