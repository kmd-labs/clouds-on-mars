import { Component, computed, inject, input, output } from '@angular/core';
import { LucideAngularModule, BookOpen, Globe, Layers as LayersIcon, Map as MapIcon, RotateCcw } from 'lucide-angular';
import { PopupService, SwitcherComponent, SwitcherOption, ToggleComponent } from '@kmd/design-system';
import { FOCUS_KEYS, FocusKey } from '../../core/constants/map-places';
import { I18nService } from '../../core/i18n/i18n.service';
import { BASEMAPS, Basemap, CloudStyle, Layers, MarsStateService, SPEEDS, STYLES, View } from '../../core/services/mars-state.service';
import { WIND_LAYER_READY, WIND_LEVELS, WindLevel, WindService } from '../../core/services/wind.service';
import { GlossaryComponent } from '../glossary/glossary.component';

let nextId = 0;

/**
 * "Visual": how the data are shown. The view (globe, 2D map, cloud heights), where to look, what is drawn on top,
 * colours, planet and playback speed. The heights chart has its own controls, so only what acts there stays.
 */
@Component({
  selector: 'app-visual-panel',
  standalone: true,
  imports: [LucideAngularModule, SwitcherComponent, ToggleComponent],
  templateUrl: './visual-panel.component.html',
  styleUrl: './visual-panel.component.scss'
})
export class VisualPanelComponent {
  readonly i18n = inject(I18nService);
  readonly state = inject(MarsStateService);
  private readonly popup = inject(PopupService);
  private readonly windSvc = inject(WindService);

  readonly sheet = input(false);
  /** The view or the focus changed (the phone sheet closes to show it). */
  readonly picked = output<void>();
  /** A popup is about to open over the panel: the host closes itself. */
  readonly leave = output<void>();

  readonly icons = { BookOpen, RotateCcw };
  readonly uid = `visual-${nextId++}`;
  readonly focusKeys = FOCUS_KEYS;
  readonly layerKeys: (keyof Layers)[] = ['clouds', 'caps', 'rovers', 'landers'];
  readonly windReady = WIND_LAYER_READY;
  readonly windStatus = this.windSvc.status;

  readonly heights = computed(() => this.state.view() === 'heights');

  readonly viewOptions = computed<SwitcherOption<View>[]>(() => {
    const t = this.i18n.t();
    return [
      { value: 'globe', label: t.visual.views.globe, icon: Globe },
      { value: 'map', label: t.visual.views.map, icon: MapIcon },
      { value: 'heights', label: t.visual.views.heights, icon: LayersIcon }
    ];
  });

  readonly styleOptions = computed<SwitcherOption<CloudStyle>[]>(() => {
    const t = this.i18n.t();
    return STYLES.map(s => ({ value: s, label: t.styleNames[s], tooltip: t.styleHints[s] }));
  });

  readonly basemapOptions = computed<SwitcherOption<Basemap>[]>(() => {
    const t = this.i18n.t();
    return BASEMAPS.map(b => ({ value: b, label: t.basemapNames[b], tooltip: t.basemapHints[b] }));
  });

  readonly speedOptions = computed<SwitcherOption<number>[]>(() =>
    SPEEDS.map(s => ({ value: s, label: `${s}×`, tooltip: `${s} ${this.i18n.t().daysPerSecond}` }))
  );

  readonly windLevelOptions = computed<SwitcherOption<WindLevel>[]>(() => {
    const w = this.i18n.t().wind;
    return WIND_LEVELS.map(l => ({ value: l, label: w.levels[l], tooltip: w.levelHints[l] }));
  });

  setView(v: View): void {
    // The heights chart also picks the MCS dataset
    if (v === 'heights') void this.state.openHeights();
    else this.state.view.set(v);
    this.picked.emit();
  }

  focus(key: FocusKey): void {
    this.state.focusOn(key);
    this.picked.emit();
  }

  reset(): void {
    this.state.resetView();
    this.picked.emit();
  }

  layerLabel(k: keyof Layers): string {
    const t = this.i18n.t();
    return { clouds: t.layerClouds, caps: t.layerCaps, rovers: t.layerRovers, landers: t.layerLanders }[k];
  }

  layerSwatch(k: keyof Layers): string {
    return { clouds: '#eef2fb', caps: '#f3f5f8', rovers: '#d37400', landers: '#5b6478' }[k];
  }

  setWind(on: boolean): void {
    this.state.windOn.set(on);
    // A failed download is retried by switching the layer off and on again
    if (on && this.windSvc.status() === 'error') void this.windSvc.ensure();
  }

  openGlossary(): void {
    this.leave.emit();
    this.popup.open({
      id: 'glossary',
      title: computed(() => this.i18n.t().glossary),
      component: GlossaryComponent,
      size: 'md',
      actions: [{ label: computed(() => this.i18n.t().close), variant: 'default' }]
    });
  }
}
