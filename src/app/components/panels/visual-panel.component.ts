import { Component, computed, inject, input, output } from '@angular/core';
import { LucideAngularModule, BookOpen, Globe, Layers as LayersIcon, Map as MapIcon } from 'lucide-angular';
import { PopupService, SwitcherComponent, SwitcherOption, ToggleComponent } from '@kmd/design-system';
import { CloudsDataService } from '../../core/services/clouds-data.service';
import { ShapesService } from '../../core/services/shapes.service';
import { TerminatorService } from '../../core/services/terminator.service';
import { VmcService } from '../../core/services/vmc.service';
import { AcsService } from '../../core/services/acs.service';
import { TwilightService } from '../../core/services/twilight.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { InfoTipComponent } from '../info/info-tip.component';
import { BASEMAPS, Basemap, CloudStyle, INDEX_SCALES, isBriefing, Layers, MarsStateService, ShapeClass, ShapePeriod, SPEEDS, STYLES, View } from '../../core/services/mars-state.service';
import { WIND_LAYER_READY, WIND_LEVELS, WindLevel, WindService } from '../../core/services/wind.service';
import { GlossaryComponent } from '../glossary/glossary.component';

let nextId = 0;

/**
 * "Visual": how the data are shown. The view (globe, 2D map, cloud heights), what is drawn on top,
 * colours, planet and playback speed. The heights chart has its own controls, so only what acts there stays.
 */
@Component({
  selector: 'app-visual-panel',
  standalone: true,
  imports: [LucideAngularModule, SwitcherComponent, ToggleComponent, InfoTipComponent],
  templateUrl: './visual-panel.component.html',
  styleUrl: './visual-panel.component.scss'
})
export class VisualPanelComponent {
  readonly i18n = inject(I18nService);
  readonly state = inject(MarsStateService);
  private readonly popup = inject(PopupService);
  private readonly windSvc = inject(WindService);
  private readonly data = inject(CloudsDataService);
  readonly shapes = inject(ShapesService);
  readonly vmc = inject(VmcService);
  readonly acs = inject(AcsService);
  private readonly twilight = inject(TwilightService);

  readonly terminator = inject(TerminatorService);
  /** Why the switch is off here, or what it shows. */
  readonly terminatorHint = computed(() => {
    const t = this.i18n.t().terminator;
    const why = this.terminator.blocked();
    return why ? t.blocked[why] : t.about;
  });

  readonly sheet = input(false);
  /** The view changed (the phone sheet closes to show it). */
  readonly picked = output<void>();
  /** A popup is about to open over the panel: the host closes itself. */
  readonly leave = output<void>();

  readonly icons = { BookOpen };
  readonly uid = `visual-${nextId++}`;
  readonly layerKeys: (keyof Layers)[] = ['clouds', 'caps', 'rovers', 'landers'];
  readonly windReady = WIND_LAYER_READY;
  readonly windStatus = this.windSvc.status;
  readonly windBlocked = this.windSvc.blocked;
  /** Why the switch is off here, or what it shows. */
  readonly windHint = computed(() => {
    const t = this.i18n.t().wind;
    const why = this.windSvc.blocked();
    return why ? t.blocked[why] : t.hint;
  });

  readonly heights = computed(() => this.state.view() === 'heights');

  /** The two opacity sliders; one with nothing of its kind on screen is off. */
  readonly sliders = computed(() => {
    const t = this.i18n.t().opacity;
    // The cloud layer draws, per side of the screen, a data map or a picture; the occurrence map replaces both
    const drawn = this.state.layers().clouds && !this.state.isPoints();
    const occurrence = !!this.shapes.map();
    const main = !!this.data.meta()?.imagery;
    const sides = [main, this.state.compareId() ? !!this.data.compareMeta()?.imagery : main];
    const maps = drawn && (occurrence || sides.includes(false));
    const photos = (drawn && !occurrence && sides.includes(true)) || this.twilight.halves().length > 0;
    return [
      { key: 'maps', label: t.maps, value: this.state.cloudOpacity, off: !maps },
      { key: 'photos', label: t.photos, value: this.state.photoOpacity, off: !photos }
    ];
  });

