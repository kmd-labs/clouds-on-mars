import { Component, ElementRef, computed, effect, inject, viewChild } from '@angular/core';
import { BreakpointService } from '@kmd/design-system';
import { I18nService } from '../../core/i18n/i18n.service';
import { GlobeViewService } from '../../core/services/globe-view.service';
import { MarsStateService } from '../../core/services/mars-state.service';
import { RoversService } from '../../core/services/rovers.service';
import { ShapesService } from '../../core/services/shapes.service';
import { TwilightService } from '../../core/services/twilight.service';
import { nightMap } from '../../core/utils/terminator';
import { VMC_DIR, VmcService } from '../../core/services/vmc.service';
import { FoldWindowComponent } from '../fold-window/fold-window.component';

const LEFT = 16;
const MAX_W = 290;
const MIN_W = 200;
/** Space to the planet and to the dock. */
const GAP = 12;
const HEAD_H = 25;
/** Lowest edge of the header pills. */
const HEADER_BOTTOM = 72;

/**
 * "Where you look": the whole planet flat, with a crosshair at the centre of the globe view, the day's photo and
 * detected shapes, and the rovers. Only beside the globe, and only where the window leaves room for it.
 * Pictures use map units: x = longitude + 180, y = 90 - latitude.
 */
@Component({
  selector: 'app-minimap',
  standalone: true,
  imports: [FoldWindowComponent],
  templateUrl: './minimap.component.html',
  styleUrl: './minimap.component.scss'
})
export class MinimapComponent {
  readonly i18n = inject(I18nService);
  private readonly bp = inject(BreakpointService);
  private readonly state = inject(MarsStateService);
  private readonly globe = inject(GlobeViewService);
  private readonly vmc = inject(VmcService);
  private readonly shapes = inject(ShapesService);
  private readonly twilight = inject(TwilightService);
  private readonly roversSvc = inject(RoversService);


  private readonly cross = viewChild<ElementRef<HTMLElement>>('cross');
  private readonly night = viewChild<ElementRef<SVGGElement>>('night');

  readonly meridians = [30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];
  readonly parallels = [30, 60, 90, 120, 150];

  /** Width and top edge, or null where there is no room: it must not cover the planet, the header or the dock. */
  readonly place = computed(() => {
    const disc = this.globe.home();
    if (!disc || this.state.view() !== 'globe' || this.state.entry() !== null || this.bp.mobile() || this.bp.mobileLandscape()) return null;
    // An object's card opens over this corner
    if (this.state.selected()) return null;
    const width = Math.min(MAX_W, Math.floor(disc.cx - disc.r - LEFT - GAP));
    const top = Math.round(disc.height - this.state.stageInsetBottom() - GAP - HEAD_H - width / 2);
    return width >= MIN_W && top >= HEADER_BOTTOM ? { width, top } : null;
  });

  /** The VMC dataset's photo where it lies; a box over the ±180° line is drawn on both sides. */
  readonly photo = computed(() => {
    const image = this.vmc.isDataset() ? this.vmc.current() : null;
    if (!image) return null;
    const { west, east, north, south } = image.map.extent;
    const width = east > west ? east - west : east - west + 360;
    const x = west + 180;
    return { href: VMC_DIR + image.map.file, width, y: 90 - north, height: north - south, xs: x + width > 360 ? [x, x - 360] : [x] };
  });

  /** The shown day's detections and listed twilight clouds (in a split screen: the current side's). */
  readonly detections = computed(() =>
    [...(this.shapes.halves()[0]?.list ?? []), ...(this.twilight.halves().find(h => h.side !== 'right')?.day.marks ?? [])].map(([type, lat, lon]) => ({ type, x: ((((lon + 180) % 360) + 360) % 360), y: 90 - lat }))
  );

  readonly rovers = computed(() =>
    this.state.layers().rovers ? this.roversSvc.rovers().map(r => ({ id: r.id, x: r.lon + 180, y: 90 - r.lat })) : []
  );

  constructor() {
    // Turning the globe moves one element: no change detection
    effect(onCleanup => {
      const el = this.cross()?.nativeElement;
      if (!el) return;
      const [v, h] = [el.children[0], el.children[1]] as HTMLElement[];
      onCleanup(
        this.globe.watch((lat, lon) => {
          v.style.transform = `translateX(${((lon + 180) / 3.6).toFixed(2)}%)`;
          h.style.transform = `translateY(${((90 - lat) / 1.8).toFixed(2)}%)`;
        })
      );
    });

    // The night side at the picture's moment glides together with the globe's
    effect(onCleanup => {
      const g = this.night()?.nativeElement;
      if (!g) return;
      const [day, night, line, mark] = Array.from(g.children);
      onCleanup(
        this.globe.watchSun((lat, lon, on) => {
          g.setAttribute('display', on > 0 ? 'inline' : 'none');
          if (!on) return;
          g.style.opacity = String(on);
          const n = nightMap({ lat, lon });
          day.setAttribute('d', n.day);
          night.setAttribute('d', n.night);
          line.setAttribute('d', n.line);
          mark.setAttribute('transform', `translate(${n.sun.x.toFixed(2)} ${n.sun.y.toFixed(2)})`);
        })
      );
    });
  }
}
