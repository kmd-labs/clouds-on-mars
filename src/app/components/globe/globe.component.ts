/*
 * Atmosphere rim shading adapted from Seismoscope-View (MIT), https://github.com/loopfreeltd/Seismoscope-View
 * Copyright (c) 2026 Seismoscope Contributors. Permission is hereby granted, free of charge, to any person
 * obtaining a copy of this software, subject to the MIT License (see the design-system README).
 *
 * Basemap: HRSC/MOLA blended hillshade, USGS Astrogeology (public domain).
 * Briefing planets' contours: MOLA MEGDR gridded topography, 4 px/degree, NASA PDS (Smith et al. 2001, doi:10.1029/2000JE001364).
 * Clouds: MRO MARCI water-ice optical depth, MSSS/SSI (Wolff et al. 2019, Icarus 332, 24-49).
 * Wind streaks: OpenMARS reanalysis (Holmes et al. 2020; doi:10.21954/ou.rd.24573205.v3, CC BY 4.0), the same season in Mars Year 33:
 * a model, not measured on the shown day.
 */
import { DayPlayer } from './day-player';
import { FollowCamera, FollowSubject } from './follow-camera';
import { TapPick } from './tap-pick';
import { CameraLinkService, LinkCamera } from '../../core/services/camera-link.service';
import { ReadoutService } from '../../core/services/readout.service';
import {
  AfterViewInit,
  Component,
  computed,
  ElementRef,
  NgZone,
  OnDestroy,
  ViewChild,
  effect,
  inject,
  untracked,
  DestroyRef
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { MapControls } from 'three/examples/jsm/controls/MapControls.js';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { FEATURES, MapBox, WORLD } from '../../core/constants/map-places';
import { ThemeService } from '@kmd/design-system/services/theme.service';
import { isAtMost } from '@kmd/design-system/utils/breakpoints';
import { CloudsDataService } from '../../core/services/clouds-data.service';
import { MarsStateService } from '../../core/services/mars-state.service';
import { RoversService } from '../../core/services/rovers.service';
import { WindLevel, WindService } from '../../core/services/wind.service';
import { WindLayer } from './wind.layer';
import { ShapesLayer } from './shapes.layer';
import { TwilightLayer } from './twilight.layer';
import { TwilightService } from '../../core/services/twilight.service';
import { VmcLayer, photoUniforms } from './vmc.layer';
import { VmcImage, VmcService } from '../../core/services/vmc.service';
import { AcsService, acsDate } from '../../core/services/acs.service';
import { ScreenService } from '../../core/services/screen.service';
import { AcsProfile } from '../../core/models/profiles.model';
import { SideWindowsService } from '../../core/services/side-windows.service';
import { TerminatorService } from '../../core/services/terminator.service';
import { TERMINATOR_GLSL, TerminatorLayer, terminatorUniforms } from './terminator.layer';
import { GlobeViewService } from '../../core/services/globe-view.service';
import { OCC_H, OCC_MAX, OCC_NO_DATA, OCC_W, ShapesService } from '../../core/services/shapes.service';
import { displayFont } from '../../core/utils/fonts';
import { I18nService } from '../../core/i18n/i18n.service';
import { LANDERS } from '../../core/constants/landers';
import { EVENTS } from '../../core/constants/events';
import { EventsService } from '../../core/services/events.service';
import { FLAGS, OBJECT_FLAGS } from '../../core/constants/flags';
import { Basemap, DEFAULT_START, isBriefing, STYLES } from '../../core/services/mars-state.service';

interface Marker {
  el: HTMLElement;
  pos: THREE.Vector3;
  /** Position on the 2D map (x = lon, y = lat). */
  flat: THREE.Vector3;
  kind: MarkerKind;
  /** Object id (rovers, landers) for label priority. */
  id: string;
  /** Label size in CSS px, measured once it is in the layout. */
  w: number;
  h: number;
}

type MarkerKind = 'rover' | 'lander' | 'profile' | 'event';

type Box = [number, number, number, number]; // left, top, right, bottom
const hits = (a: Box, b: Box) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

/**
 * A marker is a pin: a base on the ground, a vertical stem and the name flying from its top, to the right or the
 * left. Stem heights in CSS px, tried in this order; a negative one hangs below the base (last resort).
 */
const STEMS = [20, 40, -14];

/** Landmarks that name an area are set widely spaced over it; the rest are summits, marked at their point. */
const AREA_NAME = /Planitia|Planum|Terra|Syrtis|Valles|Labyrinthus|Fossae|Sulci/;

/** Kilometres per degree on Mars, and the closest 2D map zoom (degrees per CSS px). */
const KM_PER_DEG = 59.2;
const MAP_MIN_UPP = 0.04;

const DEG = Math.PI / 180;
/** Box blur of a global equirectangular grid, `r` cells each way (wraps east-west). */
function blurGrid(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    for (let k = -r; k <= r; k++) sum += src[row + ((k + w) % w)];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = sum / (2 * r + 1);
      sum += src[row + ((x + r + 1) % w)] - src[row + ((x - r + w) % w)];
    }
  }
  for (let x = 0; x < w; x++) {
    const at = (y: number) => tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    let sum = 0;
    for (let k = -r; k <= r; k++) sum += at(k);
    for (let y = 0; y < h; y++) {
      out[y * w + x] = sum / (2 * r + 1);
      sum += at(y + r + 1) - at(y - r);
    }
  }
  return out;
}
/** Hillshade of the elevation grid (km), light from the north-west, slopes drawn eight times steeper. */
function hillshade(km: Float32Array, w: number, h: number): Float32Array {
  const out = new Float32Array(km.length);
  const gain = 8 / (2 * (KM_PER_DEG / 4)); // central difference over two 0.25° samples
  for (let y = 0; y < h; y++) {
    // Meridians close towards the poles: step further in longitude for the same distance
    const step = Math.round(1 / Math.max(0.15, Math.cos((90 - (y + 0.5) / 4) * DEG)));
    for (let x = 0; x < w; x++) {
      const nx = -(km[y * w + ((x + step) % w)] - km[y * w + ((x - step + w) % w)]) * gain;
      const ny = (km[Math.min(h - 1, y + 1) * w + x] - km[Math.max(0, y - 1) * w + x]) * gain;
      out[y * w + x] = Math.max(0, (nx * -0.62 + ny * 0.5 + 0.6) / Math.hypot(nx, ny, 1));
    }
  }
  return out;
}

/** Every dataset shares the 0.5° grid written by scripts/lib/grid.mjs. */
const GRID_W = 720;
const GRID_H = 360;
/** The planet shader's number for each style (uBase). */
const BASEMAP_ID: Record<Basemap, number> = { red: 0, contrast: 1, topo: 2, briefing: 3, 'briefing-mars': 4, none: 5 };

@Component({
  selector: 'app-globe',
  standalone: true,
  imports: [DecimalPipe],
  templateUrl: './globe.component.html',
  styleUrl: './globe.component.scss'
})
export class GlobeComponent implements AfterViewInit, OnDestroy {
  @ViewChild('canvasRef', { static: true }) canvasRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('markersRef', { static: true }) markersRef!: ElementRef<HTMLDivElement>;
  @ViewChild('overlayRef', { static: true }) overlayRef!: ElementRef<SVGSVGElement>;
  @ViewChild('shapesRef', { static: true }) shapesRef!: ElementRef<SVGSVGElement>;

  private readonly ngZone = inject(NgZone);
  private readonly theme = inject(ThemeService);
  private readonly data = inject(CloudsDataService);
  private readonly state = inject(MarsStateService);
  private readonly roversSvc = inject(RoversService);
  private readonly events = inject(EventsService);
  private readonly i18n = inject(I18nService);
  private readonly windSvc = inject(WindService);
  private readonly shapes = inject(ShapesService);
  private readonly vmc = inject(VmcService);
  private readonly acs = inject(AcsService);
  private readonly screen = inject(ScreenService);
  private readonly column = inject(SideWindowsService);
  private handledProfileTurn = 0;
  private readonly globeView = inject(GlobeViewService);
  /** A tap reads the value at that place (tap-pick.ts). */
  private readonly readout = inject(ReadoutService);
  private tapPick?: TapPick;
  /** The camera a shared link names; while it holds, no turns of the globe's own. */
  private readonly camLink = inject(CameraLinkService);

  /** The VMC photo on the surface; off (and nothing downloaded) until the photos are switched on. */
  private readonly photo = photoUniforms();
  private vmcLayer?: VmcLayer;
  private readonly twilight = inject(TwilightService);
  private twilightLayer?: TwilightLayer;
  private handledTwilightTurn = 0;
  private handledTurn = 0;
  private readonly terminator = inject(TerminatorService);
  /** The day-night boundary; the layer is built the first time it is wanted. */
  private readonly term = terminatorUniforms();
  private termLayer?: TerminatorLayer;

  private readonly R = 10;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private controls!: OrbitControls;
  private marsMat?: THREE.ShaderMaterial;
  private cloudMat?: THREE.ShaderMaterial;
  /** The "Opacity" sliders, shared by every material that draws cloud maps or pictures. */
  private readonly opacity = { uDataOpacity: { value: 1 }, uPhotoOpacity: { value: 1 } };
  private atmoMat?: THREE.ShaderMaterial;
  private stars?: THREE.Points;
  private readonly disposables: { dispose(): void }[] = [];
  /** Pending requestAnimationFrame id (0 = the loop is idle: nothing changes, nothing is drawn). */
  private animId = 0;
  /** Timestamp of the previous drawn frame (0 after an idle spell, so the first frame back has a normal dt). */
  private lastTime = 0;
  /** Something changed during (or since) the last frame, so the loop must draw once more. */
  private dirty = false;
  private resolveFirstFrame: () => void = () => undefined;
  /** Resolves when the first cloud map is on screen (or after a timeout): the cue to upgrade textures. */
  private readonly firstFrame = new Promise<void>(resolve => {
    this.resolveFirstFrame = resolve;
    setTimeout(resolve, 10000);
  });
  private readonly basemapTex: Partial<Record<'relief' | 'topo', THREE.Texture>> = {};

  /** Real seconds since the previous frame (not capped like the animation dt): drives playback and the crossfades. */
  private clockDt = 1 / 60;
  /** Playback, a crossfade or a download is under way: keep drawing. */
  private dayBusy = false;
  /** The composed days on screen, the playback clock and the blending between days. */
  private player?: DayPlayer;
  /** Weights of the days on screen, shared by the surface (caps) and cloud shaders. */
  private readonly dayWeights = new THREE.Vector4(1, 0, 0, 0);

  private trackGroup = new THREE.Group();
  /** Rover traverses on the 2D map. */
  private readonly mapTrackGroup = new THREE.Group();
  /** Globe meshes (planet, clouds, atmosphere, tracks) vs the flat 2D map (same materials). */
  private readonly globeGroup = new THREE.Group();
  private readonly mapGroup = new THREE.Group();
  private orthoCam!: THREE.OrthographicCamera;
  private mapControls!: MapControls;
  /** The 2D map is on screen. */
  private mapOn = false;
  /** The area the 2D map was last asked to frame, and whether the user has panned or zoomed since. */
  private mapBox: MapBox = WORLD;
  private mapMoved = false;
  /** Canvas width the orthographic frustum was built for. */
  private mapW = 0;
  private mapTween: { from: { x: number; y: number; upp: number }; to: { x: number; y: number; upp: number }; t: number } | null = null;
  private overlayKey = '';
  private readonly mapSun = new THREE.Vector3(-0.35, 0.45, 0.82).normalize();
  /** Screen boxes of the marker labels and dots, which landmark labels keep clear of. */
  private markerBoxes: Box[] = [];
  /** Screen boxes of the landmark names on the 2D map. */
  private featureBoxes: Box[] = [];
  private shapesLayer?: ShapesLayer;
  private occTex?: THREE.DataTexture;
  private handledFocus = 0;
  private markers: Marker[] = [];
  private flight: { from: THREE.Vector3; to: THREE.Vector3; t: number } | null = null;
  /** "Follow photo": the camera going to where the picture on screen was taken (follow-camera.ts). */
  private readonly follow = new FollowCamera();
  /** Fingers or mouse buttons down on the stage, and where the first one went down. */
  private readonly touching = new Map<number, { x: number; y: number }>();

  private readonly sunDir = new THREE.Vector3(0.68, 0.34, 0.65).normalize();
  private readonly tmpV = new THREE.Vector3();
  private readonly tmpN = new THREE.Vector3();
  private readonly camDir = new THREE.Vector3();
  private readonly onResize = () => this.handleResize();

  // ---- split-screen comparison (template)
  readonly compareOn = computed(() => (!!this.data.compareMeta() || this.state.comparePin() !== null) && !this.shapes.map());
  /** Pinned-day comparison (same dataset on both sides) rather than another dataset. */
  readonly pinMode = computed(() => this.state.comparePin() !== null);
  readonly splitPct = computed(() => this.state.split() * 100);
  /** "5 Jul 2021 · Ls 120.4°" for a frame of the current dataset. */
  private dayLabel(index: number | null): string {
    const f = index === null ? null : this.data.frames()[index];
    if (!f) return '';
    const date = new Intl.DateTimeFormat(this.i18n.t().htmlLang, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(f.date));
    // A single photo is told apart by its time
    return this.state.shots() ? `${date}, ${f.date.slice(11, 16)} UTC` : `${date} · Ls ${f.ls.toFixed(0)}°`;
  }
  readonly leftName = computed(() => {
    if (this.pinMode()) return this.dayLabel(this.state.frameIndex());
    const id = this.state.datasetId();
    const name = id ? (this.i18n.t().datasetShort[id] ?? id) : '';
    const f = this.data.frames()[this.state.frameIndex()];
    return this.state.shots() && f ? `${name} · ${f.date.slice(11, 16)} UTC` : name;
  });
  readonly rightName = computed(() => {
    if (this.pinMode()) return `${this.i18n.t().comparePinned} ${this.dayLabel(this.state.comparePin())}`;
    const id = this.data.compareMeta()?.id;
    const name = id ? (this.i18n.t().datasetShort[id] ?? id) : '';
    // Beside a single photo the other dataset shows its map of the whole day
    return this.state.shots() && id ? `${name} · ${this.i18n.t().shots.wholeDay}` : name;
  });
  readonly pinPrevOk = computed(() => (this.state.comparePin() ?? 0) > 0);
  readonly pinNextOk = computed(() => (this.state.comparePin() ?? 0) < this.state.frameCount() - 1);
  readonly pinLabels = computed(() => {
    const t = this.i18n.t();
    return this.state.shots() ? { prev: t.shots.pinPrevious, next: t.shots.pinNext } : { prev: t.comparePinPrev, next: t.comparePinNext };
  });

  stepPin(delta: number, e: Event): void {
    this.state.stepPin(delta);
    e.stopPropagation();
  }

  /** Drag the divider (pointer capture keeps it smooth outside the handle). */
  startSplitDrag(e: PointerEvent): void {
    const host = (e.currentTarget as HTMLElement).parentElement!;
    const handle = e.currentTarget as HTMLElement;
    handle.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const r = host.getBoundingClientRect();
      this.state.split.set(Math.max(0.05, Math.min(0.95, (ev.clientX - r.left) / r.width)));
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    e.preventDefault();
    e.stopPropagation();
  }

  /** Keyboard: arrows move the divider by 2%. */
  nudgeSplit(e: KeyboardEvent): void {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    this.state.split.update(v => Math.max(0.05, Math.min(0.95, v + (e.key === 'ArrowLeft' ? -0.02 : 0.02))));
    e.preventDefault();
    e.stopPropagation();
  }

  // ---- modelled wind streaks (loaded the first time the layer is switched on)
  private wind?: WindLayer;
  private windU = new Float32Array(0);
  private windV = new Float32Array(0);
  private windKey = '';
  /** What the layer should show, written by the effect and read by syncWind (also from setView). */
  private windWant = { on: false, level: 'cld' as WindLevel };
  /** The playback clock's place between frames (null while paused): the wind glides with it. */
  private windAt: number | null = null;
  private motionMq?: MediaQueryList;
  private readonly onMotion = () => {
    this.wind?.setReduced(!!this.motionMq?.matches);
    this.requestRender();
  };
  /** Labels are measured in the display face: measure them again when a font arrives. */
  private readonly onFonts = () => {
    for (const m of this.markers) m.w = 0;
    this.overlayKey = '';
    this.requestRender();
  };
  /** A hidden tab draws nothing and the streaks must not keep the loop alive; wake it when it is back. */
  private readonly onVisibility = () => {
    if (document.hidden) return;
    this.lastTime = 0;
    this.requestRender();
  };

