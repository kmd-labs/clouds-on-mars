import { Component, HostListener, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { LucideAngularModule, Settings, Satellite, Archive, Globe, Mountain } from 'lucide-angular';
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
import { DockComponent } from './components/dock/dock.component';
import { RegionCardComponent } from './components/region-card/region-card.component';
import { REGIONS } from './core/constants/regions';
import { DEFAULT_START, View } from './core/services/mars-state.service';
import { UrlStateService } from './core/services/url-state.service';
import { CloudsDataService } from './core/services/clouds-data.service';
import { RoversService } from './core/services/rovers.service';
import { MarsStateService } from './core/services/mars-state.service';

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
    DockComponent,
    RegionCardComponent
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
  readonly state = inject(MarsStateService);
  private readonly clouds = inject(CloudsDataService);
  private readonly rovers = inject(RoversService);

  constructor() {
    this.seo.update({
      title: 'KMD · Mars Clouds',
      description: 'Daily global water-ice cloud maps of Mars on an interactive globe'
    });
    void this.start();
    void this.rovers.load();
    try {
      const saved = localStorage.getItem('mars-clouds.theme');
      if (saved === 'dark' || saved === 'light') this.theme.setMode(saved);
    } catch {}
  }

  private readonly url = inject(UrlStateService);

  private async start(): Promise<void> {
    const fresh = !location.hash;
    const wanted = this.url.restore();
    await this.clouds.init();
    const idx = this.clouds.index();
    const has = (d: string | null) => !!d && !!idx?.datasets.some(x => x.id === d);
    // A shared link opens exactly what it names; a fresh visit opens the default start view
    const id = has(wanted.dataset) ? wanted.dataset! : has(DEFAULT_START.dataset) ? DEFAULT_START.dataset : idx?.default;
    const date = wanted.date ?? (id === DEFAULT_START.dataset ? DEFAULT_START.date : null);
    if (id) await this.state.selectDataset(id, date);
    if (fresh && DEFAULT_START.autoplay) this.state.togglePlay();
    if (wanted.compare && wanted.compare !== id && idx?.datasets.some(d => d.id === wanted.compare)) {
      await this.state.selectCompare(wanted.compare);
    }
    this.url.track();
  }

  /** Keyboard: space play/pause, arrows day (shift = week), Home/End, G globe, 1-4 regions. */
  @HostListener('document:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    const el = e.target as HTMLElement | null;
    const tag = el?.tagName;
    // Leave typing, buttons/switches (space/enter activate them) and the timeline's own range input alone
    if (e.ctrlKey || e.metaKey || e.altKey || tag === 'INPUT' || tag === 'TEXTAREA' || el?.isContentEditable || this.isPopupOpen()) return;
    const onControl = tag === 'BUTTON' || el?.getAttribute('role') === 'switch' || el?.getAttribute('role') === 'radio';
    switch (e.key) {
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
      case '1':
      case '2':
      case '3':
      case '4':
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
            localStorage.setItem('mars-clouds.theme', mode);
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

  /** Globe or one of the regional map views. */
  readonly regionOptions = computed<DropdownOption<View>[]>(() => [
    { value: 'globe', label: this.i18n.t().viewGlobe, icon: Globe },
    ...REGIONS.map(r => ({ value: r.id as View, label: r.name, description: r.highlight[this.i18n.lang() === 'pl' ? 'pl' : 'en'], icon: Mountain }))
  ]);

  readonly currentRegionIcon = computed(() => (this.state.view() === 'globe' ? Globe : Mountain));

  readonly isPopupOpen = computed(() => this.popup.config() !== null);
}