  readonly viewOptions = computed<SwitcherOption<View>[]>(() => {
    const t = this.i18n.t();
    return [
      { value: 'globe', label: t.visual.views.globe, icon: Globe },
      { value: 'map', label: t.visual.views.map, icon: MapIcon },
      { value: 'heights', label: t.visual.views.heights, icon: LayersIcon }
    ];
  });

  /** The scale choice acts on water ice of a relative-index dataset, shown or compared. */
  readonly showScale = computed(() => {
    if (this.state.isImagery() || this.state.species() !== 'h2o') return false;
    return [this.data.meta(), this.data.compareMeta()].some(m => !m?.imagery && m?.encoding.kind === 'index');
  });

  // Printed with a decimal point in every language, like the legend
  readonly scaleOptions: SwitcherOption<number>[] = INDEX_SCALES.map(v => ({ value: v, label: String(v) }));

  readonly styleOptions = computed<SwitcherOption<CloudStyle>[]>(() => {
    const t = this.i18n.t();
    const dark = isBriefing(this.state.basemap());
    const off = this.state.isPoints();
    return STYLES.map(s => ({ value: s, label: t.styleNames[s], tooltip: off ? t.acs.noLayer : dark && s === 'ice' ? t.styleHintIceDark : t.styleHints[s], disabled: off }));
  });

  readonly basemapOptions = computed<SwitcherOption<Basemap>[]>(() => {
    const t = this.i18n.t();
    return BASEMAPS.map(b => ({ value: b, label: t.basemapNames[b], tooltip: t.basemapHints[b] }));
  });

  readonly speedOptions = computed<SwitcherOption<number>[]>(() =>
    SPEEDS.map(s => ({ value: s, label: `${s}×`, tooltip: `${s} ${this.state.shots() ? this.i18n.t().shots.perSecond : this.i18n.t().daysPerSecond}` }))
  );

  readonly windLevelOptions = computed<SwitcherOption<WindLevel>[]>(() => {
    const w = this.i18n.t().wind;
    return WIND_LEVELS.map(l => ({ value: l, label: w.levels[l], tooltip: w.levelHints[l] }));
  });

  readonly shapeMapOptions = computed<SwitcherOption<'off' | ShapeClass>[]>(() => {
    const t = this.i18n.t().shapes;
    const disabled = this.state.species() !== 'h2o' || this.state.isPoints() || this.state.shots();
    return [
      { value: 'off', label: t.off },
      { value: 'disk', label: t.classes.disk, disabled },
      { value: 'wave', label: t.classes.wave, disabled }
    ];
  });

  readonly periodOptions = computed<SwitcherOption<ShapePeriod>[]>(() => {
    const t = this.i18n.t().shapes.periods;
    return [
      { value: 'season', label: t.season },
      { value: 'year', label: t.year }
    ];
  });

  // A failed download is retried by switching off and on again
  setShapes(on: boolean): void {
    if (on) this.shapes.retry();
    this.state.shapesOn.set(on);
  }

  setVmc(on: boolean): void {
    if (on) this.vmc.retry();
    this.state.vmcOn.set(on);
  }

  setAcs(on: boolean): void {
    if (on) this.acs.retry();
    this.state.acsOn.set(on);
  }

  /** Cloud and polar-cap layers: a dataset of single profiles draws no map. */
  noMap(k: keyof Layers): boolean {
    return this.state.isPoints() && (k === 'clouds' || k === 'caps');
  }

  setTerminator(on: boolean): void {
    if (on) this.terminator.retry();
    this.state.terminatorOn.set(on);
  }

  setShapeMap(v: 'off' | ShapeClass): void {
    if (v !== 'off') {
      this.shapes.retry();
      // The map is drawn as the cloud layer: show that layer
      if (!this.state.layers().clouds) this.state.setLayer('clouds', true);
    }
    this.state.shapeMap.set(v);
  }

  setView(v: View): void {
    // The heights chart also picks the MCS dataset
    if (v === 'heights') void this.state.openHeights();
    else this.state.view.set(v);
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