  constructor() {
    // A new or closed pin is drawn with the next frame
    effect(() => {
      this.readout.point();
      this.requestRender();
    });

    effect(() => {
      const dark = this.theme.isDark();
      if (this.scene) this.scene.background = new THREE.Color(this.theme.getTokenColor('globe-bg', '#f5f7fb'));
      if (this.stars) this.stars.visible = dark;
      this.requestRender();
    });

    // The divider and playback are drawn by the loop: wake it when either changes
    effect(() => {
      this.state.split();
      this.state.playing();
      this.requestRender();
    });

    // Anything the picture of the day depends on: the next frame picks it up (day-player.ts)
    effect(() => {
      this.state.frameIndex();
      this.state.gapMode();
      this.state.windowDays();
      this.state.species();
      this.state.baselineOn();
      this.state.baselineWindow();
      this.state.reloadNonce();
      this.state.comparePin();
      this.state.indexMax();
      this.state.speed();
      this.data.meta();
      this.data.status();
      this.data.compareMeta();
      this.requestRender();
    });

    effect(() => this.applyLook());
    effect(() => this.applyOpacity());

    // The occurrence map takes the cloud layer's place as soon as its file is there
    effect(() => this.applyShapeMap());

    // The day's outlines are redrawn with the next frame
    effect(() => {
      this.shapes.halves();
      this.shapes.outlinesOn();
      this.twilight.halves();
      this.i18n.t();
      this.requestRender();
    });

    effect(() => this.applyPhoto());

    // A new picture to follow, or the switch: the next frame picks it up
    effect(() => {
      this.state.follow();
      this.state.followNonce();
      this.state.shownIndex();
      this.vmc.current();
      this.acs.current();
      this.requestRender();
    });

    effect(() => this.applyTerminator());

    effect(() => this.applyTwilight());

    effect(() => {
      this.twilight.turnRequest();
      if (this.renderer) this.ngZone.runOutsideAngular(() => this.applyTwilightTurn());
    });

    // The windows take a side of the 2D map: frame the map beside them
    effect(() => {
      this.vmc.on();
      this.acs.on();
      setTimeout(() => this.renderer && this.ngZone.runOutsideAngular(() => this.handleResize()));
    });

    effect(() => {
      this.vmc.turnRequest();
      if (this.renderer) this.ngZone.runOutsideAngular(() => this.applyTurn());
    });

    effect(() => {
      this.acs.turnRequest();
      if (this.renderer) this.ngZone.runOutsideAngular(() => this.applyProfileTurn());
    });

    // The shown day's profile is bright, the others faint
    effect(() => {
      this.acs.current();
      this.acs.today();
      this.markProfiles();
    });

    effect(() => {
      this.state.layers();
      this.state.selected();
      this.overlayKey = '';
      if (this.renderer) this.applyOverlays();
    });

    inject(DestroyRef).onDestroy(this.state.onPlayPosition(p => (this.windAt = p)));

    effect(() => {
      const view = this.state.view();
      const status = this.windSvc.status();
      this.windWant = { on: this.state.windOn() && view !== 'heights' && !this.windSvc.blocked(), level: this.state.windLevel() };
      // Another day, or its file has arrived
      this.state.frame();
      this.windSvc.arrived();
      this.theme.isDark();
      // Load the model the first time it is wanted (outside the effect, which must not write signals)
      if (this.state.windOn() && status === 'idle') queueMicrotask(() => void this.windSvc.ensure());
      if (this.renderer) this.syncWind();
    });

    // Re-frame the globe / map above the dock when its height changes
    effect(() => {
      this.state.stageInsetBottom();
      if (this.renderer) this.ngZone.runOutsideAngular(() => this.handleResize());
    });

    effect(() => {
      const f = this.state.flyRequest();
      if (!f || !this.renderer) return;
      this.ngZone.runOutsideAngular(() => {
        if (this.mapOn) this.panMap(f.lat, f.lon, f.altitude * 0.05);
        else this.flyTo(f.lat, f.lon, f.altitude);
      });
    });

    effect(() => {
      this.state.focusRequest();
      if (this.renderer) this.ngZone.runOutsideAngular(() => this.applyFocus());
    });

    effect(() => {
      const view = this.state.view();
      if (this.renderer) this.ngZone.runOutsideAngular(() => this.setView(view));
    });

    // Places of the events of the shown day, and of the open card
    effect(() => {
      this.events.places();
      this.events.card();
      this.markEvents();
    });

    effect(() => {
      const rovers = this.roversSvc.rovers();
      this.i18n.t();
      this.acs.available();
      if (this.renderer) untracked(() => this.buildMarkers(rovers));
    });
  }

  ngAfterViewInit(): void {
    this.ngZone.runOutsideAngular(() => {
      this.initScene();
      window.addEventListener('resize', this.onResize);
      document.fonts?.addEventListener('loadingdone', this.onFonts);
      document.addEventListener('visibilitychange', this.onVisibility);
      this.syncWind();
      // Settings and a view restored from the URL were set before the scene existed
      this.applyLook();
      this.applyOverlays();
      this.applyShapeMap();
      this.applyPhoto();
      this.applyTerminator();
      if (this.state.view() !== 'globe') this.setView(this.state.view());
      this.applyFocus();
      this.applyTurn();
      this.applyProfileTurn();
      this.applyLinkCamera();
      this.camLink.read = () => this.linkCamera();
      this.animate(0);
    });
    this.buildMarkers(this.roversSvc.rovers());
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.animId);
    this.animId = 0;
    window.removeEventListener('resize', this.onResize);
    document.fonts?.removeEventListener('loadingdone', this.onFonts);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.motionMq?.removeEventListener('change', this.onMotion);
    this.controls?.dispose();
    this.disposables.forEach(d => d.dispose());
    this.player?.dispose();
    this.tapPick?.dispose();
    this.camLink.read = () => null;
    this.readout.close();
    this.vmcLayer?.dispose();
    this.termLayer?.dispose();
    this.twilightLayer?.dispose();
    this.renderer?.dispose();
  }

  /**
   * Push the look settings (layers, colours, species, planet) into the materials. Runs from an effect and
   * once more after the scene is built, since settings restored from the URL arrive before the materials.
   */
  private applyLook(): void {
    const layers = this.state.layers();
    const style = this.state.style();
    const species = this.state.species();
    const basemap = this.state.basemap();
    this.theme.isDark(); // the plain sphere's colour follows the theme
    if (this.cloudMat) {
      this.cloudMat.uniforms['uShowClouds'].value = layers.clouds ? 1 : 0;
      this.cloudMat.uniforms['uSpecies'].value = ['h2o', 'co2', 'dust'].indexOf(species);
      this.cloudMat.uniforms['uPalette'].value = STYLES.indexOf(style);
      this.cloudMat.uniforms['uDark'].value = isBriefing(basemap) ? 1 : 0;
      this.cloudMat.uniforms['uOxide'].value = basemap === 'briefing-mars' ? 1 : 0;
    }
    if (this.atmoMat) {
      this.atmoMat.uniforms['uCool'].value = basemap === 'briefing' ? 1 : 0;
      this.atmoMat.uniforms['uOxide'].value = basemap === 'briefing-mars' ? 1 : 0;
    }
    if (this.marsMat) {
      this.marsMat.uniforms['uShowCaps'].value = layers.caps ? 1 : 0;
      this.marsMat.uniforms['uBase'].value = BASEMAP_ID[basemap];
      this.marsMat.uniforms['uPlain'].value.set(this.theme.getTokenColor('surface-muted-strong', '#888888'));
      // 'Nothing' downloads no texture, the briefing styles only their elevation grid. Otherwise 2048 px first (fast, drawn with the first frame); the 4096 px
      // version replaces it once the first map is up
      if (basemap !== 'none' && !isBriefing(basemap) && !this.reliefRequested) {
        this.reliefRequested = true;
        this.loadBasemap('relief');
      }
      if (basemap === 'topo') this.loadTopo();
      if (isBriefing(basemap)) void this.loadElevation();
    }
    // Profile markers follow their own switch: they are only built while it is on
    for (const m of this.markers) if (m.kind === 'rover' || m.kind === 'lander') m.el.hidden = !layers[m.kind === 'rover' ? 'rovers' : 'landers'];
    this.requestRender();
  }

  /** Only uniforms change, so dragging a slider costs one render per step. */
  private applyOpacity(): void {
    this.opacity.uDataOpacity.value = this.state.cloudOpacity() / 100;
    this.opacity.uPhotoOpacity.value = this.state.photoOpacity() / 100;
    this.requestRender();
  }

  /** Fill the occurrence texture (or switch the map off): x = share / top of the scale, premultiplied by validity. */
  private applyShapeMap(): void {
    const map = this.shapes.map();
    const uniforms = this.cloudMat?.uniforms;
    if (!uniforms) return;
    uniforms['uOccOn'].value = map ? 1 : 0;
    if (map) {
      if (!this.occTex) {
        this.occTex = new THREE.DataTexture(new Uint8Array(OCC_W * OCC_H * 4), OCC_W, OCC_H, THREE.RGBAFormat);
        this.occTex.wrapS = THREE.RepeatWrapping;
        this.occTex.magFilter = this.occTex.minFilter = THREE.LinearFilter;
        this.disposables.push(this.occTex);
      }
      const px = this.occTex.image.data as Uint8Array;
      for (let i = 0; i < map.share.length; i++) {
        const ok = map.share[i] !== OCC_NO_DATA;
        px[i * 4] = ok ? Math.round(Math.min(1, map.share[i] / 254 / map.max) * 255) : 0;
        px[i * 4 + 1] = ok ? 255 : 0;
      }
      this.occTex.needsUpdate = true;
      uniforms['uOcc'].value = this.occTex;
    }
    this.requestRender();
  }

  /** Outline where the shown day's VMC photo was taken. The photo itself is on the planet only as its own dataset. */
  private applyPhoto(): void {
    const want = this.vmc.on() && !this.vmc.isDataset() ? this.vmc.current() : null;
    const near = [this.vmc.previous(), this.vmc.next()].filter(i => i !== null);
    const playing = this.state.playing();
    if (!this.renderer || (!want && !this.vmcLayer)) return;
    this.vmcLayer ??= new VmcLayer(this.photo, this.R, this.renderer.getPixelRatio(), this.globeGroup, this.mapGroup, () => this.requestRender());
    this.vmcLayer.set(want, near, playing);
  }

  /** Hand the wanted subsolar point to the boundary layer, which glides to it in the frames that follow. */
  private applyTerminator(): void {
    const sun = this.terminator.sun();
    const animation = this.state.animation();
    if (!this.renderer || (!sun && !this.termLayer)) return;
    this.termLayer ??= new TerminatorLayer(
      this.term,
      this.R,
      this.renderer.getPixelRatio(),
      this.theme.getTokenColor('terminator', '#cfe5ff'),
      this.theme.getTokenColor('night', '#030814'),
      this.globeGroup,
      this.mapGroup
    );
    const reduced = !animation || (this.motionMq?.matches ?? false);
    const playing = untracked(() => this.state.playing()) ? 1 / untracked(() => this.state.speed()) : null;
    this.termLayer.set(sun, playing, reduced);
    this.requestRender();
  }

  /** Turn the globe, or frame the 2D map, on a photo. Unasked turns happen only when it is out of sight. */
  private applyTurn(): void {
    const turn = this.vmc.turnRequest();
    if (!turn || turn.nonce === this.handledTurn) return;
    this.handledTurn = turn.nonce;
    if (this.camLink.holds) return;
    const { centre, extent } = turn.image.map;
    // Where the photo is what is followed, asking for it only wakes the following
    if (this.state.follow() && this.vmc.isDataset()) {
      if (turn.force) {
        this.follow.resume();
        this.requestRender();
      }
      return;
    }
    if (this.mapOn) {
      if (!turn.force) return;
      const whole = centre.lon - 75 < -180 || centre.lon + 75 > 180;
      this.frameBox(whole ? WORLD : [centre.lon - 75, centre.lon + 75, extent.south, extent.north], true);
      return;
    }
    const to = this.latLonToVec(centre.lat, centre.lon, 1);
    if (!turn.force && to.angleTo(this.camera.position) < 65 * DEG) return;
    const c = this.canvasRef.nativeElement;
    this.flyTo(centre.lat - 8, centre.lon, this.fitDistance(c.clientWidth / (c.clientHeight || 1)) - this.R);
  }

  /** The pictures of the shown day's listed twilight clouds, under their outlines; nothing is made until wanted. */
  private applyTwilight(): void {
    const halves = this.state.layers().clouds ? this.twilight.halves() : [];
    const days = this.twilight.days();
    if (!this.renderer || (!halves.length && !days.length && !this.twilightLayer)) return;
    this.twilightLayer ??= new TwilightLayer(this.R, this.opacity.uPhotoOpacity, this.globeGroup, this.mapGroup, () => this.requestRender());
    this.twilightLayer.set(halves, days, this.state.split() * this.renderer.domElement.width);
    this.requestRender();
  }

  /** Turn the globe, or move the 2D map, to a twilight cloud asked for by its date. */
  private applyTwilightTurn(): void {
    const turn = this.twilight.turnRequest();
    if (!turn || turn.nonce === this.handledTwilightTurn) return;
    this.handledTwilightTurn = turn.nonce;
    if (this.camLink.holds) return;
    if (this.mapOn) {
      this.panMap(turn.lat, turn.lon, 0.2);
      return;
    }
    const c = this.canvasRef.nativeElement;
    this.flyTo(THREE.MathUtils.clamp(turn.lat + 8, -62, 62), turn.lon, this.fitDistance(c.clientWidth / (c.clientHeight || 1)) - this.R);
  }

  /** Turn the globe, or move the 2D map, to a profile's place. Unasked turns happen only when it is out of sight. */
  private applyProfileTurn(): void {
    const turn = this.acs.turnRequest();
    if (!turn || turn.nonce === this.handledProfileTurn) return;
    this.handledProfileTurn = turn.nonce;
    if (this.camLink.holds) return;
    const { lat, lon } = turn.profile;
    // Where the profile is what is followed, asking for it only wakes the following
    if (!this.mapOn && this.state.follow() && !this.vmc.isDataset() && (this.acs.isDataset() || !this.state.shots())) {
      if (turn.force) {
        this.follow.resume();
        this.requestRender();
      }
      return;
    }
    if (this.mapOn) {
      if (turn.force) this.panMap(lat, lon, 0.2);
      return;
    }
    if (!turn.force && this.latLonToVec(lat, lon, 1).angleTo(this.camera.position) < 60 * DEG) return;
    const c = this.canvasRef.nativeElement;
    // Many are near a pole: the camera stops short of it, so the planet keeps its usual bearing
    this.flyTo(THREE.MathUtils.clamp(lat - 8, -62, 62), lon, this.fitDistance(c.clientWidth / (c.clientHeight || 1)) - this.R);
  }

  // ------------------------------------------------------------------ public API

  /** Smoothly orbit the camera to look straight down at a site. */
  flyTo(lat: number, lon: number, altitude = 3.2): void {
    this.camLink.moved = true;
    const to = this.latLonToVec(lat, lon, this.R + altitude);
    this.flight = { from: this.camera.position.clone(), to, t: 0 };
    this.follow.stop();
    this.requestRender();
  }

  /** Start where the shared link says (core/services/camera-link.service.ts). */
  private applyLinkCamera(): void {
    const cam = this.camLink.wanted;
    if (!cam) return;
    if (this.mapOn) {
      this.mapMoved = true;
      this.moveMap(cam.lon, cam.lat, cam.zoom, false);
    } else {
      this.camera.position.copy(this.latLonToVec(cam.lat, cam.lon, cam.zoom));
      this.controls.update();
    }
    this.requestRender();
  }

  /** The camera as a shared link names it: the inverse of applyLinkCamera. */
  private linkCamera(): LinkCamera | null {
    if (this.state.view() === 'heights') return null;
    if (this.mapOn) {
      const f = this.currentMapFrame();
      if (!f) return null;
      const c = this.canvasRef.nativeElement;
      const rect = this.usableRect(c.clientWidth, c.clientHeight);
      return {
        lat: f.y - ((rect.t + rect.b) / 2 - c.clientHeight / 2) * f.upp,
        lon: f.x + ((rect.l + rect.r) / 2 - c.clientWidth / 2) * f.upp,
        zoom: f.upp
      };
    }
    const eye = this.camera.position;
    const lon = Math.atan2(eye.z, -eye.x) / DEG - 180;
    return { lat: Math.asin(eye.y / eye.length()) / DEG, lon: lon < -180 ? lon + 360 : lon, zoom: eye.length() };
  }

  /** An old link to a regional view: frame its box on the 2D map. */
  private applyFocus(): void {
    const f = this.state.focusRequest();
    if (!f || f.nonce === this.handledFocus || !this.mapOn) return;
    this.handledFocus = f.nonce;
    if (this.camLink.holds) return;
    this.frameBox(f.box, true);
  }

  /** Back to the default view: the starting side of the globe, or the whole 2D map. */
  reframe(): void {
    this.follow.releaseZoom();
    this.follow.stop();
    this.camLink.moved = true;
    if (this.mapOn) {
      this.frameBox(WORLD, true);
      return;
    }
    const c = this.canvasRef.nativeElement;
    const home = DEFAULT_START.camera;
    this.flyTo(home.lat, home.lon, this.fitDistance((c.clientWidth || window.innerWidth) / (c.clientHeight || window.innerHeight || 1)) - this.R);
  }

  /**
   * The visitor's hand against "Follow photo": dragging the planet stops it until the next step or play press;
   * zooming (wheel or pinch) lets it go on turning, at their distance.
   */
  private initHand(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('wheel', () => this.follow.keepZoom(), { passive: true });
    canvas.addEventListener('pointerdown', e => {
      this.touching.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.touching.size > 1) this.follow.keepZoom();
    });
    canvas.addEventListener('pointermove', e => {
      const down = this.touching.get(e.pointerId);
      if (down && this.touching.size === 1 && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) this.follow.suspend();
    });
    const up = (e: PointerEvent) => {
      this.touching.delete(e.pointerId);
      this.requestRender();
    };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    this.disposables.push({
      dispose: () => {
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
      }
    });
  }

  /** Double-click or double-tap on the stage reframes (not every touch browser sends `dblclick` to a canvas). */
  private initReframe(canvas: HTMLCanvasElement): void {
    let down = { x: 0, y: 0, t: 0 };
    let tap = { x: 0, y: 0, t: -1e9 };
    let touched = -1e9;
    canvas.addEventListener('dblclick', () => {
      if (performance.now() - touched > 600) this.reframe();
    });
    canvas.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'touch') return;
      // A second finger means a pinch, not a tap
      down = e.isPrimary ? { x: e.clientX, y: e.clientY, t: e.timeStamp } : { x: 0, y: 0, t: -1e9 };
      if (!e.isPrimary) tap.t = -1e9;
    });
    canvas.addEventListener('pointerup', e => {
      if (e.pointerType !== 'touch') return;
      touched = performance.now();
      if (!e.isPrimary || e.timeStamp - down.t > 250 || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12) return;
      const second = e.timeStamp - tap.t < 350 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 32;
      tap = { x: e.clientX, y: e.clientY, t: second ? -1e9 : e.timeStamp };
      if (second) this.reframe();
    });
  }

  // ------------------------------------------------------------------ scene

  private initScene(): void {
    const canvas = this.canvasRef.nativeElement;
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(this.theme.getTokenColor('globe-bg', '#f5f7fb'));

    this.camera = new THREE.PerspectiveCamera(40, w / (h || 1), 0.005, 800);
    this.applyViewOffset(w, h);
    const start = DEFAULT_START.camera;
    this.camera.position.copy(this.latLonToVec(start.lat, start.lon, this.fitDistance(w / (h || 1))));

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.14;
    this.controls.minDistance = this.R * 1.012;
    this.controls.maxDistance = 110;
    this.controls.enablePan = false;
    this.controls.zoomSpeed = 1.1;
    this.controls.addEventListener('start', () => (this.flight = null));
    // Dragging, zooming and the damping glide after release all fire 'change': that keeps the loop running
    this.controls.addEventListener('change', () => this.requestRender());
    this.updateOrbitRotateSpeed();
    this.controls.update();

    this.initMars();
    this.initClouds();
    this.initAtmosphere();
    this.scene.add(this.trackGroup);
    // Everything added so far belongs to the globe view
    this.globeGroup.add(...this.scene.children);
    this.scene.add(this.globeGroup);
    // Stars live in the globe group, so the 2D map (and its orthographic camera) never shows them
    this.initStars();
    this.initMap(canvas);
    this.initBackdrop();
    this.initReframe(canvas);
    this.initHand(canvas);
    this.tapPick = new TapPick({
      canvas,
      readout: this.readout,
      camera: () => this.camera,
      mapCamera: () => this.orthoCam,
      mapOn: () => this.mapOn,
      R: this.R,
      latLonToVec: (lat, lon, r, target) => this.latLonToVec(lat, lon, r, target),
      busy: () => this.state.openMenu() !== null,
      split: () => (this.compareOn() ? this.state.split() : 1),
      requestRender: () => this.requestRender()
    });
    this.initWind(w, h);
  }

  /** Wind streaks: one layer, shown on the globe or (as flat lines in map units) on the 2D map. */
  private initWind(w: number, h: number): void {
    this.wind = new WindLayer(isAtMost('mobile') ? 1600 : 3200, this.R);
    this.wind.setViewport(w, h);
    this.globeGroup.add(this.wind.globeGroup);
    this.mapGroup.add(this.wind.mapGroup);
    this.disposables.push(this.wind);
    this.motionMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.wind.setReduced(this.motionMq.matches);
    this.motionMq.addEventListener('change', this.onMotion);
  }

  /** Push the wanted wind state (on/off, height, day) into the layer. */
  private syncWind(): void {
    const w = this.wind;
    if (!w) return;
    this.stepWind();
    // Nothing is shown before the first field has arrived, nor after a failed download
    const on = this.windWant.on && !!this.windKey && this.windSvc.status() === 'ready';
    w.show(on, this.mapOn ? WORLD : null);
    this.requestRender();
  }

  /**
   * The field of the moment: the shown frame's day, and while playing a blend with the next frame's day, so the
   * streaks turn gradually and carry on. A shot by shot frame has the wind of its day. Returns whether the layer
   * received its first field.
   */
  private stepWind(): boolean {
    const w = this.wind;
    const idx = this.windSvc.index();
    const { on, level } = this.windWant;
    if (!w || !idx || !on) return false;
    const frames = this.data.frames();
    const n = frames.length;
    if (!n) return false;
    const playing = this.state.playing() && this.windAt !== null;
    const at = Math.max(0, Math.min(n - 1, playing ? this.windAt! : this.state.frameIndex()));
    const i = Math.floor(at);
    const from = frames[i].date.slice(0, 10);
    const to = frames[Math.min(n - 1, i + 1)].date.slice(0, 10);
    const mix = from === to ? 0 : Math.round((at - i) * 40) / 40;
    if (playing) this.windSvc.prefetch(frames[Math.min(n - 1, i + 3)].date.slice(0, 10));
    const key = `${level}|${from}|${mix ? to : ''}|${mix}`;
    if (key === this.windKey) return false;
    const nodes = idx.grid.nLon * idx.grid.nLat;
    if (this.windU.length !== nodes) {
      this.windU = new Float32Array(nodes);
      this.windV = new Float32Array(nodes);
    }
    if (!this.windSvc.fill(level, from, mix ? to : from, mix, this.windU, this.windV)) return false;
    const first = !this.windKey;
    const levelChanged = !first && this.windKey.split('|')[0] !== level;
    this.windKey = key;
    w.setField(idx.grid.nLon, idx.grid.nLat, idx.grid.step, this.windU, this.windV, idx.levels[level].vmax, levelChanged);
    return first;
  }

  /**
   * A static starfield for the dark look: points on a large sphere (seeded, so it is the same on every load),
   * varied in size, brightness and tint. Moved with the camera each frame so the stars stay at infinity.
   */
  private initStars(): void {
    const N = 2600;
    const RADIUS = 400;
    let seed = 20251113;
    const rnd = (): number => {
      // mulberry32
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const pos = new Float32Array(N * 3);
    const col = new Float32Array(N * 3);
    const size = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const z = rnd() * 2 - 1;
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(1 - z * z);
      pos.set([r * Math.cos(a) * RADIUS, z * RADIUS, r * Math.sin(a) * RADIUS], i * 3);
      // Mostly faint and small, a few bright ones; tint from cool blue-white to warm
      const b = 0.4 + 0.6 * rnd() ** 2;
      const warm = rnd();
      col.set([b * (0.85 + 0.15 * warm), b * (0.9 + 0.05 * warm), b * (1 - 0.18 * warm)], i * 3);
      size[i] = 1.2 + 1.8 * rnd() ** 4;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uPx: { value: this.renderer.getPixelRatio() } },
      vertexShader: `
        attribute vec3 aColor;
        attribute float aSize;
        uniform float uPx;
        varying vec3 vColor;
        void main() {
          vColor = aColor;
          gl_PointSize = aSize * uPx;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        varying vec3 vColor;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.15, d);
          gl_FragColor = vec4(vColor, a);
        }`,
      transparent: true,
      depthWrite: false
    });
    this.stars = new THREE.Points(geo, mat);
    this.stars.frustumCulled = false;
    this.stars.renderOrder = -1;
    this.stars.visible = this.theme.isDark();
    this.globeGroup.add(this.stars);
    this.disposables.push(geo, mat);
  }

  private initMars(): void {
    const flat = new THREE.DataTexture(new Uint8Array([200, 200, 200, 255]), 1, 1, THREE.RGBAFormat);
    flat.needsUpdate = true;
    this.disposables.push(flat);
    this.marsMat = new THREE.ShaderMaterial({
      uniforms: {
        uRelief: { value: flat },
        uTopo: { value: flat },
        uBase: { value: 0 },
        uPlain: { value: new THREE.Color('#888888') },
        uHasTopo: { value: 0 },
        uElev: { value: flat },
        uHasElev: { value: 0 },
        uFine: { value: 0 },
        uGrid: { value: 1 },
        uSmooth: { value: 1 },
        uPx: { value: this.renderer.getPixelRatio() },
        uCap0: { value: flat },
        uCap1: { value: flat },
        uCap2: { value: flat },
        uCap3: { value: flat },
        uW: { value: this.dayWeights },
        uShowCaps: { value: 1 },
        uSunDir: { value: this.sunDir },
        ...this.term
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewNormal;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vNormal = normalize(mat3(modelMatrix) * normal);
          vViewNormal = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vViewDir = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform sampler2D uRelief;
        uniform sampler2D uTopo;
        uniform float uBase; // BASEMAP_ID: 0 red, 1 contrast, 2 topography, 3 briefing blue, 4 briefing Mars, 5 nothing
        uniform vec3 uPlain;
        uniform float uHasTopo;

        // MOLA colourised elevation uses a hue ramp (violet = low -> red/brown -> white = high);
        // invert it to a 0..1 elevation index so we can tint it with a calm palette instead.
        float elevationIndex(vec3 c) {
          float mx = max(c.r, max(c.g, c.b));
          float mn = min(c.r, min(c.g, c.b));
          float d = mx - mn;
          if (d < 0.12) return 1.0; // desaturated = the white/pink volcano summits
          float h;
          if (mx == c.r) h = mod((c.g - c.b) / d, 6.0);
          else if (mx == c.g) h = (c.b - c.r) / d + 2.0;
          else h = (c.r - c.g) / d + 4.0;
          h *= 60.0; // degrees: ~270 violet (lowest) ... 0 red ... ~340 brown wraps to high
          if (h > 300.0) h -= 360.0;
          return clamp((270.0 - h) / 300.0, 0.0, 1.0);
        }
        vec3 hypsometric(float e) {
          vec3 lo = vec3(0.17, 0.24, 0.31);   // northern lowlands, Hellas floor: slate blue
          vec3 mid = vec3(0.55, 0.50, 0.42);  // plains: dust
          vec3 hi = vec3(0.80, 0.66, 0.50);   // southern highlands: sand
          vec3 top = vec3(0.97, 0.95, 0.92);  // Tharsis summits: pale
          if (e < 0.4) return mix(lo, mid, e / 0.4);
          if (e < 0.8) return mix(mid, hi, (e - 0.4) / 0.4);
          return mix(hi, top, (e - 0.8) / 0.2);
        }
        // ---- briefing planets: navy (blue) or oxide (Mars) relief with contour lines of the numeric MOLA elevation
        uniform sampler2D uElev; // elevation in km, 4 px per degree, north row first
        uniform float uHasElev;
        uniform float uFine;     // how far the 500 m lines are faded in (zoom)
        uniform float uGrid;     // 1 on the globe: parallels every 30° (the 2D map draws its own graticule)
        uniform float uSmooth;   // 1 zoomed out: contours of the generalised grid; 0 zoomed in: every sample
        uniform float uPx;       // drawing-buffer pixels per CSS px
        // Cubic B-spline from four bilinear fetches: smooth contours between the 15 km samples
        vec3 elevationKm(vec2 uv) {
          const vec2 size = vec2(1440.0, 720.0);
          vec2 p = uv * size - 0.5;
          vec2 i = floor(p);
          vec2 f = p - i;
          vec2 f2 = f * f;
          vec2 f3 = f2 * f;
          vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0;
          vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
          vec2 w3 = f3 / 6.0;
          vec2 g0 = w0 + w1;
          vec2 g1 = 1.0 - g0;
          vec2 a = (i - 0.5 + w1 / g0) / size;
          vec2 b = (i + 1.5 + w3 / g1) / size;
          return g0.y * (g0.x * texture2D(uElev, vec2(a.x, a.y)).rgb + g1.x * texture2D(uElev, vec2(b.x, a.y)).rgb)
               + g1.y * (g0.x * texture2D(uElev, vec2(a.x, b.y)).rgb + g1.x * texture2D(uElev, vec2(b.x, b.y)).rgb);
        }
        // Coverage of the line at every whole value of v: constant width on screen (line and halo, x and y), gone
        // where the lines would come closer than a few pixels (steep slopes, the limb, zoomed out)
        vec2 contour(float v, float width) {
          float w = max(fwidth(v), 1e-5);
          float px = abs(fract(v - 0.5) - 0.5) / w;
          float room = 1.0 - smoothstep(0.16, 0.42, w * uPx);
          float line = 1.0 - smoothstep(0.5 * width * uPx - 0.5, 0.5 * width * uPx + 0.7, px);
          float halo = 1.0 - smoothstep(0.0, 3.0 * uPx, px);
          return vec2(line, halo * halo) * room;
        }

        uniform sampler2D uCap0; // the days on screen (see day-blend.ts)
        uniform sampler2D uCap1;
        uniform sampler2D uCap2;
        uniform sampler2D uCap3;
        uniform vec4 uW;         // and their weights
        uniform float uShowCaps;
        uniform vec3 uSunDir;
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewNormal;
        varying vec3 vViewDir;
        ${TERMINATOR_GLSL}
        void main() {
          float relief = texture2D(uRelief, vUv).r;
          // Hillshade is ~0.8 on flat ground: stretch around it for contrast
          float shade = clamp(0.62 + (relief - 0.8) * 2.4, 0.0, 1.25);
          vec2 duv = vec2(vUv.x, 1.0 - vUv.y);
          float ndv = clamp(dot(normalize(vViewNormal), normalize(vViewDir)), 0.0, 1.0);
          float brief = step(2.5, uBase) * (1.0 - step(4.5, uBase));
          float oxide = brief * step(3.5, uBase); // Briefing Mars
          float plain = step(4.5, uBase);
          vec3 col;
          if (uBase > 4.5) {
            col = uPlain;
          } else if (brief > 0.5) {
            // Colours here are written as they appear on screen, and converted to linear below
            // x: elevation in km, y: the same generalised, z: hillshade from the north-west (0.6 on flat ground)
            vec3 e = uHasElev > 0.5 ? elevationKm(duv) : vec3(0.0, 0.0, 0.6);
            float h = mix(e.x, e.y, uSmooth);
            float high = smoothstep(-6.0, 14.0, e.x);
            float limb = smoothstep(0.12, 0.45, ndv);
            vec3 ground;
            if (oxide > 0.5) {
              // Oxide red, subdued so that it stays a background: maroon lowlands, dull rust highlands, a gentle hillshade. Only the 5 km lines, the 1 km
              // ones coming in faintly close up; no halo and no parallels
              ground = mix(vec3(0.155, 0.061, 0.051), vec3(0.390, 0.168, 0.118), smoothstep(-6.0, 9.0, e.x)) * (0.46 + 0.90 * e.z);
              if (uHasElev > 0.5) {
                float line = max(contour(h / 5.0, 1.0).x * 0.22, contour(h, 0.8).x * uFine * 0.14);
                ground = mix(ground, vec3(0.96, 0.72, 0.56), line * limb);
              }
            } else {
              ground = mix(vec3(0.020, 0.051, 0.122), vec3(0.118, 0.227, 0.408), high) * (0.38 + 1.02 * e.z);
              if (uHasElev > 0.5) {
                vec2 major = contour(h / 5.0, 1.35);
                vec2 km = contour(h, 0.9);
                vec2 half_ = contour(h * 2.0, 0.9);
                float line = max(major.x * 0.66, max(km.x * 0.36, half_.x * uFine * 0.2));
                ground += vec3(0.20, 0.42, 0.72) * major.y * 0.13 * limb;
                ground = mix(ground, vec3(0.494, 0.706, 1.0), line * limb);
                float lat = (0.5 - duv.y) * 6.0; // in steps of 30°
                ground = mix(ground, vec3(0.494, 0.706, 1.0), contour(lat, 1.0).x * 0.14 * limb * uGrid);
              }
            }
            col = pow(ground, vec3(2.2));
          } else if (uBase > 1.5 && uHasTopo > 0.5) {
            // Topography: calm hypsometric tint from MOLA elevation, lit by the hillshade
            col = hypsometric(elevationIndex(texture2D(uTopo, vUv).rgb)) * (0.6 + 0.5 * shade);
          } else if (uBase > 0.5) {
            // High contrast: dark rust lowlands, strong relief, so white clouds stand out
            float s = clamp(0.55 + (relief - 0.8) * 4.0, 0.0, 1.4);
            col = mix(vec3(0.22, 0.10, 0.06), vec3(0.78, 0.44, 0.26), smoothstep(0.1, 1.2, s)) * (0.45 + 0.65 * s);
          } else {
            vec3 lowland = vec3(0.60, 0.33, 0.20);
            vec3 highland = vec3(0.80, 0.55, 0.38);
            col = mix(lowland, highland, smoothstep(0.35, 1.05, shade)) * (0.55 + 0.55 * shade);
          }

          // Polar caps (option B): a steady seasonal cap; only its edge moves. R = cap fraction, G = edge
          // change over 10 days (0.5 = none). The edge band is tinted blue where the cap grows, amber where
          // it retreats, and outlined.
          vec4 cap = texture2D(uCap0, duv) * uW.x + texture2D(uCap1, duv) * uW.y + texture2D(uCap2, duv) * uW.z + texture2D(uCap3, duv) * uW.w;
          float frac = cap.r;
          float change = (cap.g - 0.502) * 2.0;
          float ice = smoothstep(0.35, 0.65, frac);
          // On the briefing planets the cap is a muted ice (slate on blue, ash rose on red): thick cloud stays the
          // brightest thing on them
          vec3 frost = mix(mix(vec3(0.94, 0.95, 0.97), vec3(0.17, 0.25, 0.36), brief), vec3(0.38, 0.36, 0.39), oxide) * (0.78 + 0.28 * shade);
          col = mix(col, frost, ice * uShowCaps * (1.0 - 0.2 * brief));
          float edge = 1.0 - smoothstep(0.0, 0.45, abs(frac - 0.5));
          float moving = smoothstep(0.015, 0.12, abs(change));
          vec3 edgeCol = change > 0.0 ? vec3(0.30, 0.62, 1.0) : vec3(1.0, 0.58, 0.18);
          col = mix(col, edgeCol, edge * moving * 0.75 * uShowCaps);
          float w = fwidth(frac);
          float outline = 1.0 - smoothstep(0.0, max(w * 1.5, 1e-4), abs(frac - 0.5));
          col = mix(col, mix(mix(vec3(0.30, 0.34, 0.42), vec3(0.45, 0.60, 0.78), brief), vec3(0.66, 0.54, 0.50), oxide), outline * 0.55 * uShowCaps * step(0.001, w));

          float diffuse = max(dot(normalize(vNormal), normalize(uSunDir)), 0.0);
          // The plain sphere is only lightly shaded, so its edge still reads as a ball
          col *= mix(0.55 + diffuse * 0.6, 0.85 + diffuse * 0.15, max(plain, brief));
          col = mix(col, vec3(0.93, 0.70, 0.52), pow(1.0 - ndv, 3.0) * 0.35 * (1.0 - plain) * (1.0 - brief));
          // The briefing planets' rim light, blue or warm: kept to the very edge, further in it reads as thin cloud
          col += mix(vec3(0.14, 0.38, 0.87) * pow(1.0 - ndv, 6.0), vec3(0.15, 0.06, 0.05) * pow(1.0 - ndv, 5.0), oxide) * brief;
          // Night side of the picture's moment (terminator.layer.ts): dimmed, a little cooler
          col *= mix(vec3(1.0), vec3(0.19, 0.22, 0.31), nightAt(vUv));
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }
      `
    });
    const geo = new THREE.SphereGeometry(this.R, 192, 96);
    this.disposables.push(geo, this.marsMat);
    this.scene.add(new THREE.Mesh(geo, this.marsMat));

  }

  private topoRequested = false;
  private reliefRequested = false;

  /** Capable desktops get the 4096 px basemaps (after a 2048 px one has been drawn). */
  private get hdBasemap(): boolean {
    return !isAtMost('mobile') && this.renderer.capabilities.maxTextureSize >= 8192;
  }

  /** Load a basemap at 2048 px, then (on capable desktops, when idle) swap in the 4096 px version. */
  private loadBasemap(kind: 'relief' | 'topo'): void {
    const uniform = kind === 'relief' ? 'uRelief' : 'uTopo';
    const apply = (tex: THREE.Texture): void => {
      tex.colorSpace = THREE.NoColorSpace;
      tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
      tex.wrapS = THREE.RepeatWrapping;
      if (kind === 'relief') tex.minFilter = THREE.LinearMipmapLinearFilter;
      if (!this.marsMat) return;
      const old = this.basemapTex[kind];
      this.marsMat.uniforms[uniform].value = tex;
      if (kind === 'topo') this.marsMat.uniforms['uHasTopo'].value = 1;
      if (old) {
        old.dispose();
        this.disposables.splice(this.disposables.indexOf(old), 1);
      }
      this.basemapTex[kind] = tex;
      this.disposables.push(tex);
      this.requestRender();
    };
    const load = (size: number, done: (tex: THREE.Texture) => void, fail: () => void): void => {
      new THREE.TextureLoader().load(`assets/textures/mars/${kind}-${size}.jpg`, done, undefined, fail);
    };
    load(
      2048,
      tex => {
        apply(tex);
        if (!this.hdBasemap) return;
        void this.firstFrame.then(() => {
          const upgrade = () => load(4096, apply, () => undefined);
          if ('requestIdleCallback' in window) window.requestIdleCallback(upgrade, { timeout: 4000 });
          else setTimeout(upgrade, 1500);
        });
      },
      () => {
        if (kind === 'topo') this.topoRequested = false;
        console.warn(`Could not load the Mars ${kind === 'relief' ? 'relief' : 'topography'} map`);
      }
    );
  }

  /** The topography texture is only fetched the first time that basemap is chosen. */
  private loadTopo(): void {
    if (this.topoRequested || !this.renderer) return;
    this.topoRequested = true;
    this.loadBasemap('topo');
  }

  private elevationRequested = false;

  /**
   * The numeric elevation grid of the briefing planet (scripts/fetch-basemap.mjs), fetched the first time that
   * style is chosen: two 8-bit channels of a PNG, unpacked into a half-float texture in kilometres.
   */
  private async loadElevation(): Promise<void> {
    if (this.elevationRequested || !this.renderer) return;
    this.elevationRequested = true;
    try {
      const res = await fetch('assets/textures/mars/mola-1440.png');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      // No colour management: the channel values are numbers
      const img = await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0);
      const { data } = ctx.getImageData(0, 0, img.width, img.height);
      const grid = new Float32Array(img.width * img.height);
      for (let i = 0; i < grid.length; i++) grid[i] = ((data[i * 4] * 256 + data[i * 4 + 1]) * 10 - 10000) / 1000;
      img.close();
      // Beside every sample a generalised one (two box passes, about 1.5° across) for the contours of the small
      // scale, as on any map: every crater rim at once would only read as noise
      const soft = blurGrid(blurGrid(grid, canvas.width, canvas.height, 3), canvas.width, canvas.height, 2);
      const shade = hillshade(grid, canvas.width, canvas.height);
      const km = new Uint16Array(grid.length * 4);
      for (let i = 0; i < grid.length; i++) {
        km[i * 4] = THREE.DataUtils.toHalfFloat(grid[i]);
        km[i * 4 + 1] = THREE.DataUtils.toHalfFloat(soft[i]);
        km[i * 4 + 2] = THREE.DataUtils.toHalfFloat(shade[i]);
      }
      const tex = new THREE.DataTexture(km, canvas.width, canvas.height, THREE.RGBAFormat, THREE.HalfFloatType);
      tex.wrapS = THREE.RepeatWrapping;
      tex.magFilter = tex.minFilter = THREE.LinearFilter;
      tex.needsUpdate = true;
      this.disposables.push(tex);
      if (!this.marsMat) return;
      this.marsMat.uniforms['uElev'].value = tex;
      this.marsMat.uniforms['uHasElev'].value = 1;
      this.requestRender();
    } catch (e) {
      this.elevationRequested = false;
      console.warn('Could not load the Mars elevation grid', e);
    }
  }

  /** Finer contour lines come in as a degree of the surface gets larger on screen. */
  private setContourDetail(pxPerDeg: number): void {
    if (!this.marsMat) return;
    this.marsMat.uniforms['uSmooth'].value = 1 - THREE.MathUtils.smoothstep(pxPerDeg, 7, 18);
    this.marsMat.uniforms['uFine'].value = THREE.MathUtils.smoothstep(pxPerDeg, 20, 25);
  }

  /**
   * The stage behind the planet and the map: navy with a little blue depth in the middle, darker at the edges,
   * dithered so it does not band. Children of the stars on the globe, so whatever hides those hides it too.
   */
  private initBackdrop(): void {
    const geo = new THREE.PlaneGeometry(2, 2);
    const mat = new THREE.ShaderMaterial({
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }`,
      fragmentShader: `
        varying vec2 vUv;
        void main() {
          float d = length((vUv - vec2(0.5, 0.56)) * vec2(1.25, 1.1));
          vec3 col = mix(vec3(0.050, 0.086, 0.160), vec3(0.020, 0.031, 0.059), smoothstep(0.05, 0.62, d));
          col = mix(col, vec3(0.008, 0.012, 0.026), smoothstep(0.55, 0.95, d));
          float noise = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
          gl_FragColor = vec4(col + (noise - 0.5) / 255.0, 1.0);
        }`,
      depthTest: false,
      depthWrite: false
    });
    this.disposables.push(geo, mat);
    const make = (parent: THREE.Object3D): void => {
      const quad = new THREE.Mesh(geo, mat);
      quad.frustumCulled = false;
      quad.renderOrder = -2;
      parent.add(quad);
    };
    if (this.stars) make(this.stars);
    make(this.mapGroup);
  }

  private initClouds(): void {
    this.cloudMat = new THREE.ShaderMaterial({
      uniforms: {
        uF0: { value: null },
        uF1: { value: null },
        uF2: { value: null },
        uF3: { value: null },
        uW: { value: this.dayWeights },
        uShowClouds: { value: 1 },
        uSpecies: { value: 0 },
        uPalette: { value: 0 },
        uDark: { value: 0 },
        uOxide: { value: 0 },
        uPx: { value: this.renderer.getPixelRatio() },
        uC0: { value: null },
        uC1: { value: null },
        uC2: { value: null },
        uC3: { value: null },
        uCompare: { value: 0 },
        uSplitPx: { value: 0 },
        uHasData: { value: 0 },
        uVeil: { value: 1 },
        uImagery: { value: 0 },
        uImageryRight: { value: 0 },
        ...this.opacity,
        uOcc: { value: null },
        uOccOn: { value: 0 },
        uNearFade: { value: 1 },
        uSunDir: { value: this.sunDir },
        ...this.term
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormal;
        void main() {
          vUv = uv;
          vNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        // The days on screen (see day-blend.ts): data textures, or pictures when uImagery is set
        uniform sampler2D uF0;
        uniform sampler2D uF1;
        uniform sampler2D uF2;
        uniform sampler2D uF3;
        uniform vec4 uW;
        uniform float uShowClouds;
        uniform float uSpecies; // 0 water ice, 1 CO2 conditions, 2 dust
        uniform float uPalette; // 0 natural, 1 ice, 2 viridis, 3 cividis, 4 bands
        uniform float uDark;    // 1 on the briefing planets: Ice and dust run from dark to bright
        uniform float uOxide;   // 1 on Briefing Mars: the ground is red, so thin cloud and dust have their own colours
        uniform float uPx;      // drawing-buffer pixels per CSS px
        uniform sampler2D uC0;     // comparison dataset (right of the divider), same days
        uniform sampler2D uC1;
        uniform sampler2D uC2;
        uniform sampler2D uC3;
        uniform float uCompare;
        uniform float uSplitPx;   // divider position in drawing-buffer pixels
        uniform float uHasData;
        uniform float uVeil;      // 0 hides the "no data" tint (picture capture only)
        uniform float uImagery;       // the left side (or the whole planet) is a picture
        uniform float uImageryRight;  // the same for the right of the divider
        uniform float uDataOpacity;   // the "Opacity" sliders: only the final alpha, so the colours never change
        uniform float uPhotoOpacity;
        uniform sampler2D uOcc;   // how often a shape appears (2° cells): x and validity, premultiplied
        uniform float uOccOn;     // 1: that map takes the place of the day's clouds
        uniform float uNearFade;
        uniform vec3 uSunDir;
        varying vec2 vUv;
        varying vec3 vNormal;
        ${TERMINATOR_GLSL}
        // Clouds are dimmed less than the ground: what was observed there stays readable
        const vec3 NIGHT_CLOUD = vec3(0.4, 0.45, 0.6);

        // ---- value scales (x = value / dataset display maximum, 0..1)
        // 1 Ice: one hue, pale -> deep blue (sequential, light to dark)
        vec3 iceRamp(float x) {
          x = clamp(x, 0.0, 1.0);
          return mix(vec3(0.88, 0.94, 1.0), vec3(0.08, 0.22, 0.60), pow(x, 0.85));
        }
        // 2 Viridis (perceptually uniform; polynomial fit by Matt Zucker, CC0)
        vec3 viridis(float t) {
          t = clamp(t, 0.0, 1.0);
          const vec3 c0 = vec3(0.2777273272234177, 0.005407344544966578, 0.3340998053353061);
          const vec3 c1 = vec3(0.1050930431085774, 1.404613529898575, 1.384590162594685);
          const vec3 c2 = vec3(-0.3308618287255563, 0.214847559468213, 0.09509516302823659);
          const vec3 c3 = vec3(-4.634230498983486, -5.799100973351585, -19.33244095627987);
          const vec3 c4 = vec3(6.228269936347081, 14.17993336680509, 56.69055260068105);
          const vec3 c5 = vec3(4.776384997670288, -13.74514537774601, -65.35303263337234);
          const vec3 c6 = vec3(-5.435455855934631, 4.645852612178535, 26.3124352495832);
          return c0 + t * (c1 + t * (c2 + t * (c3 + t * (c4 + t * (c5 + t * c6)))));
        }
        // 3 Cividis (blue -> yellow, readable with colour-vision deficiency)
        vec3 cividis(float t) {
          t = clamp(t, 0.0, 1.0) * 5.0;
          vec3 s0 = vec3(0.000, 0.133, 0.306);
          vec3 s1 = vec3(0.208, 0.271, 0.424);
          vec3 s2 = vec3(0.400, 0.412, 0.439);
          vec3 s3 = vec3(0.580, 0.557, 0.467);
          vec3 s4 = vec3(0.784, 0.722, 0.400);
          vec3 s5 = vec3(0.996, 0.910, 0.220);
          if (t < 1.0) return mix(s0, s1, t);
          if (t < 2.0) return mix(s1, s2, t - 1.0);
          if (t < 3.0) return mix(s2, s3, t - 2.0);
          if (t < 4.0) return mix(s3, s4, t - 3.0);
          return mix(s4, s5, t - 4.0);
        }
        // 4 Bands: nine classes (white -> sky -> blue -> indigo -> violet) with dark contour lines between them.
        // Class edges in display units (1 = dataset display maximum); the last class is "max and above".
        const vec4 BAND_LO = vec4(0.12, 0.22, 0.32, 0.43);
        const vec4 BAND_HI = vec4(0.55, 0.68, 0.82, 1.0);
        float bandOf(float x) {
          return dot(step(BAND_LO, vec4(x)), vec4(1.0)) + dot(step(BAND_HI, vec4(x)), vec4(1.0));
        }
        vec3 bands(float x) {
          float b = bandOf(x);
          if (b < 0.5) return vec3(0.957, 0.973, 1.000);
          if (b < 1.5) return vec3(0.839, 0.925, 0.980);
          if (b < 2.5) return vec3(0.690, 0.863, 0.949);
          if (b < 3.5) return vec3(0.510, 0.769, 0.910);
          if (b < 4.5) return vec3(0.345, 0.651, 0.863);
          if (b < 5.5) return vec3(0.247, 0.518, 0.800);
          if (b < 6.5) return vec3(0.227, 0.384, 0.722);
          if (b < 7.5) return vec3(0.243, 0.267, 0.612);
          return vec3(0.231, 0.165, 0.478);
        }
        vec3 dustRamp(float x) {
          x = clamp(x, 0.0, 1.0);
          return mix(vec3(0.98, 0.86, 0.66), vec3(0.50, 0.22, 0.08), x);
        }
        // Ice on Briefing Mars: a paler, greener blue at the low end than on Briefing blue, because a dim blue
        // see-through over red turns purple
        vec3 iceOxide(float x) {
          x = clamp(x, 0.0, 1.0);
          vec3 mid = vec3(0.530, 0.760, 0.960);
          return x < 0.4 ? mix(vec3(0.360, 0.600, 0.800), mid, x / 0.4) : mix(mid, vec3(0.973, 0.988, 1.0), (x - 0.4) / 0.6);
        }
        // Dust on Briefing Mars: ochre -> sand -> pale yellow; browns would vanish into the red ground
        vec3 dustOxide(float x) {
          x = clamp(x, 0.0, 1.0);
          vec3 mid = vec3(0.900, 0.690, 0.330);
          return x < 0.5 ? mix(vec3(0.720, 0.500, 0.200), mid, x / 0.5) : mix(mid, vec3(1.0, 0.940, 0.660), (x - 0.5) / 0.5);
        }
        // Ice on Briefing blue: dim blue -> blue -> white, so thick cloud is the brightest thing on it
        vec3 iceNight(float x) {
          x = clamp(x, 0.0, 1.0);
          vec3 mid = vec3(0.345, 0.573, 0.933);
          return x < 0.4 ? mix(vec3(0.137, 0.275, 0.561), mid, x / 0.4) : mix(mid, vec3(0.973, 0.988, 1.0), (x - 0.4) / 0.6);
        }
        vec3 palette(float x, float species) {
          if (uPalette > 3.5) return bands(x);
          if (uPalette > 2.5) return cividis(x);
          if (uPalette > 1.5) return viridis(x);
          // Dark to bright, and linearised so the screen shows the legend's colours
          if (uOxide > 0.5) return pow(species > 1.5 ? dustOxide(x) : iceOxide(x), vec3(2.2));
          if (uDark > 0.5) return pow(species > 1.5 ? dustRamp(1.0 - clamp(x, 0.0, 1.0)) : iceNight(x), vec3(2.2));
          return species > 1.5 ? dustRamp(x) : iceRamp(x);
        }

        vec4 blend(sampler2D a, sampler2D b, sampler2D c, sampler2D d, vec2 uv) {
          return texture2D(a, uv) * uW.x + texture2D(b, uv) * uW.y + texture2D(c, uv) * uW.z + texture2D(d, uv) * uW.w;
        }

        // Texels hold (value, valid, -, quality) premultiplied by validity, so both linear filtering and the blend of
        // days average only what is there: a day without a cell changes its opacity, not its colour.
        // Returns (value, valid, quality); value in display units (1 = dataset display maximum).
        vec3 field(vec4 t) {
          return vec3(t.g > 0.001 ? t.r / t.g * 1.275 : 0.0, t.g, t.g > 0.001 ? t.a / t.g : 0.0);
        }

        // The occurrence map, interpolated over its own valid cells (premultiplied) with the cell centres keeping
        // their values, so the peaks read true against the legend. Whether a place has data at all is decided by
        // its own cell: nothing is smeared into cells without enough days
        vec3 occurrence(vec2 uv) {
          const vec2 size = vec2(180.0, 90.0);
          float known = step(0.5, texture2D(uOcc, (floor(uv * size) + 0.5) / size).g);
          vec2 p = uv * size - 0.5;
          vec2 f = fract(p);
          // Halfway between straight and eased steps: round spots without the diamonds of bilinear filtering
          vec2 e = mix(f, f * f * (3.0 - 2.0 * f), 0.6);
          vec2 t = texture2D(uOcc, (floor(p) + e + 0.5) / size).rg;
          return vec3(t.g > 0.001 ? t.r / t.g : 0.0, known, 1.0);
        }

        void main() {
          bool occ = uOccOn > 0.5;
          if (uShowClouds < 0.5 || (!occ && uHasData < 0.5)) discard;
          vec2 duv = vec2(vUv.x, 1.0 - vUv.y);
          bool right = uCompare > 0.5 && gl_FragCoord.x > uSplitPx;
          if ((right ? uImageryRight : uImagery) > 0.5 && !occ) {
            // A picture: linear filtering blends with unobserved (zero) texels, so divide by alpha
            vec4 ti = right ? blend(uC0, uC1, uC2, uC3, duv) : blend(uF0, uF1, uF2, uF3, duv);
            if (ti.a < 0.03) discard;
            vec3 rgb = pow(clamp(ti.rgb / ti.a, 0.0, 1.0), vec3(2.2));
            float a = smoothstep(0.03, 0.9, ti.a) * 0.97 * uNearFade;
            if (a < 0.01) discard;
            gl_FragColor = vec4(rgb * mix(vec3(1.0), NIGHT_CLOUD, nightAt(vUv)), a * uPhotoOpacity);
            #include <colorspace_fragment>
            return;
          }
          vec3 c = occ ? occurrence(duv) : field(right ? blend(uC0, uC1, uC2, uC3, duv) : blend(uF0, uF1, uF2, uF3, duv));
          float x = c.x, valid = c.y, q = c.z;
          // Quality 1 = seen that day; older or interpolated fills fade, model fills (< 0.35) are stippled
          float fresh = mix(0.42, 1.0, smoothstep(0.25, 1.0, q));
          float model = (1.0 - smoothstep(0.32, 0.36, q)) * smoothstep(0.2, 0.8, valid);
          float dots = mod(floor(gl_FragCoord.x / 2.0) + floor(gl_FragCoord.y / 2.0), 2.0) < 1.0 ? 1.0 : 0.45;
          float stipple = mix(1.0, dots, model);
          float light = 0.7 + 0.35 * max(dot(normalize(vNormal), normalize(uSunDir)), 0.0);

          vec3 col;
          float alpha;
          if (uPalette > 0.5) {
            col = palette(x, uSpecies);
            // Near-zero values stay see-through so the surface (and polar ice) shows; values grow opaque
            float body = uPalette > 3.5 ? mix(mix(0.22, 0.07, uDark), 0.88, step(BAND_LO.x, x)) : mix(0.22, 0.88, smoothstep(0.03, 0.35, x));
            // On the dark planet thin cloud stays nearly clear, so the relief shows until there is something
            if (uDark > 0.5 && uPalette < 1.5) body = mix(0.08, 0.93, smoothstep(0.03, 0.55, x));
            alpha = body * valid * fresh * stipple;
            if (uPalette > 3.5) {
              // Contour line where the class changes within this pixel's footprint
              float b = bandOf(x);
              float lines = step(0.5, fwidth(b));
              col = mix(col, vec3(0.10, 0.12, 0.22), lines * 0.85);
              alpha = max(alpha, lines * 0.9 * valid);
            }
          } else if (uSpecies > 1.5) {
            // Dust: warm ochre haze
            float k = smoothstep(0.12, 1.0, x);
            col = mix(vec3(0.80, 0.52, 0.30), vec3(0.93, 0.70, 0.45), k) * light;
            if (uOxide > 0.5) col = pow(dustOxide(k), vec3(2.2)) * light;
            alpha = pow(k, 0.9) * 0.8 * valid * fresh * stipple;
          } else if (uSpecies > 0.5) {
            // CO2 cloud-forming conditions: violet-blue where the air is at or below the CO2 frost point
            float k = smoothstep(0.35, 1.0, x);
            col = mix(vec3(0.62, 0.66, 0.98), vec3(0.86, 0.90, 1.0), k) * light;
            alpha = k * 0.85 * valid * fresh * stipple;
          } else {
            // Water ice: white clouds. The occurrence map is even from zero: small shares must not vanish
            float k = occ ? clamp(x, 0.0, 1.0) : smoothstep(0.07, 1.0, x);
            col = mix(vec3(0.86, 0.90, 0.98), vec3(1.0), k) * light;
            alpha = pow(k, 0.8) * 0.95 * valid * fresh * stipple;
          }
          // Places where the shape was (almost) never found stay clear
          if (occ) alpha *= smoothstep(0.015, 0.14, x);
          // No observation and no fill (polar night, gaps in raw mode): a light veil reads as "unknown"
          float none = (1.0 - smoothstep(0.0, 0.6, valid)) * uVeil;
          // On the dark planet a veil alone would pass for thin haze: it is finely hatched there
          float hatch = step(fract((gl_FragCoord.x + gl_FragCoord.y) / (7.0 * uPx)), 0.16);
          vec3 veil = mix(vec3(0.16, 0.13, 0.15), vec3(0.16, 0.19, 0.25), uDark);
          float veilAlpha = mix(0.2, 0.1 + 0.55 * hatch, uDark);
          // Briefing Mars: no hatching, a plain shadow over the red ground, which nobody takes for cloud
          if (uOxide > 0.5) {
            veil = vec3(0.006, 0.002, 0.002);
            veilAlpha = 0.28;
          }
          col = mix(col, veil, none * (1.0 - alpha));
          alpha = max(alpha, none * veilAlpha);
          alpha *= uNearFade;
          if (alpha < 0.01) discard;
          col *= mix(vec3(1.0), NIGHT_CLOUD, nightAt(vUv));
          gl_FragColor = vec4(col, alpha * uDataOpacity);
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false
    });
    const geo = new THREE.SphereGeometry(this.R * 1.004, 192, 96);
    this.disposables.push(geo, this.cloudMat);
    const mesh = new THREE.Mesh(geo, this.cloudMat);
    mesh.renderOrder = 1;
    this.scene.add(mesh);
  }

  /** Thin limb glow. */
  private initAtmosphere(): void {
    this.atmoMat = new THREE.ShaderMaterial({
      uniforms: { uCool: { value: 0 }, uOxide: { value: 0 } },
      vertexShader: `
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          vNormalView = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vViewDir = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform float uCool; // 1 on Briefing blue: the glow stays blue
        uniform float uOxide; // 1 on Briefing Mars: a restrained warm glow, no blue
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          float ndv = clamp(dot(-normalize(vNormalView), normalize(vViewDir)), 0.0, 1.0);
          // ndv is 0 at the shell's outline and about 0.27 where it meets the planet: fade out towards the outside,
          // so the glow has no hard rim
          float glow = pow(smoothstep(0.0, 0.3, ndv), 2.0);
          // Dusty warm next to the planet, thinning into the cool blue of the interface at the outer edge
          vec3 tint = mix(vec3(0.40, 0.62, 0.98), mix(vec3(0.93, 0.68, 0.48), vec3(0.34, 0.60, 0.98), uCool), smoothstep(0.1, 0.3, ndv));
          float a = (glow * 0.34 + 0.10 * smoothstep(0.0, 0.14, ndv) * (1.0 - smoothstep(0.14, 0.3, ndv))) * (1.0 + 0.5 * uCool);
          tint = mix(tint, vec3(0.58, 0.36, 0.31), uOxide);
          gl_FragColor = vec4(tint, a * (1.0 - 0.25 * uOxide));
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      side: THREE.BackSide,
      depthWrite: false
    });
    const geo = new THREE.SphereGeometry(this.R * 1.04, 96, 64);
    this.disposables.push(geo, this.atmoMat);
    const mesh = new THREE.Mesh(geo, this.atmoMat);
    mesh.renderOrder = 2;
    this.scene.add(mesh);
  }

  // ------------------------------------------------------------------ daily maps

  /** Divider position for the shader, in drawing-buffer pixels. */
  private updateSplit(): void {
    if (!this.cloudMat) return;
    const x = this.state.split() * this.renderer.domElement.width;
    this.cloudMat.uniforms['uSplitPx'].value = x;
    this.twilightLayer?.setSplit(x);
    // A pinned day on the right is another day: the photo stays on the left half
    // The boundary belongs to the left side's moment
    this.term['uTermClip'].value = this.compareOn() ? x : 1e9;
    this.photo['uPhotoClipX'].value = this.state.comparePin() !== null && !this.shapes.map() ? x : 1e9;
  }

  // ------------------------------------------------------------------ rovers & landers

  private latLonToVec(lat: number, lon: number, r: number, target = new THREE.Vector3()): THREE.Vector3 {
    // Matches THREE.SphereGeometry UVs with u = 0 at 180° W and v = 0 at the north pole
    const phi = (lon + 180) * DEG;
    const theta = (90 - lat) * DEG;
    return target.set(-r * Math.cos(phi) * Math.sin(theta), r * Math.cos(theta), r * Math.sin(phi) * Math.sin(theta));
  }

  private buildMarkers(rovers: { id: string; name: string; lat: number; lon: number; sol: number; distKm: number; track: [number, number][] }[]): void {
    const host = this.markersRef.nativeElement;
    host.replaceChildren();
    this.markers = [];
    for (const group of [this.trackGroup, this.mapTrackGroup]) {
      group.children.forEach(c => {
        const l = c as THREE.Line;
        l.geometry.dispose();
        (l.material as THREE.Material).dispose();
      });
      group.clear();
    }

    const t = this.i18n.t();
    const layers = this.state.layers();
    const accent = this.theme.getTokenColor('accent', '#D37400');

    // First, so that rovers and landers are drawn over them
    for (const p of this.acs.available()) this.addProfileMarker(p);
    // Under the rovers and landers, so that one standing at the same place can still be tapped
    for (const e of EVENTS) {
      if (!e.place || e.global) continue;
      const lang = this.i18n.lang() === 'pl' ? 'pl' : 'en';
      this.addMarker('event', e.short[lang], e.title[lang], e.place.lat, e.place.lon, true, () => this.ngZone.run(() => this.events.openPlace(e.id)));
      const m = this.markers[this.markers.length - 1];
      m.id = e.id;
      if (!e.place.exact) m.el.classList.add('marker--approx');
      if (e.place.around) m.el.classList.add('marker--around');
    }
    for (const rv of rovers) {
      const pts = rv.track.map(([lon, lat]) => this.latLonToVec(lat, lon, this.R * 1.0012));
      if (pts.length > 1) {
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: accent, depthTest: true }));
        line.renderOrder = 3;
        this.trackGroup.add(line, this.trackGlow(pts, accent));
        const flat = new THREE.BufferGeometry().setFromPoints(rv.track.map(([lon, lat]) => new THREE.Vector3(lon, lat, 0.03)));
        const mapLine = new THREE.Line(flat, new THREE.LineBasicMaterial({ color: accent }));
        mapLine.renderOrder = 3;
        this.mapTrackGroup.add(mapLine, this.trackGlow(rv.track.map(([lon, lat]) => new THREE.Vector3(lon, lat, 0.025)), accent));
      }
      const title = `${rv.name} · ${this.countries(rv.name.toLowerCase())} · ${t.solShort} ${rv.sol} · ${rv.distKm.toFixed(1)} km ${t.driven}`;
      this.addMarker('rover', rv.name, title, rv.lat, rv.lon, !layers.rovers, () => {
        this.visit(rv.lat, rv.lon, 0.9, 0.1);
        this.ngZone.run(() => this.state.selected.set(rv.id));
      });
    }
    for (const l of LANDERS) {
      this.addMarker('lander', l.name, `${l.name} · ${this.countries(l.id)} · ${l.agency} · ${l.year}`, l.lat, l.lon, !layers.landers, () => {
        this.visit(l.lat, l.lon, 3.2, 0.12);
        this.ngZone.run(() => this.state.selected.set(l.id));
      });
    }
    untracked(() => this.markEvents());
    this.markProfiles();
    this.requestRender();
  }

  private markEvents(): void {
    const shown = this.events.places();
    const open = this.events.card()?.current?.id;
    for (const m of this.markers) {
      if (m.kind !== 'event') continue;
      const hidden = !shown.has(m.id);
      // A label measured while hidden has no size
      if (m.el.hidden !== hidden) m.w = 0;
      m.el.hidden = hidden;
      m.el.classList.toggle('marker--open', m.id === open);
    }
    this.requestRender();
  }

  /** An ACS profile's place: a thin ring with a short tick. */
  private addProfileMarker(p: AcsProfile): void {
    const t = this.i18n.t();
    const date = new Intl.DateTimeFormat(t.htmlLang, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(p.utc));
    const title = t.acs.markerTitle.replace('{date}', date).replace('{time}', p.utc.slice(11, 16));
    this.addMarker('profile', t.acs.marker, title, p.lat, p.lon, false, () => {
      // The shown one turns the planet to itself; another moves the timeline to its day
      this.ngZone.run(() => {
        this.acs.go(p, acsDate(p) === this.acs.date());
        this.column.raise('profile');
      });
    });
    this.markers[this.markers.length - 1].id = p.id;
  }

  /** Which profile markers are of the shown day. */
  private markProfiles(): void {
    const today = new Set(this.acs.today().map(p => p.id));
    const current = this.acs.current()?.id;
    for (const m of this.markers) {
      if (m.kind !== 'profile') continue;
      m.el.classList.toggle('marker--faint', !today.has(m.id));
      m.el.classList.toggle('marker--current', m.id === current);
      m.el.setAttribute('aria-current', String(m.id === current));
      m.w = 0;
    }
    this.requestRender();
  }

  /** A soft wide line under a traverse, so the fine one on top reads as lit. */
  private trackGlow(points: THREE.Vector3[], color: string): Line2 {
    const geo = new LineGeometry().setPositions(points.flatMap(p => [p.x, p.y, p.z]));
    const mat = new LineMaterial({ color: new THREE.Color(color).getHex(), linewidth: 5, transparent: true, opacity: 0.22, depthWrite: false });
    const glow = new Line2(geo, mat);
    glow.renderOrder = 2;
    return glow;
  }

  /** A clicked rover or lander: fly to it on the globe, centre and zoom in on the 2D map. */
  private visit(lat: number, lon: number, altitude: number, upp: number): void {
    if (this.mapOn) this.panMap(lat, lon, upp);
    else this.flyTo(lat, lon, altitude);
  }

  /** Object id for a rover/lander marker (rovers by name, landers from the LANDERS list). */
  private markerId(kind: MarkerKind, name: string): string {
    if (kind === 'rover') return name.toLowerCase();
    return LANDERS.find(l => l.name === name)?.id ?? '';
  }

  private addMarker(kind: MarkerKind, name: string, title: string, lat: number, lon: number, hidden: boolean, onClick: () => void): void {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = `marker marker--${kind}`;
    el.title = title;
    el.setAttribute('aria-label', title);
    el.hidden = hidden;
    const dot = document.createElement('span');
    dot.className = 'marker__dot';
    const label = document.createElement('span');
    label.className = 'marker__label';
    const stem = document.createElement('span');
    stem.className = 'marker__stem';
    const nameEl = document.createElement('span');
    nameEl.className = 'marker__name';
    nameEl.textContent = name;
    label.append(nameEl);
    el.append(dot, stem, label);
    el.addEventListener('click', onClick);
    this.markersRef.nativeElement.appendChild(el);
    this.markers.push({ el, kind, id: this.markerId(kind, name), w: 0, h: 0, pos: this.latLonToVec(lat, lon, this.R * 1.002), flat: new THREE.Vector3(lon, lat, 0) });
  }

  private countries(id: string): string {
    const lang = this.i18n.t().htmlLang === 'pl' ? 'pl' : 'en';
    return (OBJECT_FLAGS[id] ?? []).map(code => FLAGS[code].name[lang]).join(', ');
  }

  /**
   * Places the markers and keeps their labels apart. Labels are laid out by priority (selected object, rovers,
   * landers): a label sits up and to the right of its dot, at the end of a leader line; one that would cover an
   * earlier label or another marker's dot, or leave the screen (2D map: the map's frame), tries the other three
   * diagonals and is hidden if all are taken (the dot stays, with its tooltip). Markers at or behind the limb (globe) or
   * outside the screen (2D map) are hidden.
   */
  private updateMarkers(): void {
    if (!this.markers.length) return;
    const canvas = this.canvasRef.nativeElement;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    this.camDir.copy(this.camera.position);
    const camDist = this.camDir.length();
    const shown: { m: Marker; x: number; y: number; rank: number }[] = [];
    const selected = this.state.selected();
    for (const m of this.markers) {
      if (m.el.hidden) continue;
      if (this.mapOn) {
        this.tmpV.copy(m.flat).project(this.orthoCam);
      } else {
        this.tmpV.copy(m.pos).project(this.camera);
      }
      // Globe: only the near hemisphere, a little inside the horizon so nothing hangs over the limb
      const vis = this.mapOn
        ? Math.abs(this.tmpV.x) <= 1 && Math.abs(this.tmpV.y) <= 1
        : this.tmpN.copy(m.pos).normalize().dot(this.camDir) / camDist > this.R / camDist + 0.08;
      m.el.classList.toggle('marker--behind', !vis);
      if (!vis) continue;
      const faint = m.el.classList.contains('marker--faint');
      const rank = m.id && m.id === selected ? 0 : m.kind === 'event' ? 0.5 : m.kind === 'rover' ? 1 : m.kind === 'lander' ? 2 : faint ? 3 : 1.5;
      m.el.classList.toggle('marker--selected', rank === 0);
      shown.push({ m, x: (this.tmpV.x * 0.5 + 0.5) * w, y: (-this.tmpV.y * 0.5 + 0.5) * h, rank });
      if (!m.w && !faint) {
        const label = m.el.lastElementChild as HTMLElement;
        m.w = label.offsetWidth;
        m.h = label.offsetHeight;
      }
    }

    const taken: Box[] = shown.map(s => [s.x - 6, s.y - 6, s.x + 6, s.y + 6]);
    // Labels also stay clear of the header pills
    const origin = canvas.getBoundingClientRect();
    document.querySelectorAll('.header__left, .header__right').forEach(pill => {
      const r = pill.getBoundingClientRect();
      taken.push([r.left - origin.left, r.top - origin.top, r.right - origin.left, r.bottom - origin.top]);
    });
    // Labels stay on screen, and on the 2D map inside its frame
    const area = { l: 2, t: 2, r: w - 2, b: h - 2 };
    if (this.mapOn) {
      const c = this.orthoCam.position;
      const upp = this.currentMapFrame()?.upp ?? 1;
      area.l = Math.max(area.l, (-180 - c.x) / upp + w / 2 + 2);
      area.r = Math.min(area.r, (180 - c.x) / upp + w / 2 - 2);
      area.t = Math.max(area.t, h / 2 - (90 - c.y) / upp + 2);
      area.b = Math.min(area.b, h / 2 - (-90 - c.y) / upp - 2);
    }
    // The 2D map's scale bar sits in the top right corner of the free area
    if (this.mapOn) {
      const r = Math.min(area.r, this.usableRect(w, h).r);
      const t = Math.max(area.t, this.usableRect(w, h).t);
      taken.push([r - this.scaleW - 20, t, r, t + 36]);
    }
    for (const { m, x, y, rank } of shown.sort((a, b) => a.rank - b.rank)) {
      // Another day's profile is a ring only
      if (rank === 3) {
        m.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
        continue;
      }
      // Each stem height, name to the right then to the left (the offsets match .marker__label in the stylesheet)
      const spots = STEMS.flatMap(stem =>
        [false, true].map(flip => {
          const left = flip ? x - m.w : x;
          const top = stem > 0 ? y - stem - m.h : y - stem;
          // The stem itself, clear of the base, must not run through an earlier label
          const pole: Box = stem > 0 ? [x - 1, y - stem, x + 1, y - 7] : [x - 1, y + 7, x + 1, y - stem];
          return { flip, stem, box: [left, top, left + m.w, top + m.h] as Box, pole };
        })
      );
      const spot = spots.find(({ box, pole }) => box[0] >= area.l && box[2] <= area.r && box[1] >= area.t && box[3] <= area.b && !taken.some(o => hits(box, o) || hits(pole, o)));
      if (spot) taken.push(spot.box, spot.pole);
      const stem = spot?.stem ?? STEMS[0];
      m.el.classList.toggle('marker--flip', !!spot?.flip);
      m.el.classList.toggle('marker--below', stem < 0);
      m.el.style.setProperty('--stem', `${Math.abs(stem)}px`);
      m.el.classList.toggle('marker--nolabel', !spot);
      m.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
    // Dots, header pills and placed labels
    this.markerBoxes = taken;
  }

  private applyOverlays(): void {
    const layers = this.state.layers();
    this.trackGroup.visible = layers.rovers;
    this.mapTrackGroup.visible = layers.rovers;
    this.requestRender();
  }

  // ------------------------------------------------------------------ loop

  /** Camera headlight, nudged toward the upper left for soft relief on the visible hemisphere. */
  private updateSunDir(): void {
    const e = this.camera.matrixWorld.elements;
    this.sunDir
      .copy(this.camera.position)
      .normalize()
      .addScaledVector(this.tmpV.set(e[0], e[1], e[2]), -0.35)
      .addScaledVector(this.tmpV.set(e[4], e[5], e[6]), 0.35)
      .normalize();
  }

  /** Scales rotateSpeed with altitude so dragging tracks the surface, also when zoomed onto a rover. */
  private updateOrbitRotateSpeed(): void {
    const dist = this.camera.position.length();
    const halfFov = THREE.MathUtils.degToRad(this.camera.fov * 0.5);
    this.controls.rotateSpeed = Math.max(0.0015, ((dist - this.R) * Math.tan(halfFov)) / (Math.PI * this.R));
    this.controls.zoomSpeed = dist - this.R < 2 ? 0.6 : 1.1;
  }

  /** Draw (once, on the next frame) and keep drawing for as long as something moves. Safe to call from anywhere. */
  private requestRender(): void {
    this.dirty = true;
    if (this.animId || !this.renderer) return;
    this.ngZone.runOutsideAngular(() => (this.animId = requestAnimationFrame(this.animate)));
  }

  private readonly placeSun = (lat: number, lon: number, on: number): void => this.globeView.sun(lat, lon, on);

  private animate = (now: number): void => {
    if (this.animId) cancelAnimationFrame(this.animId);
    this.animId = 0;
    this.dirty = false;
    // Wall-clock time since the last frame. Camera glides use it capped at 50 ms; the playback clock and the day
    // crossfade use the real elapsed time (up to 1 s), so playback keeps its speed when the browser lowers the frame
    // rate (power saving, background) and does not speed up when interaction brings it back to 60 fps.
    const raw = this.lastTime ? Math.min((now - this.lastTime) / 1000, 1) : 1 / 60;
    const dt = Math.min(raw, 0.05);
    this.clockDt = raw;
    this.lastTime = now;

    const termBusy = this.termLayer?.step(this.clockDt, this.placeSun) ?? false;
    const turning = this.followPicture(dt);
    if (this.mapOn) this.drawMap(dt);
    else this.drawGlobe(dt);
    this.drawShapes();
    this.tapPick?.frame();

    // Carry on only while something is animating (a glide, a fade, a flight, playback) or changed during the frame
    const busy = !!this.flight || turning || !!this.mapTween || this.dayBusy || termBusy || this.dirty || (!!this.wind?.animating && !document.hidden);
    // A redraw asked for during this frame (the camera moving) has its animId already: the clock must not restart
    // then, or each such frame counts as 1/60 s and playback runs fast on a faster screen
    if (!busy) this.lastTime = 0;
    else if (!this.animId) this.ngZone.runOutsideAngular(() => (this.animId = requestAnimationFrame(this.animate)));
  };

  /** The outlines of the shown day over the frame just drawn; nothing is computed while they are off. */
  private drawShapes(): void {
    const halves = this.shapes.outlinesOn() && this.state.view() !== 'heights' ? this.shapes.halves() : null;
    const twilight = this.twilight.halves();
    if (!halves?.some(h => h.list?.length) && !(halves && twilight.length)) {
      this.shapesLayer?.clear();
      return;
    }
    this.shapesLayer ??= new ShapesLayer(this.shapesRef.nativeElement);
    const canvas = this.canvasRef.nativeElement;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const t = this.i18n.t().shapes.labels;
    const view = {
      width: w,
      height: h,
      halves,
      twilight: twilight.map(t => ({ side: t.side, marks: t.day.marks })),
      splitX: this.state.split() * w,
      labels: { ...t, twilight: this.i18n.t().shapes.twilight.label },
      measure: (text: string) => this.capsWidth(text, 10.5, 0.1),
      taken: [...this.markerBoxes, ...(this.mapOn ? this.featureBoxes : [])]
    };
    if (this.mapOn) {
      const c = this.orthoCam.position;
      const upp = this.currentMapFrame()?.upp;
      if (!upp) return;
      const point = (lat: number, lon: number): [number, number] => [(lon - c.x) / upp + w / 2, h / 2 - (lat - c.y) / upp];
      const [l, top] = point(90, -180);
      const [r, bottom] = point(-90, 180);
      this.shapesLayer.draw({ ...view, map: { point, centreLon: c.x, edge: [l, top, r, bottom] } });
    } else {
      const radius = this.R * 1.005;
      const eye = this.camera.position;
      this.shapesLayer.draw({
        ...view,
        facing: (lat, lon) => this.latLonToVec(lat, lon, 1, this.tmpN).dot(this.camDir.copy(eye).normalize()) > this.R / eye.length() + 0.25,
        globe: (lat, lon) => {
          const p = this.latLonToVec(lat, lon, radius, this.tmpV);
          // Visible a little inside the horizon, so no stray slivers of outline sit on the limb
          if (p.dot(eye) <= radius * (this.R + 0.03 * eye.length())) return null;
          p.project(this.camera);
          return [(p.x * 0.5 + 0.5) * w, (-p.y * 0.5 + 0.5) * h];
        }
      });
    }
  }

  /** Playback and the blend between days, once per drawn frame. */
  private stepDays(): void {
    if (!this.player && this.marsMat && this.cloudMat) {
      this.player = new DayPlayer({
        renderer: this.renderer,
        cloud: this.cloudMat,
        mars: this.marsMat,
        weights: this.dayWeights,
        data: this.data,
        state: this.state,
        zone: this.ngZone,
        requestRender: () => this.requestRender(),
        firstFrame: () => this.resolveFirstFrame()
      });
    }
    this.dayBusy = this.player?.step(this.clockDt) ?? false;
  }

  /** Move towards the picture on screen ("Follow photo"). Returns whether the camera is still on its way. */
  private followPicture(dt: number): boolean {
    if (!this.controls) return false;
    const map = this.mapOn;
    const frame = map ? this.currentMapFrame() : null;
    if (map && !frame) return false;
    const p = this.camera.position;
    const now: [number, number, number] = frame
      ? [frame.x, frame.y, Math.log(frame.upp)]
      : [90 - Math.acos(THREE.MathUtils.clamp(p.y / p.length(), -1, 1)) / DEG, THREE.MathUtils.euclideanModulo(Math.atan2(p.z, -p.x) / DEG, 360) - 180, Math.log(p.length())];
    // In playback the glide is over before the next picture; faster than one a second the spring just chases
    const speed = this.state.playing() ? this.state.speed() : 0;
    const smooth = speed > 0 && speed <= 1 ? Math.min(0.4, 0.25 / speed) : 0.4;
    const { next, moving } = this.follow.step({
      mode: map ? 'map' : 'globe',
      subject: this.followSubject(),
      now,
      on: this.state.follow(),
      nonce: this.state.followNonce(),
      instant: !this.state.animation() || (this.motionMq?.matches ?? false),
      // A flight asked for by name (a cloud, a site) has the camera; so has the view a shared link names
      held: this.touching.size > 0 || !!this.flight || this.camLink.holds,
      smooth,
      dt: Math.min(this.clockDt, 0.1)
    });
    if (!next) return moving;
    if (map) {
      this.mapTween = null;
      this.mapMoved = true;
      this.applyMapFrame({ x: next[0], y: next[1], upp: Math.exp(next[2]) });
      this.dirty = true;
    } else this.latLonToVec(next[0], next[1], Math.exp(next[2]), this.camera.position);
    return moving;
  }

  /**
   * The picture to follow: a VMC photo before the profile of the ACS dataset before a single scan or image (and a
   * profile laid over day maps last). Day maps have nothing to follow. undefined: still loading.
   */
  private followSubject(): FollowSubject | null | undefined {
    const meta = this.data.meta();
    if (!meta || this.data.status() !== 'ready' || this.state.shownIndex() < 0) return undefined;
    if (this.state.view() === 'heights' || this.state.baselineOn()) return null;
    if (this.vmc.isDataset()) {
      if (this.vmc.status() !== 'ready') return this.vmc.status() === 'error' ? null : undefined;
      const image = this.vmc.current();
      // A day without a photo: the camera stays where it is
      if (!image) return null;
      return { key: `vmc:${image.id}`, aim: this.mapOn ? this.photoMapAim(image) : [this.latitude(image.map.centre.lat, 62), image.map.centre.lon, Math.log(this.photoDistance(image))] };
    }
    // Single scans and profiles leave the 2D map alone: it shows the whole planet anyway
    if (this.mapOn) return null;
    const shot = this.state.shots() ? this.data.frames()[this.state.frameIndex()] : undefined;
    if (this.acs.on() && (this.acs.isDataset() || !shot?.centre)) {
      if (this.acs.status() !== 'ready') return this.acs.status() === 'error' ? null : undefined;
      const profile = this.acs.current();
      return profile && { key: `acs:${profile.utc}`, aim: [this.latitude(profile.lat, 62), profile.lon, null] };
    }
    return shot?.centre ? { key: `${meta.folder}#${this.state.frameIndex()}`, aim: [this.latitude(shot.centre[0], 45), shot.centre[1], null], calm: meta.id === 'exi-2025' } : null;
  }

  /** The camera stays off the poles, so the planet keeps its usual bearing. */
  private latitude(lat: number, max: number): number {
    return THREE.MathUtils.clamp(lat, -max, max);
  }

  /**
   * How far to stand for a VMC photo to fill about 60% of the free height or width: never nearer than its
   * resolution (about 0.2 degrees a pixel) bears, never farther than the default framing.
   */
  private photoDistance(image: VmcImage): number {
    const c = this.canvasRef.nativeElement;
    const w = c.clientWidth || 1;
    const h = c.clientHeight || 1;
    const { west, east, north, south } = image.map.extent;
    const width = THREE.MathUtils.euclideanModulo(east - west, 360) || 360;
    // Half the photo's size as angles from its centre; a box over the 180° line says nothing about its width
    const up = (north - south) / 2;
    const across = width < 360 ? Math.min(45, (width / 2) * Math.cos(image.map.centre.lat * DEG)) : 42;
    const focal = (h / 2 / Math.tan((this.camera.fov / 2) * DEG)) * this.camera.zoom;
    const free = Math.max(120, h - 64 - this.state.stageInsetBottom());
    const need = (deg: number, px: number) => this.R * (Math.cos(deg * DEG) + (Math.sin(deg * DEG) * focal) / px);
    return THREE.MathUtils.clamp(Math.max(need(up, 0.31 * free), need(across, 0.31 * w)), this.R * 1.8, this.fitDistance(w / h));
  }

  /** The 2D map's frame for a VMC photo: its extent with room around it; the whole map when it crosses 180°. */
  private photoMapAim(image: VmcImage): [number, number, number] {
    const { west, east, north, south } = image.map.extent;
    let box = WORLD;
    if (east > west && east - west < 360) {
      const x = (west + east) / 2;
      const y = (north + south) / 2;
      const w = (east - west) / 1.25;
      const h = (north - south) / 1.25;
      box = [x - w, x + w, y - h, y + h];
    }
    const c = this.canvasRef.nativeElement;
    const rect = this.usableRect(c.clientWidth, c.clientHeight);
    const f = this.mapFrameAt((box[0] + box[1]) / 2, (box[2] + box[3]) / 2, this.fitUpp(box, rect));
    return [f.x, f.y, Math.log(f.upp)];
  }

  private drawGlobe(dt: number): void {
    if (this.flight) {
      this.flight.t = Math.min(1, this.flight.t + dt / 1.4);
      const k = this.flight.t < 0.5 ? 4 * this.flight.t ** 3 : 1 - (-2 * this.flight.t + 2) ** 3 / 2;
      // Interpolate direction and altitude separately so the path arcs around the planet
      const r = THREE.MathUtils.lerp(this.flight.from.length(), this.flight.to.length(), k);
      this.tmpV.copy(this.flight.from).normalize().lerp(this.tmpN.copy(this.flight.to).normalize(), k).normalize();
      this.camera.position.copy(this.tmpV.multiplyScalar(r));
      if (this.flight.t >= 1) this.flight = null;
    }

    this.updateOrbitRotateSpeed();
    this.controls.update();
    // The layers lie a fraction of a percent above each other: from far away a fixed, very close near plane leaves too
    // little depth precision to tell them apart, and specks of ground show through (small globe on a phone)
    const near = Math.max(0.005, (this.camera.position.length() - this.R * 1.05) * 0.5);
    if (Math.abs(near - this.camera.near) > 0.02 * this.camera.near) {
      this.camera.near = near;
      this.camera.updateProjectionMatrix();
    }
    // Where the view is centred, for the mini-map (the inverse of latLonToVec)
    const eye = this.camera.position;
    const lon = Math.atan2(eye.z, -eye.x) / DEG - 180;
    this.globeView.look(Math.asin(eye.y / eye.length()) / DEG, lon < -180 ? lon + 360 : lon);
    this.updateSunDir();
    if (this.marsMat) this.marsMat.uniforms['uGrid'].value = 1;
    // Screen size of a degree of the surface straight below the camera (CSS px)
    const under = this.camera.position.length() - this.R;
    const height = this.canvasRef.nativeElement.clientHeight;
    this.setContourDetail((this.R * DEG * height * this.camera.zoom) / (2 * Math.tan((this.camera.fov / 2) * DEG) * under));
    // 0.5° cloud cells are ~30 km wide: fade them out when zoomed onto a rover so the traverse shows
    if (this.cloudMat) {
      const alt = this.camera.position.length() - this.R;
      this.cloudMat.uniforms['uNearFade'].value = THREE.MathUtils.smoothstep(alt, 0.35, 2.2);
    }

    this.stepDays();

    this.stars?.position.copy(this.camera.position);
    if (this.stepWind()) this.syncWind();
    this.wind?.update(dt);
    this.updateSplit();
    this.renderer.render(this.scene, this.camera);
    this.updateMarkers();
  }

  private handleResize(): void {
    const canvas = this.canvasRef.nativeElement;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    this.applyViewOffset(w, h);
    this.renderer.setSize(w, h, false);
    this.wind?.setViewport(w, h);
    if (this.mapOn) {
      // Keep what the user is looking at; otherwise frame the last asked area again in the new free space
      const cur = this.currentMapFrame();
      if (this.mapMoved && cur) this.applyMapFrame(cur);
      else this.frameBox(this.mapBox, false);
    }
    // The dock and the side windows arrive after the first frame: the link's camera is put back on the new layout
    if (this.camLink.holds && !this.camLink.moved) this.applyLinkCamera();
    this.requestRender();
  }

  // ------------------------------------------------------------------ 2D map

  /**
   * The 2D map reuses the globe's materials on one equirectangular plane (360 x 180 world units = degrees),
   * seen by an orthographic camera with pan/zoom MapControls.
   */
  private initMap(canvas: HTMLCanvasElement): void {
    const geo = new THREE.PlaneGeometry(360, 180, 1, 1);
    this.disposables.push(geo);
    const planet = new THREE.Mesh(geo, this.marsMat);
    const clouds = new THREE.Mesh(geo, this.cloudMat);
    clouds.position.z = 0.01;
    clouds.renderOrder = 1;
    this.mapGroup.add(planet, clouds, this.mapTrackGroup);
    this.mapGroup.visible = false;
    this.scene.add(this.mapGroup);

    this.orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 1000);
    this.orthoCam.position.set(0, 0, 500);
    this.mapControls = new MapControls(this.orthoCam, canvas);
    this.mapControls.enableRotate = false;
    this.mapControls.screenSpacePanning = true;
    this.mapControls.zoomToCursor = true;
    this.mapControls.enableDamping = true;
    this.mapControls.dampingFactor = 0.16;
    this.mapControls.enabled = false;
    this.mapControls.addEventListener('start', () => {
      this.mapTween = null;
      this.mapMoved = true;
    });
    this.mapControls.addEventListener('change', () => this.requestRender());
  }

  private setView(view: string): void {
    const map = view === 'map';
    const entered = map && !this.mapOn;
    this.mapOn = map;
    this.globeGroup.visible = !map;
    this.mapGroup.visible = map;
    this.controls.enabled = !map;
    this.mapControls.enabled = map;
    this.overlayRef.nativeElement.style.display = map ? '' : 'none';
    this.canvasRef.nativeElement.classList.toggle('is-map', map);
    if (entered) {
      this.overlayKey = '';
      this.frameBox(WORLD, false);
    } else if (!map && this.cloudMat) {
      this.cloudMat.uniforms['uNearFade'].value = 1;
    }
    this.syncWind();
    this.requestRender();
  }

  /** Screen area not covered by the header and the dock (CSS px). */
  private usableRect(w: number, h: number): { l: number; t: number; r: number; b: number } {
    const dock = document.querySelector('.dock-wrap')?.getBoundingClientRect();
    // Margins leave room for the map's ruler: latitudes left, longitudes below
    const mobile = isAtMost('mobile');
    const l = mobile ? 40 : 56;
    const b = (dock && dock.top > h * 0.35 ? dock.top - 12 : h - 16) - 16;
    // On wide screens the IMAGE and PROFILE windows stand at the right
    const card = mobile ? undefined : document.querySelector('app-side-windows:not(.compact)')?.getBoundingClientRect();
    return { l, t: 76, r: card?.width ? card.left - 24 : w - (mobile ? 12 : l), b };
  }

  /** Degrees per px at which the box fits the usable area. */
  private fitUpp(box: MapBox, rect: { l: number; t: number; r: number; b: number }): number {
    return Math.max((box[1] - box[0]) / Math.max(80, rect.r - rect.l), (box[3] - box[2]) / Math.max(80, rect.b - rect.t)) * 1.02;
  }

  /** Fit a lon/lat box into the usable screen area (optionally animated). */
  private frameBox(box: MapBox, animate: boolean): void {
    const canvas = this.canvasRef.nativeElement;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    this.mapBox = box;
    this.mapMoved = false;
    const rect = this.usableRect(w, h);
    this.moveMap((box[0] + box[1]) / 2, (box[2] + box[3]) / 2, this.fitUpp(box, rect), animate);
  }

  /** Centre the 2D map on a place, zooming in to at least `upp` degrees per px. */
  private panMap(lat: number, lon: number, upp: number): void {
    this.mapMoved = true;
    const cur = this.currentMapFrame();
    this.moveMap(lon, lat, Math.max(MAP_MIN_UPP, Math.min(upp, cur?.upp ?? upp)), true);
  }

  /** Put (lon, lat) in the middle of the usable area at `upp` degrees per px. */
  private moveMap(lon: number, lat: number, upp: number, animate: boolean): void {
    const canvas = this.canvasRef.nativeElement;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const to = this.mapFrameAt(lon, lat, upp);
    const cur = this.currentMapFrame();
    if (animate && cur) this.mapTween = { from: cur, to, t: 0 };
    else {
      this.mapTween = null;
      this.applyMapFrame(to);
    }
    this.requestRender();
  }

  /** The camera frame that puts (lon, lat) in the middle of the usable area at `upp` degrees per px. */
  private mapFrameAt(lon: number, lat: number, upp: number): { x: number; y: number; upp: number } {
    const canvas = this.canvasRef.nativeElement;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const rect = this.usableRect(w, h);
    const x = lon - ((rect.l + rect.r) / 2 - w / 2) * upp;
    const y = lat + ((rect.t + rect.b) / 2 - h / 2) * upp;
    return this.limitMap({ x, y, upp }, w, h);
  }

  /**
   * Keep the view on the map: along each axis the usable area may not show anything past the map's edge; when the
   * whole axis fits, the map stays centred in the usable area.
   */
  private limitMap(f: { x: number; y: number; upp: number }, w: number, h: number): { x: number; y: number; upp: number } {
    const rect = this.usableRect(w, h);
    const ox = ((rect.l + rect.r) / 2 - w / 2) * f.upp;
    const oy = -((rect.t + rect.b) / 2 - h / 2) * f.upp;
    const freeX = Math.max(0, 180 - ((rect.r - rect.l) / 2) * f.upp);
    const freeY = Math.max(0, 90 - ((rect.b - rect.t) / 2) * f.upp);
    return { x: THREE.MathUtils.clamp(f.x + ox, -freeX, freeX) - ox, y: THREE.MathUtils.clamp(f.y + oy, -freeY, freeY) - oy, upp: f.upp };
  }

  private currentMapFrame(): { x: number; y: number; upp: number } | null {
    const c = this.orthoCam;
    if (!c || !this.mapW) return null;
    return { x: c.position.x, y: c.position.y, upp: (c.right - c.left) / c.zoom / this.mapW };
  }

  private applyMapFrame(f: { x: number; y: number; upp: number }): void {
    const canvas = this.canvasRef.nativeElement;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const c = this.orthoCam;
    this.mapW = w;
    c.left = (-w / 2) * f.upp;
    c.right = (w / 2) * f.upp;
    c.top = (h / 2) * f.upp;
    c.bottom = (-h / 2) * f.upp;
    c.zoom = 1;
    c.position.set(f.x, f.y, 500);
    c.updateProjectionMatrix();
    // Zoom out no further than the whole map, in no further than MAP_MIN_UPP
    this.mapControls.minZoom = f.upp / this.fitUpp(WORLD, this.usableRect(w, h));
    this.mapControls.maxZoom = f.upp / MAP_MIN_UPP;
    this.mapControls.target.set(f.x, f.y, 0);
    this.mapControls.update();
  }

  private drawMap(dt: number): void {
    if (this.mapTween) {
      const tw = this.mapTween;
      tw.t = Math.min(1, tw.t + dt / 0.7);
      const k = tw.t < 0.5 ? 4 * tw.t ** 3 : 1 - (-2 * tw.t + 2) ** 3 / 2;
      // Interpolate scale geometrically so zooming feels even
      const upp = Math.exp(THREE.MathUtils.lerp(Math.log(tw.from.upp), Math.log(tw.to.upp), k));
      this.applyMapFrame({ x: THREE.MathUtils.lerp(tw.from.x, tw.to.x, k), y: THREE.MathUtils.lerp(tw.from.y, tw.to.y, k), upp });
      if (tw.t >= 1) this.mapTween = null;
    } else {
      this.mapControls.update();
      this.clampMap();
    }
    this.sunDir.copy(this.mapSun);
    if (this.marsMat) this.marsMat.uniforms['uGrid'].value = 0;
    this.setContourDetail(1 / (this.currentMapFrame()?.upp ?? 1));
    if (this.cloudMat) this.cloudMat.uniforms['uNearFade'].value = 1;
    this.stepDays();
    if (this.stepWind()) this.syncWind();
    this.wind?.update(dt);
    this.updateSplit();
    this.orthoCam.updateMatrixWorld();
    this.renderer.render(this.scene, this.orthoCam);
    this.updateMarkers();
    this.updateOverlay();
  }

  /** After a drag or a wheel step: pull the view back onto the map. */
  private clampMap(): void {
    const cur = this.currentMapFrame();
    if (!cur) return;
    const canvas = this.canvasRef.nativeElement;
    const to = this.limitMap(cur, canvas.clientWidth, canvas.clientHeight);
    const c = this.orthoCam;
    if (Math.abs(to.x - c.position.x) > 1e-6 || Math.abs(to.y - c.position.y) > 1e-6) {
      c.position.x = to.x;
      c.position.y = to.y;
      this.mapControls.target.set(to.x, to.y, 0);
      c.updateMatrixWorld();
    }
  }

  private textCtx?: CanvasRenderingContext2D | null;
  /** Width of the scale bar and its label, which marker labels keep clear of. */
  private scaleW = 170;

  /** Width of a letterspaced capitals label, for keeping landmark names apart. */
  private capsWidth(text: string, size: number, spacingEm: number): number {
    this.textCtx ??= document.createElement('canvas').getContext('2d');
    if (!this.textCtx) return text.length * size * 0.8;
    this.textCtx.font = `600 ${size}px ${displayFont()}`;
    return this.textCtx.measureText(text.toUpperCase()).width + text.length * size * spacingEm;
  }

  /**
   * The 2D map's drawing over the data: framed neatline, graticule, ruler with degree labels, landmark names and a
   * scale bar. Redrawn only when the view or the labels change.
   */
  private updateOverlay(): void {
    const canvas = this.canvasRef.nativeElement;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const cur = this.currentMapFrame();
    if (!cur) return;
    const c = this.orthoCam;
    const upp = cur.upp;
    const t = this.i18n.t();
    // The pins' names are part of the key: they can be measured after the first drawing
    const key = `${this.markerBoxes.map(b => Math.round(b[0]) + ',' + Math.round(b[2])).join(';')}|${t.htmlLang}|${c.position.x.toFixed(3)}|${c.position.y.toFixed(3)}|${upp.toFixed(5)}|${w}|${h}|${this.markers.length}|${document.fonts.status}`;
    if (key === this.overlayKey) return;
    this.overlayKey = key;

    const sx = (lon: number) => (lon - c.position.x) / upp + w / 2;
    const sy = (lat: number) => h / 2 - (lat - c.position.y) / upp;
    const rect = this.usableRect(w, h);
    // The whole map's edges, the part of it that is on screen, and the part the header and dock leave free
    const edge = { l: sx(-180), r: sx(180), t: sy(90), b: sy(-90) };
    const map = { l: Math.max(0, edge.l), r: Math.min(w, edge.r), t: Math.max(0, edge.t), b: Math.min(h, edge.b) };
    const vis = { l: Math.max(map.l, rect.l), r: Math.min(map.r, rect.r), t: Math.max(map.t, rect.t), b: Math.min(map.b, rect.b) };
    // A ruler sits outside the map where the map's own edge is in view, else just inside the free area
    const out = { l: edge.l >= rect.l - 1, r: edge.r <= rect.r + 1, t: edge.t >= rect.t - 1, b: edge.b <= rect.b + 1 };

    // Grid step: the finest one whose lines stay at least 70 px apart; the ruler has five ticks to a step
    const step = [1, 2, 5, 10, 15, 30, 60, 90].find(st => st / upp >= 70) ?? 90;
    const minor = step === 15 || step === 60 || step === 90 ? step / 3 : step / 5;
    const fmtLat = (v: number) => `${Math.abs(v)}°${v > 0 ? 'N' : v < 0 ? 'S' : ''}`;
    const fmtLon = (v: number) => `${(((v % 360) + 360) % 360).toFixed(0)}°E`;
    const n = (v: number) => v.toFixed(1);
    const line = (cls: string, x1: number, y1: number, x2: number, y2: number) => `<line class="${cls}" x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}"/>`;
    const onStep = (v: number) => Math.abs(v / step - Math.round(v / step)) < 1e-6;
    const parts: string[] = [];

    // Graticule (equator and prime meridian dashed, with a cross where they meet), running on faintly beyond the
    // map, then the lit frame
    const OUTSIDE = 34;
    for (let lon = -180 + step; lon < 180; lon += step) {
      const x = sx(lon);
      if (x <= map.l || x >= map.r) continue;
      parts.push(line(lon === 0 ? 'g g--axis' : 'g', x, map.t, x, map.b));
      if (edge.t > 0) parts.push(line('g g--out', x, edge.t - OUTSIDE, x, edge.t));
      if (edge.b < h) parts.push(line('g g--out', x, edge.b, x, edge.b + OUTSIDE));
    }
    for (let lat = -Math.floor(89 / step) * step; lat < 90; lat += step) {
      const y = sy(lat);
      if (y <= map.t || y >= map.b) continue;
      parts.push(line(lat === 0 ? 'g g--axis' : 'g', map.l, y, map.r, y));
      if (edge.l > 0) parts.push(line('g g--out', edge.l - OUTSIDE, y, edge.l, y));
      if (edge.r < w) parts.push(line('g g--out', edge.r, y, edge.r + OUTSIDE, y));
    }
    const x0 = sx(0);
    const y0 = sy(0);
    if (x0 > map.l && x0 < map.r && y0 > map.t && y0 < map.b) parts.push(line('cross', x0 - 7, y0, x0 + 7, y0), line('cross', x0, y0 - 7, x0, y0 + 7));
    parts.push(this.tableLight(edge));
    const box = `x="${n(edge.l)}" y="${n(edge.t)}" width="${n(edge.r - edge.l)}" height="${n(edge.b - edge.t)}"`;
    parts.push(`<rect class="edge-glow" ${box}/><rect class="edge" ${box}/>`);

    // Ruler: longitude ticks above and below, latitude ticks left and right; degrees below and left
    // Inside the map (zoomed) the ticks need their own axis line; outside, the map's frame is that line
    if (!out.b) parts.push(line('rt', vis.l, vis.b, vis.r, vis.b));
    if (!out.t) parts.push(line('rt', vis.l, vis.t, vis.r, vis.t));
    if (!out.l) parts.push(line('rt', vis.l, vis.t, vis.l, vis.b));
    if (!out.r) parts.push(line('rt', vis.r, vis.t, vis.r, vis.b));
    for (let i = Math.ceil(-180 / minor); i <= 180 / minor; i++) {
      const lon = i * minor;
      const x = sx(lon);
      if (x < vis.l - 0.5 || x > vis.r + 0.5) continue;
      const major = onStep(lon);
      const len = major ? 8 : 4;
      parts.push(line(major ? 'rt rt--major' : 'rt', x, vis.b, x, vis.b + (out.b ? len : -len)));
      parts.push(line(major ? 'rt rt--major' : 'rt', x, vis.t, x, vis.t + (out.t ? -len : len)));
      if (major && x > vis.l + (out.b ? 2 : 56) && x < vis.r - (out.b ? 2 : 20)) {
        parts.push(`<text class="gl" x="${n(x)}" y="${n(out.b ? vis.b + 20 : vis.b - 12)}" text-anchor="middle">${fmtLon(lon)}</text>`);
      }
    }
    for (let i = Math.ceil(-90 / minor); i <= 90 / minor; i++) {
      const lat = i * minor;
      const y = sy(lat);
      if (y < vis.t - 0.5 || y > vis.b + 0.5) continue;
      const major = onStep(lat);
      const len = major ? 8 : 4;
      parts.push(line(major ? 'rt rt--major' : 'rt', vis.l, y, vis.l + (out.l ? -len : len), y));
      parts.push(line(major ? 'rt rt--major' : 'rt', vis.r, y, vis.r + (out.r ? len : -len), y));
      if (major && y > vis.t + 6 && y < vis.b - (out.b ? 4 : 30)) {
        parts.push(`<text class="gl" x="${n(out.l ? vis.l - 11 : vis.l + 11)}" y="${n(y + 4)}" text-anchor="${out.l ? 'end' : 'start'}">${fmtLat(lat)}</text>`);
      }
    }

    // Scale bar, top right of the free map area. East-west distances shrink with latitude in this projection, so
    // the bar is for the latitude in the middle of the view and says so
    const midLat = Math.round(THREE.MathUtils.clamp(c.position.y + (h / 2 - (vis.t + vis.b) / 2) * upp, -80, 80) / 5) * 5;
    const kmPerPx = upp * KM_PER_DEG * Math.cos(midLat * DEG);
    const target = Math.min(180, (vis.r - vis.l) * 0.22) * kmPerPx;
    const nice = [25, 50, 100, 200, 500, 1000, 2000, 5000].reduce((best, v) => (v <= target ? v : best), 25);
    const len = nice / kmPerPx;
    const note = midLat === 0 ? t.map.scaleEquator : t.map.scaleAt.replace('{lat}', fmtLat(midLat));
    const label = `${new Intl.NumberFormat(t.htmlLang).format(nice)} km ${note}`;
    const barR = vis.r - 14;
    const barY = vis.t + 28;
    const barW = Math.max(len, label.length * 6.7);
    this.scaleW = barW;
    // The scale bar and, where it lies over the map, the ruler are kept clear as well
    const taken: Box[] = [...this.markerBoxes, [barR - barW - 6, vis.t, vis.r, barY + 10]];
    // The names of the detected shapes keep clear of the landmark names
    this.featureBoxes = [];
    if (!out.b) taken.push([vis.l, vis.b - 28, vis.r, vis.b]);
    if (!out.l) taken.push([vis.l, vis.t, vis.l + 44, vis.b]);

    // Landmarks: only the major ones until zoomed in; a name that would cover another label is left out
    // On the phone's small map a name also keeps a margin from the pins and their names
    const air = isAtMost('mobile') ? 10 : 0;
    const crowded = this.markerBoxes.map(([l, t2, r, b]): Box => [l - air, t2 - air, r + air, b + air]);
    for (const f of [...FEATURES].sort((a, b) => Number(!!b.major) - Number(!!a.major))) {
      if (!f.major && upp > 0.16) continue;
      const x = sx(f.lon);
      const y = sy(f.lat);
      if (x < vis.l || x > vis.r || y < vis.t || y > vis.b) continue;
      const area = AREA_NAME.test(f.name);
      const size = f.major ? 11.5 : 11;
      const tw = this.capsWidth(f.name, size, area ? 0.24 : 0.06);
      const free = (b: Box) => b[0] >= vis.l + 2 && b[2] <= vis.r - 2 && b[1] >= map.t && b[3] <= map.b && !taken.some(o => hits(b, o)) && !(air && crowded.some(o => hits(b, o)));
      // Areas: centred on the place (or a line above or below it). Summits: beside their mark
      const spots: { box: Box; tx: number; ty: number; anchor: string }[] = area
        ? [0, -14, 14].map(dy => ({ box: [x - tw / 2, y + dy - 8, x + tw / 2, y + dy + 8] as Box, tx: x, ty: y + dy + 4, anchor: 'middle' }))
        : [
            { box: [x - 4, y - 8, x + 8 + tw, y + 8] as Box, tx: x + 8, ty: y + 4, anchor: 'start' },
            { box: [x - 8 - tw, y - 8, x + 4, y + 8] as Box, tx: x - 8, ty: y + 4, anchor: 'end' }
          ];
      const spot = spots.find(s => free(s.box));
      if (!spot) continue;
      taken.push(spot.box);
      this.featureBoxes.push(spot.box);
      const mark = area ? '' : `<path d="M${n(x)} ${n(y - 3.5)}l3.5 6h-7z"/>`;
      parts.push(
        `<g class="f${f.major ? ' f--major' : ''}${area ? ' f--area' : ''}">${mark}<text x="${n(spot.tx)}" y="${n(spot.ty)}" text-anchor="${spot.anchor}">${f.name}</text></g>`
      );
    }
    parts.push(
      `<g class="sb">${line('', barR - len, barY, barR, barY)}${line('', barR - len, barY - 5, barR - len, barY + 1)}` +
        `${line('', barR - len / 2, barY - 3, barR - len / 2, barY)}${line('', barR, barY - 5, barR, barY + 1)}` +
        `<text x="${n(barR)}" y="${n(barY - 9)}" text-anchor="end">${label}</text></g>`
    );
    const svg = this.overlayRef.nativeElement;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.innerHTML = parts.join('');
  }

  /** Light along the map's frame, falling off softly into the map and further out of it. */
  private tableLight(e: { l: number; r: number; t: number; b: number }): string {
    // Narrower round a small map (phones)
    const IN = Math.min(26, (e.b - e.t) * 0.08);
    const OUT = Math.min(44, (e.b - e.t) * 0.18);
    // Gradients in the box's own units, from the frame (offset 0) away from it
    const dirs = { down: 'x1="0" y1="0" x2="0" y2="1"', up: 'x1="0" y1="1" x2="0" y2="0"', right: 'x1="0" y1="0" x2="1" y2="0"', left: 'x1="1" y1="0" x2="0" y2="0"' };
    const defs = Object.entries(dirs)
      .map(([id, d]) => `<linearGradient id="lit-${id}" ${d}><stop offset="0" class="lit" stop-opacity="1"/><stop offset="0.35" class="lit" stop-opacity="0.35"/><stop offset="1" class="lit" stop-opacity="0"/></linearGradient>`)
      .join('');
    // Each side is a trapezoid, so the light mitres at the corners
    const band = (cls: string, dir: keyof typeof dirs, pts: number[][]) =>
      `<polygon class="${cls}" fill="url(#lit-${dir})" points="${pts.map(p => p.map(v => v.toFixed(1)).join(',')).join(' ')}"/>`;
    // The four sides of the ring between the frame and the box `d` outside it (negative: inside)
    const ring = (cls: string, d: number, [top, bottom, left, right]: (keyof typeof dirs)[]) =>
      band(cls, top, [[e.l, e.t], [e.r, e.t], [e.r + d, e.t - d], [e.l - d, e.t - d]]) +
      band(cls, bottom, [[e.l, e.b], [e.r, e.b], [e.r + d, e.b + d], [e.l - d, e.b + d]]) +
      band(cls, left, [[e.l, e.t], [e.l, e.b], [e.l - d, e.b + d], [e.l - d, e.t - d]]) +
      band(cls, right, [[e.r, e.t], [e.r, e.b], [e.r + d, e.b + d], [e.r + d, e.t - d]]);
    return `<defs>${defs}</defs>` + ring('lit-in', -IN, ['down', 'up', 'right', 'left']) + ring('lit-out', OUT, ['up', 'down', 'left', 'right']);
  }

  /** Camera distance at which the whole planet (plus a margin) fits the narrower field of view. */
  private fitDistance(aspect: number): number {
    const halfV = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const halfH = Math.atan(Math.tan(halfV) * aspect);
    return (this.R * 1.18) / Math.sin(Math.min(halfV, halfH));
  }

  /** Shift the rendered globe up so the bottom dock covers less of it (rotation still pivots on the planet). */
  private applyViewOffset(w: number, h: number): void {
    // Frame the planet between the header (~64 px) and the dock, shrinking it when the dock is tall
    const mobile = isAtMost('mobile');
    const bottom = mobile ? 0 : this.state.stageInsetBottom();
    // Short screens: the header sits higher, and the planet may get smaller to stay whole above the dock
    const short = this.screen.short();
    const top = short ? 52 : 64;
    const shiftY = bottom ? Math.max(Math.round(h * 0.09), Math.round((bottom - top) / 2)) : Math.round(h * (mobile ? 0.14 : 0.09));
    this.camera.zoom = bottom ? Math.min(1, Math.max(short ? 0.4 : 0.62, (h - bottom - top) / (h * 0.87))) : 1;
    this.camera.setViewOffset(w, h, 0, shiftY, w, h);
    this.camera.updateProjectionMatrix();
    // The planet as it sits in this window before anyone zooms: what the windows beside it keep clear of
    const rim = Math.tan(Math.asin(this.R / this.fitDistance(w / (h || 1)))) / Math.tan((this.camera.fov / 2) * DEG);
    this.globeView.home.set({ cx: w / 2, cy: h / 2 - shiftY, r: Math.round((h / 2) * this.camera.zoom * rim), height: h });
  }
}
