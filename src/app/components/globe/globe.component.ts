/*
 * Atmosphere rim shading adapted from Seismoscope-View (MIT), https://github.com/loopfreeltd/Seismoscope-View
 * Copyright (c) 2026 Seismoscope Contributors. Permission is hereby granted, free of charge, to any person
 * obtaining a copy of this software, subject to the MIT License (see the design-system README).
 *
 * Basemap: HRSC/MOLA blended hillshade, USGS Astrogeology (public domain).
 * Clouds: MRO MARCI water-ice optical depth, MSSS/SSI (Wolff et al. 2019, Icarus 332, 24-49).
 * Wind streaks: NASA Ames Mars Climate Modeling Center FV3 Mars GCM, Beta Output Release 1 (doi:10.25966/rjgg-r639), modelled not measured.
 */
import {
  AfterViewInit,
  Component,
  computed,
  ElementRef,
  NgZone,
  OnDestroy,
  ViewChild,
  effect,
  inject
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { MapControls } from 'three/examples/jsm/controls/MapControls.js';
import { FEATURES, MapBox, WORLD } from '../../core/constants/map-places';
import { ThemeService } from '@kmd/design-system/services/theme.service';
import { isAtMost } from '@kmd/design-system/utils/breakpoints';
import { CloudsDataService } from '../../core/services/clouds-data.service';
import { MarsStateService } from '../../core/services/mars-state.service';
import { RoversService } from '../../core/services/rovers.service';
import { WindLevel, WindService } from '../../core/services/wind.service';
import { WindLayer } from './wind.layer';
import { I18nService } from '../../core/i18n/i18n.service';
import { LANDERS } from '../../core/constants/landers';
import { FLAGS, OBJECT_FLAGS } from '../../core/constants/flags';
import { BaselineWindow, DatasetMeta, Frame, Species } from '../../core/models/clouds.model';
import { CLIMATOLOGY_MODES, compose, windowIndices } from '../../core/utils/compose';
import { BASEMAPS, BaselineInfo, DEFAULT_START, STYLES } from '../../core/services/mars-state.service';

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

type MarkerKind = 'rover' | 'lander';

type Box = [number, number, number, number]; // left, top, right, bottom
const hits = (a: Box, b: Box) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

/** Kilometres per degree on Mars, and the closest 2D map zoom (degrees per CSS px). */
const KM_PER_DEG = 59.2;
const MAP_MIN_UPP = 0.04;

const DEG = Math.PI / 180;
/** Every dataset shares the 0.5° grid written by scripts/lib/grid.mjs. */
const GRID_W = 720;
const GRID_H = 360;
/** Crossfade between two daily maps: seconds for a manual step, share of one day's interval while playing (capped), reduced motion. */
/** Days (today + previous) kept visible while playing in Raw mode. */
const PERSIST_DAYS = 3;
const FADE_MANUAL_S = 0.35;
const FADE_PLAY_SHARE = 0.85; // while playing, morph over most of each day's interval
const FADE_MAX_S = 1.7; // 0.5x: 1.7 s of a 2 s day, 1x: 0.85 s
const FADE_REDUCED_S = 0.12;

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

  private readonly ngZone = inject(NgZone);
  private readonly theme = inject(ThemeService);
  private readonly data = inject(CloudsDataService);
  private readonly state = inject(MarsStateService);
  private readonly roversSvc = inject(RoversService);
  private readonly i18n = inject(I18nService);
  private readonly windSvc = inject(WindService);

  private readonly R = 10;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private controls!: OrbitControls;
  private marsMat?: THREE.ShaderMaterial;
  private cloudMat?: THREE.ShaderMaterial;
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

  /**
   * Frame textures crossfaded A -> B: R = display value of the selected species, G = valid,
   * B = cap (255 observed, 128 estimated), A = quality (255 observed that day, lower = gap fill).
   */
  private texA?: THREE.DataTexture;
  private texB?: THREE.DataTexture;
  /** Polar cap textures crossfaded A -> B: R = cap fraction, G = 10-day edge change (128 = none). */
  private capA?: THREE.DataTexture;
  private capB?: THREE.DataTexture;
  /** Comparison dataset's day (right of the divider), same layout as texA/texB. */
  private compTex?: THREE.DataTexture;
  private compareSeq = 0;
  /** The UV-colour picture of the shown day (RGBA, premultiplied; alpha 0 = not observed). */
  private imgTex?: THREE.DataTexture;
  private readonly imgCache = new Map<string, Promise<Uint8Array>>();
  private fade = 1;
  /** Real seconds since the previous frame (not capped like the animation dt): drives playback and the crossfade. */
  private clockDt = 1 / 60;
  /** Bumped by every frame request so a slow (older) request never overwrites a newer one. */
  private requestSeq = 0;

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
  private handledFocus = 0;
  private markers: Marker[] = [];
  private flight: { from: THREE.Vector3; to: THREE.Vector3; t: number } | null = null;

  private readonly sunDir = new THREE.Vector3(0.68, 0.34, 0.65).normalize();
  private readonly tmpV = new THREE.Vector3();
  private readonly tmpN = new THREE.Vector3();
  private readonly camDir = new THREE.Vector3();
  private readonly onResize = () => this.handleResize();

  // ---- split-screen comparison (template)
  readonly compareOn = computed(() => !!this.data.compareMeta() || this.state.comparePin() !== null);
  /** Pinned-day comparison (same dataset on both sides) rather than another dataset. */
  readonly pinMode = computed(() => this.state.comparePin() !== null);
  readonly splitPct = computed(() => this.state.split() * 100);
  /** "5 Jul 2021 · Ls 120.4°" for a frame of the current dataset. */
  private dayLabel(index: number | null): string {
    const f = index === null ? null : this.data.frames()[index];
    if (!f) return '';
    const date = new Intl.DateTimeFormat(this.i18n.t().htmlLang, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(f.date));
    return `${date} · Ls ${f.ls.toFixed(0)}°`;
  }
  readonly leftName = computed(() => {
    if (this.pinMode()) return this.dayLabel(this.state.frameIndex());
    const id = this.state.datasetId();
    return id ? (this.i18n.t().datasetShort[id] ?? id) : '';
  });
  readonly rightName = computed(() => {
    if (this.pinMode()) return `${this.i18n.t().comparePinned} ${this.dayLabel(this.state.comparePin())}`;
    const id = this.data.compareMeta()?.id;
    return id ? (this.i18n.t().datasetShort[id] ?? id) : '';
  });
  readonly pinPrevOk = computed(() => (this.state.comparePin() ?? 0) > 0);
  readonly pinNextOk = computed(() => (this.state.comparePin() ?? 0) < this.state.frameCount() - 1);
  readonly pinLabels = computed(() => ({ prev: this.i18n.t().comparePinPrev, next: this.i18n.t().comparePinNext }));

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

  private handledReset = 0;

  // ---- modelled wind streaks (loaded the first time the layer is switched on)
  private wind?: WindLayer;
  private windU = new Float32Array(0);
  private windV = new Float32Array(0);
  private windKey = '';
  /** What the layer should show, written by the effect and read by syncWind (also from setView). */
  private windWant = { on: false, level: 'sfc' as WindLevel, ls: 90 };
  private motionMq?: MediaQueryList;
  private readonly onMotion = () => {
    this.wind?.setReduced(!!this.motionMq?.matches);
    this.requestRender();
  };
  /** A hidden tab draws nothing and the streaks must not keep the loop alive; wake it when it is back. */
  private readonly onVisibility = () => {
    if (document.hidden) return;
    this.lastTime = 0;
    this.requestRender();
  };

  constructor() {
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

    // Recompose the day whenever the index, the dataset, the gap mode or the window changes
    effect(() => {
      const i = this.state.frameIndex();
      this.state.gapMode();
      this.state.windowDays();
      this.state.playing(); // Raw shows the previous days fading out only while playing
      this.state.species();
      this.state.baselineOn();
      this.state.baselineWindow();
      this.state.reloadNonce();
      this.data.meta();
      if (this.data.status() === 'ready' && this.renderer) void this.showFrame(i);
    });

    effect(() => this.applyLook());

    effect(() => {
      this.state.layers();
      this.state.selected();
      this.overlayKey = '';
      if (this.renderer) this.applyOverlays();
    });

    effect(() => {
      const view = this.state.view();
      const status = this.windSvc.status();
      this.windWant = { on: this.state.windOn() && view !== 'heights', level: this.state.windLevel(), ls: this.state.frame()?.ls ?? 90 };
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

    // "Reset view": back to the default framing (globe or whole map). Only a new nonce counts.
    effect(() => {
      const nonce = this.state.resetRequest();
      if (nonce === this.handledReset) return;
      this.handledReset = nonce;
      if (!this.renderer) return;
      this.ngZone.runOutsideAngular(() => {
        if (this.mapOn) this.frameBox(WORLD, true);
        else {
          const c = this.canvasRef.nativeElement;
          const home = DEFAULT_START.camera;
          this.flyTo(home.lat, home.lon, this.fitDistance((c.clientWidth || window.innerWidth) / (c.clientHeight || window.innerHeight || 1)) - this.R);
        }
      });
    });

    // Recompose the comparison dataset's day when anything it depends on changes
    effect(() => {
      const i = this.state.frameIndex();
      this.state.gapMode();
      this.state.windowDays();
      this.state.species();
      this.state.baselineOn();
      this.state.baselineWindow();
      this.data.meta();
      const cmp = this.data.compareMeta();
      const pin = this.state.comparePin();
      if (this.renderer) void this.showCompare(i, cmp, pin);
    });

    effect(() => {
      const view = this.state.view();
      if (this.renderer) this.ngZone.runOutsideAngular(() => this.setView(view));
    });

    effect(() => {
      const rovers = this.roversSvc.rovers();
      this.i18n.t();
      if (this.renderer) this.buildMarkers(rovers);
    });
  }

  ngAfterViewInit(): void {
    this.ngZone.runOutsideAngular(() => {
      this.initScene();
      window.addEventListener('resize', this.onResize);
      document.addEventListener('visibilitychange', this.onVisibility);
      this.syncWind();
      // Settings and a view restored from the URL were set before the scene existed
      this.applyLook();
      this.applyOverlays();
      if (this.state.view() !== 'globe') this.setView(this.state.view());
      this.applyFocus();
      // The globe may be created after the data arrived (landing visit): draw what is already selected
      if (this.data.status() === 'ready') {
        void this.showFrame(this.state.frameIndex());
        void this.showCompare(this.state.frameIndex(), this.data.compareMeta(), this.state.comparePin());
      }
      this.animate(0);
    });
    this.buildMarkers(this.roversSvc.rovers());
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.animId);
    this.animId = 0;
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.motionMq?.removeEventListener('change', this.onMotion);
    this.controls?.dispose();
    this.disposables.forEach(d => d.dispose());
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
    }
    if (this.marsMat) {
      this.marsMat.uniforms['uShowCaps'].value = layers.caps ? 1 : 0;
      this.marsMat.uniforms['uBase'].value = BASEMAPS.indexOf(basemap);
      this.marsMat.uniforms['uPlain'].value.set(this.theme.getTokenColor('surface-muted-strong', '#888888'));
      // 'Nothing' downloads no texture. Otherwise 2048 px first (fast, drawn with the first frame); the 4096 px
      // version replaces it once the first map is up
      if (basemap !== 'none' && !this.reliefRequested) {
        this.reliefRequested = true;
        this.loadBasemap('relief');
      }
      if (basemap === 'topo') this.loadTopo();
    }
    for (const m of this.markers) m.el.hidden = !layers[m.kind === 'rover' ? 'rovers' : 'landers'];
    this.requestRender();
  }

  // ------------------------------------------------------------------ public API

  /** Smoothly orbit the camera to look straight down at a site. */
  flyTo(lat: number, lon: number, altitude = 3.2): void {
    const to = this.latLonToVec(lat, lon, this.R + altitude);
    this.flight = { from: this.camera.position.clone(), to, t: 0 };
    this.requestRender();
  }

  /** A "Focus" button (or an old regional link): frame the box on the 2D map, fly over the place on the globe. */
  private applyFocus(): void {
    const f = this.state.focusRequest();
    if (!f || f.nonce === this.handledFocus) return;
    this.handledFocus = f.nonce;
    if (this.mapOn) {
      this.frameBox(f.box, true);
      return;
    }
    const c = this.canvasRef.nativeElement;
    const full = this.fitDistance((c.clientWidth || 1) / (c.clientHeight || 1)) - this.R;
    const pole = Math.abs(f.lat) > 60;
    // Just short of the pole (the orbit controls cannot look straight down the axis), keeping the current side up
    const lon = pole ? Math.atan2(this.camera.position.z, -this.camera.position.x) / DEG - 180 : f.lon;
    this.flyTo(pole ? Math.sign(f.lat) * 87 : f.lat, lon, full * (pole ? 0.7 : 0.55));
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

  /** Push the wanted wind state (on/off, height, season) into the layer. */
  private syncWind(): void {
    const w = this.wind;
    if (!w) return;
    const idx = this.windSvc.index();
    const want = this.windWant;
    const ready = want.on && this.windSvc.status() === 'ready' && !!idx;
    if (ready && idx) {
      const n = idx.grid.nLon * idx.grid.nLat;
      if (this.windU.length !== n) {
        this.windU = new Float32Array(n);
        this.windV = new Float32Array(n);
        this.windKey = '';
      }
      const key = `${want.level}|${Math.round(want.ls * 4)}`;
      if (key !== this.windKey && this.windSvc.fill(want.level, want.ls, this.windU, this.windV)) {
        const levelChanged = this.windKey.split('|')[0] !== want.level;
        this.windKey = key;
        w.setField(idx.grid.nLon, idx.grid.nLat, idx.grid.step, this.windU, this.windV, idx.levels[want.level].vmax, levelChanged);
      }
    }
    w.show(ready, this.mapOn ? WORLD : null);
    this.requestRender();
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

  private dataTexture(): THREE.DataTexture {
    const t = new THREE.DataTexture(new Uint8Array(GRID_W * GRID_H * 4), GRID_W, GRID_H, THREE.RGBAFormat);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearFilter;
    t.wrapS = THREE.RepeatWrapping;
    t.needsUpdate = true;
    this.disposables.push(t);
    return t;
  }

  private initMars(): void {
    const flat = new THREE.DataTexture(new Uint8Array([200, 200, 200, 255]), 1, 1, THREE.RGBAFormat);
    flat.needsUpdate = true;
    this.disposables.push(flat);
    this.texA = this.dataTexture();
    this.texB = this.dataTexture();
    this.capA = this.dataTexture();
    this.capB = this.dataTexture();
    this.compTex = this.dataTexture();

    this.marsMat = new THREE.ShaderMaterial({
      uniforms: {
        uRelief: { value: flat },
        uTopo: { value: flat },
        uBase: { value: 0 },
        uPlain: { value: new THREE.Color('#888888') },
        uHasTopo: { value: 0 },
        uCapA: { value: this.capA },
        uCapB: { value: this.capB },
        uFade: { value: 1 },
        uShowCaps: { value: 1 },
        uSunDir: { value: this.sunDir }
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
        uniform float uBase; // 0 red, 1 grey, 2 contrast, 3 topography, 4 nothing (plain sphere)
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
        uniform sampler2D uCapA;
        uniform sampler2D uCapB;
        uniform float uFade;
        uniform float uShowCaps;
        uniform vec3 uSunDir;
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewNormal;
        varying vec3 vViewDir;
        void main() {
          float relief = texture2D(uRelief, vUv).r;
          // Hillshade is ~0.8 on flat ground: stretch around it for contrast
          float shade = clamp(0.62 + (relief - 0.8) * 2.4, 0.0, 1.25);
          vec3 col;
          if (uBase > 3.5) {
            col = uPlain;
          } else if (uBase > 2.5 && uHasTopo > 0.5) {
            // Topography: calm hypsometric tint from MOLA elevation, lit by the hillshade
            col = hypsometric(elevationIndex(texture2D(uTopo, vUv).rgb)) * (0.6 + 0.5 * shade);
          } else if (uBase > 1.5) {
            // High contrast: dark rust lowlands, strong relief, so white clouds stand out
            float s = clamp(0.55 + (relief - 0.8) * 4.0, 0.0, 1.4);
            col = mix(vec3(0.22, 0.10, 0.06), vec3(0.78, 0.44, 0.26), smoothstep(0.1, 1.2, s)) * (0.45 + 0.65 * s);
          } else if (uBase > 0.5) {
            // Greyscale: neutral relief, colour comes only from the data layers
            col = vec3(0.30 + 0.34 * shade);
          } else {
            vec3 lowland = vec3(0.60, 0.33, 0.20);
            vec3 highland = vec3(0.80, 0.55, 0.38);
            col = mix(lowland, highland, smoothstep(0.35, 1.05, shade)) * (0.55 + 0.55 * shade);
          }

          vec2 duv = vec2(vUv.x, 1.0 - vUv.y);
          // Polar caps (option B): a steady seasonal cap; only its edge moves. R = cap fraction, G = edge
          // change over 10 days (0.5 = none). The edge band is tinted blue where the cap grows, amber where
          // it retreats, and outlined.
          vec4 ca = texture2D(uCapA, duv);
          vec4 cb = texture2D(uCapB, duv);
          float frac = mix(ca.r, cb.r, uFade);
          float change = (mix(ca.g, cb.g, uFade) - 0.502) * 2.0;
          float ice = smoothstep(0.35, 0.65, frac);
          col = mix(col, vec3(0.94, 0.95, 0.97) * (0.78 + 0.28 * shade), ice * uShowCaps);
          float edge = 1.0 - smoothstep(0.0, 0.45, abs(frac - 0.5));
          float moving = smoothstep(0.015, 0.12, abs(change));
          vec3 edgeCol = change > 0.0 ? vec3(0.30, 0.62, 1.0) : vec3(1.0, 0.58, 0.18);
          col = mix(col, edgeCol, edge * moving * 0.75 * uShowCaps);
          float w = fwidth(frac);
          float outline = 1.0 - smoothstep(0.0, max(w * 1.5, 1e-4), abs(frac - 0.5));
          col = mix(col, vec3(0.30, 0.34, 0.42), outline * 0.55 * uShowCaps * step(0.001, w));

          float diffuse = max(dot(normalize(vNormal), normalize(uSunDir)), 0.0);
          // The plain sphere is only lightly shaded, so its edge still reads as a ball
          col *= mix(0.55 + diffuse * 0.6, 0.85 + diffuse * 0.15, step(3.5, uBase));
          float ndv = clamp(dot(normalize(vViewNormal), normalize(vViewDir)), 0.0, 1.0);
          col = mix(col, vec3(0.93, 0.70, 0.52), pow(1.0 - ndv, 3.0) * 0.35 * (1.0 - step(3.5, uBase)));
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

  private initClouds(): void {
    this.cloudMat = new THREE.ShaderMaterial({
      uniforms: {
        uFrameA: { value: this.texA },
        uFrameB: { value: this.texB },
        uFade: { value: 1 },
        uShowClouds: { value: 1 },
        uSpecies: { value: 0 },
        uPalette: { value: 0 },
        uFrameC: { value: this.compTex },
        uCompare: { value: 0 },
        uSplitPx: { value: 0 },
        uHasData: { value: 0 },
        uImg: { value: null },
        uImagery: { value: 0 },
        uNearFade: { value: 1 },
        uSunDir: { value: this.sunDir }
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
        uniform sampler2D uFrameA;
        uniform sampler2D uFrameB;
        uniform float uFade;
        uniform float uShowClouds;
        uniform float uSpecies; // 0 water ice, 1 CO2 conditions, 2 dust
        uniform float uPalette; // 0 natural, 1 ice, 2 viridis, 3 cividis, 4 bands
        uniform sampler2D uFrameC; // comparison dataset (right of the divider)
        uniform float uCompare;
        uniform float uSplitPx;   // divider position in drawing-buffer pixels
        uniform float uHasData;
        uniform sampler2D uImg;   // UV-colour picture (premultiplied RGBA, same layout as the data grid)
        uniform float uImagery;
        uniform float uNearFade;
        uniform vec3 uSunDir;
        varying vec2 vUv;
        varying vec3 vNormal;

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
        vec3 palette(float x, float species) {
          if (uPalette > 3.5) return bands(x);
          if (uPalette > 2.5) return cividis(x);
          if (uPalette > 1.5) return viridis(x);
          return species > 1.5 ? dustRamp(x) : iceRamp(x);
        }

        // Linear filtering blends texels with empty neighbours: divide by the blended validity.
        // Returns (value, valid, quality); value in display units (1 = dataset display maximum).
        vec3 sampleField(sampler2D a, sampler2D b, vec2 uv) {
          vec4 ta = texture2D(a, uv);
          vec4 tb = texture2D(b, uv);
          float va = ta.g, vb = tb.g;
          float xa = va > 0.01 ? ta.r / va * 1.275 : 0.0;
          float xb = vb > 0.01 ? tb.r / vb * 1.275 : 0.0;
          float qa = va > 0.01 ? ta.a / va : 0.0;
          float qb = vb > 0.01 ? tb.a / vb : 0.0;
          return vec3(mix(xa, xb, uFade), mix(va, vb, uFade), mix(qa, qb, uFade));
        }

        void main() {
          if (uHasData < 0.5 || uShowClouds < 0.5) discard;
          vec2 duv = vec2(vUv.x, 1.0 - vUv.y);
          if (uImagery > 0.5) {
            // False-colour picture: linear filtering blends with unobserved (zero) texels, so divide by alpha
            vec4 ti = texture2D(uImg, duv);
            if (ti.a < 0.03) discard;
            vec3 rgb = pow(clamp(ti.rgb / ti.a, 0.0, 1.0), vec3(2.2));
            float a = smoothstep(0.03, 0.9, ti.a) * 0.97 * uNearFade;
            if (a < 0.01) discard;
            gl_FragColor = vec4(rgb, a);
            #include <colorspace_fragment>
            return;
          }
          bool right = uCompare > 0.5 && gl_FragCoord.x > uSplitPx;
          vec3 c;
          if (right) {
            vec4 tc = texture2D(uFrameC, duv);
            c = vec3(tc.g > 0.01 ? tc.r / tc.g * 1.275 : 0.0, tc.g, tc.g > 0.01 ? tc.a / tc.g : 0.0);
          } else {
            c = sampleField(uFrameA, uFrameB, duv);
          }
          float x = c.x, valid = c.y, q = c.z;
          // Quality 1 = seen that day; older or interpolated fills fade, model fills (< 0.35) are stippled
          float fresh = mix(0.42, 1.0, smoothstep(0.25, 1.0, q));
          float stipple = q < 0.36 && valid > 0.5
            ? (mod(floor(gl_FragCoord.x / 2.0) + floor(gl_FragCoord.y / 2.0), 2.0) < 1.0 ? 1.0 : 0.45)
            : 1.0;
          float light = 0.7 + 0.35 * max(dot(normalize(vNormal), normalize(uSunDir)), 0.0);

          vec3 col;
          float alpha;
          if (uPalette > 0.5) {
            col = palette(x, uSpecies);
            // Near-zero values stay see-through so the surface (and polar ice) shows; values grow opaque
            float body = uPalette > 3.5 ? mix(0.22, 0.88, step(BAND_LO.x, x)) : mix(0.22, 0.88, smoothstep(0.03, 0.35, x));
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
            alpha = pow(k, 0.9) * 0.8 * valid * fresh * stipple;
          } else if (uSpecies > 0.5) {
            // CO2 cloud-forming conditions: violet-blue where the air is at or below the CO2 frost point
            float k = smoothstep(0.35, 1.0, x);
            col = mix(vec3(0.62, 0.66, 0.98), vec3(0.86, 0.90, 1.0), k) * light;
            alpha = k * 0.85 * valid * fresh * stipple;
          } else {
            // Water ice: white clouds
            float k = smoothstep(0.07, 1.0, x);
            col = mix(vec3(0.86, 0.90, 0.98), vec3(1.0), k) * light;
            alpha = pow(k, 0.8) * 0.95 * valid * fresh * stipple;
          }
          // No observation and no fill (polar night, gaps in raw mode): a light veil reads as "unknown"
          float none = 1.0 - smoothstep(0.0, 0.6, valid);
          col = mix(col, vec3(0.16, 0.13, 0.15), none * (1.0 - alpha));
          alpha = max(alpha, none * 0.2);
          alpha *= uNearFade;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col, alpha);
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

  /** Thin dusty limb glow. */
  private initAtmosphere(): void {
    this.atmoMat = new THREE.ShaderMaterial({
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
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          float ndv = clamp(dot(-normalize(vNormalView), normalize(vViewDir)), 0.0, 1.0);
          // ndv is 0 at the shell's outline and about 0.27 where it meets the planet: fade out towards the outside,
          // so the glow has no hard rim
          float glow = pow(smoothstep(0.0, 0.3, ndv), 2.0);
          gl_FragColor = vec4(vec3(0.93, 0.68, 0.48), glow * 0.28);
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

  private async showFrame(index: number): Promise<void> {
    const seq = ++this.requestSeq;
    const meta = this.data.meta();
    if (!meta) return;
    if (meta.imagery) return this.showImagery(meta, index, seq);
    // Baseline: the dataset's own average for this Ls window, shown as is (no gap filling)
    const baseOn = this.state.baselineOn();
    // While playing in Raw, the previous PERSIST_DAYS - 1 days stay visible, fading out, so partial coverage glides
    const persist = !baseOn && this.state.playing() && this.state.gapMode() === 'raw';
    const mode = persist ? 'A' : baseOn ? 'raw' : this.state.gapMode();
    const windowDays = persist ? PERSIST_DAYS : this.state.windowDays();
    // "None" hides the cloud layer; the day is still composed for the polar caps and the timeline
    const species: Species = this.state.species();
    const datasetChanged = this.state.shownIndex() < 0;
    let frames: Frame[];
    let clim = null;
    let baseInfo: BaselineInfo | null = null;
    try {
      if (baseOn) {
        const b = await this.baselineFrameOf(meta, index);
        if (!b) throw new Error('no baseline for this day');
        frames = [b.frame];
        baseInfo = b.info;
      } else {
        const idx = mode === 'A' ? windowIndices(meta, index, windowDays) : [index];
        frames = (await Promise.all(idx.map(i => this.data.frame(i)))).filter((f): f is Frame => !!f);
        if (CLIMATOLOGY_MODES.includes(mode) && species === 'h2o' && frames.length) clim = await this.data.climatology(meta.frames[index].ls);
      }
    } catch (e) {
      console.warn('Could not load frame', index, e);
      if (seq === this.requestSeq) this.ngZone.run(() => this.state.dayError.set(index));
      return;
    }
    // A newer request (another day, mode or dataset) superseded this one while chunks downloaded
    if (seq !== this.requestSeq || !frames.length || this.data.meta() !== meta) return;

    // B becomes A (the outgoing day); the new day is written into the old A and becomes B
    const out = this.texA!;
    this.texA = this.texB;
    this.texB = out;
    const capOut = this.capA!;
    this.capA = this.capB;
    this.capB = capOut;
    const composed = compose({ meta, species, mode, windowDays, frames, clim, persist }, out.image.data as Uint8Array, capOut.image.data as Uint8Array);
    // Persisted cells are not observations of the shown day: the dock keeps the day's own coverage
    const counts = persist ? { ...composed, estimated: 0, missing: composed.total - composed.observed } : composed;
    out.needsUpdate = true;
    capOut.needsUpdate = true;
    // After a dataset switch, show the new data at once rather than crossfading from the old one
    this.fade = datasetChanged ? 1 : 0;
    if (datasetChanged) {
      (this.texA!.image.data as Uint8Array).set(out.image.data as Uint8Array);
      (this.capA!.image.data as Uint8Array).set(capOut.image.data as Uint8Array);
      this.texA!.needsUpdate = true;
      this.capA!.needsUpdate = true;
    }
    if (this.cloudMat) {
      this.cloudMat.uniforms['uFrameA'].value = this.texA;
      this.cloudMat.uniforms['uFrameB'].value = this.texB;
    }
    if (this.marsMat) {
      this.marsMat.uniforms['uCapA'].value = this.capA;
      this.marsMat.uniforms['uCapB'].value = this.capB;
    }
    if (this.cloudMat) {
      this.cloudMat.uniforms['uHasData'].value = 1;
      this.cloudMat.uniforms['uImagery'].value = 0;
      this.cloudMat.uniforms['uFade'].value = this.fade;
    }
    if (this.marsMat) this.marsMat.uniforms['uFade'].value = this.fade;
    this.ngZone.run(() => {
      this.state.baselineInfo.set(baseInfo);
      this.state.coverage.set(counts);
      this.state.dayError.set(null);
      this.state.shownIndex.set(index);
    });
    this.requestRender();
    this.resolveFirstFrame();
    this.prefetchAhead(meta, index);
  }

  /** Once a day is on screen, warm the chunks after it: two ahead while playing, one in the second half of a chunk otherwise. */
  private prefetchAhead(meta: DatasetMeta, index: number): void {
    const info = meta.frames[index];
    if (!info) return;
    const size = meta.chunks[info.chunk]?.frames ?? 8;
    const ahead = this.state.playing() ? 2 : info.slot >= size / 2 ? 1 : 0;
    if (ahead) this.data.prefetchAfter(meta, index, ahead);
  }

  /** A seasonal-baseline "frame": the Ls-window mean planes plus that day's polar caps. */
  private async baselineFrameOf(
    meta: DatasetMeta,
    index: number
  ): Promise<{ frame: Frame; info: BaselineInfo } | null> {
    const win: BaselineWindow = meta.baseline30 ? this.state.baselineWindow() : 10;
    const [day, b] = await Promise.all([this.data.frameOf(meta, index), this.data.baseline(meta, meta.frames[index].ls, win)]);
    if (!day || !b) return null;
    let n = 0;
    let sum = 0;
    for (let i = 0; i < b.frame.count.length; i++) {
      if (b.frame.count[i] !== 255) {
        n++;
        sum += b.frame.count[i];
      }
    }
    return {
      frame: { index, value: b.frame.value, cap: day.cap, capd: day.capd, dust: b.frame.dust, co2: b.frame.co2 },
      info: { lsFrom: b.bin.lsFrom, lsTo: b.bin.lsTo, days: b.bin.days, avgDays: n ? sum / n : 0, window: win, date: b.bin.date }
    };
  }

  /** Decoded, premultiplied RGBA pixels of one UV-colour picture (small cache; the browser caches the file). */
  private loadImagery(meta: DatasetMeta, index: number): Promise<Uint8Array> {
    const im = meta.imagery!;
    const file = im.files[meta.frames[index].slot];
    let p = this.imgCache.get(file);
    if (!p) {
      p = (async () => {
        const r = await fetch(`${im.dir}${file}`);
        if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`);
        const bmp = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
        const cv = document.createElement('canvas');
        cv.width = im.width;
        cv.height = im.height;
        const ctx = cv.getContext('2d', { willReadFrequently: true })!;
        ctx.drawImage(bmp, 0, 0, im.width, im.height);
        bmp.close?.();
        const px = new Uint8Array(ctx.getImageData(0, 0, im.width, im.height).data.buffer.slice(0));
        // Premultiply, so linear filtering across the edge of the swath does not pull in unobserved texels' colour
        for (let i = 0; i < px.length; i += 4) {
          const a = px[i + 3] / 255;
          px[i] = Math.round(px[i] * a);
          px[i + 1] = Math.round(px[i + 1] * a);
          px[i + 2] = Math.round(px[i + 2] * a);
        }
        return px;
      })();
      p.catch(() => this.imgCache.delete(file));
      this.imgCache.set(file, p);
      while (this.imgCache.size > 6) this.imgCache.delete(this.imgCache.keys().next().value!);
    }
    return p;
  }

  /** The UV-colour dataset: drape the day's picture over the basemap (no numeric planes, caps or gap modes). */
  private async showImagery(meta: DatasetMeta, index: number, seq: number): Promise<void> {
    const im = meta.imagery!;
    let px: Uint8Array;
    try {
      px = await this.loadImagery(meta, index);
    } catch (e) {
      console.warn('Could not load image', index, e);
      if (seq === this.requestSeq) this.ngZone.run(() => this.state.dayError.set(index));
      return;
    }
    if (seq !== this.requestSeq || this.data.meta() !== meta) return;
    if (!this.imgTex || this.imgTex.image.width !== im.width || this.imgTex.image.height !== im.height) {
      this.imgTex?.dispose();
      const t = new THREE.DataTexture(new Uint8Array(im.width * im.height * 4), im.width, im.height, THREE.RGBAFormat);
      t.magFilter = THREE.LinearFilter;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.generateMipmaps = true;
      t.wrapS = THREE.RepeatWrapping;
      t.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
      this.imgTex = t;
      this.disposables.push(t);
    }
    (this.imgTex.image.data as Uint8Array).set(px);
    this.imgTex.needsUpdate = true;
    // No caps or crossfade: both cap buffers cleared (R = 0 fraction, G = 128 no change), then shown at once
    for (const c of [this.capA!, this.capB!]) {
      const d = c.image.data as Uint8Array;
      d.fill(0);
      for (let o = 0; o < d.length; o += 4) {
        d[o + 1] = 128;
        d[o + 3] = 255;
      }
      c.needsUpdate = true;
    }
    this.fade = 1;
    if (this.cloudMat) {
      this.cloudMat.uniforms['uImg'].value = this.imgTex;
      this.cloudMat.uniforms['uImagery'].value = 1;
      this.cloudMat.uniforms['uHasData'].value = 1;
      this.cloudMat.uniforms['uFade'].value = 1;
    }
    if (this.marsMat) this.marsMat.uniforms['uFade'].value = 1;
    // Observed share of the day, from the dataset's statistics
    const total = GRID_W * GRID_H;
    const observed = Math.round(meta.frames[index].coverage * total);
    this.ngZone.run(() => {
      this.state.baselineInfo.set(null);
      this.state.coverage.set({ observed, estimated: 0, missing: total - observed, total });
      this.state.dayError.set(null);
      this.state.shownIndex.set(index);
    });
    this.requestRender();
    this.resolveFirstFrame();
  }

  /** Compose the comparison dataset's matching day into compTex (no crossfade). */
  private async showCompare(index: number, other: DatasetMeta | null, pin: number | null): Promise<void> {
    const seq = ++this.compareSeq;
    if (!this.cloudMat) return;
    // Pinned day: the right side is another day of the same dataset (frameOf(meta, pin)), not another dataset
    const cmp = pin !== null ? this.data.meta() : other;
    // The picture dataset has no numeric planes to compare
    if (!cmp || cmp.imagery || (pin !== null && !cmp.frames[pin])) {
      this.cloudMat.uniforms['uCompare'].value = 0;
      this.requestRender();
      return;
    }
    const date = this.data.meta()?.frames[index]?.date;
    const ci = pin !== null ? pin : date ? this.data.indexForDate(cmp, date) : -1;
    const out = this.compTex!;
    const px = out.image.data as Uint8Array;
    if (ci < 0) {
      // No observation that day: an all-empty texture shows the "no data" veil on the right
      px.fill(0);
      out.needsUpdate = true;
      this.cloudMat.uniforms['uCompare'].value = 1;
      this.requestRender();
      return;
    }
    const baseOn = this.state.baselineOn() && !!cmp.baseline;
    const mode = baseOn ? 'raw' : this.state.gapMode();
    const windowDays = this.state.windowDays();
    const species: Species = this.state.species();
    try {
      const idx = mode === 'A' ? windowIndices(cmp, ci, windowDays) : [ci];
      const frames = baseOn
        ? [(await this.baselineFrameOf(cmp, ci))?.frame].filter((f): f is Frame => !!f)
        : (await Promise.all(idx.map(i => this.data.frameOf(cmp, i)))).filter((f): f is Frame => !!f);
      const clim = !baseOn && CLIMATOLOGY_MODES.includes(mode) && species === 'h2o' ? await this.data.climatology(cmp.frames[ci].ls) : null;
      if (seq !== this.compareSeq || !frames.length) return;
      compose({ meta: cmp, species, mode, windowDays, frames, clim }, px, new Uint8Array(px.length));
      out.needsUpdate = true;
      this.cloudMat.uniforms['uCompare'].value = 1;
      this.requestRender();
    } catch (e) {
      console.warn('Could not load comparison frame', e);
    }
  }

  /** Divider position for the shader, in drawing-buffer pixels. */
  private updateSplit(): void {
    if (!this.cloudMat) return;
    this.cloudMat.uniforms['uSplitPx'].value = this.state.split() * this.renderer.domElement.width;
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

    for (const rv of rovers) {
      const pts = rv.track.map(([lon, lat]) => this.latLonToVec(lat, lon, this.R * 1.0012));
      if (pts.length > 1) {
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: accent, depthTest: true }));
        line.renderOrder = 3;
        this.trackGroup.add(line);
        const flat = new THREE.BufferGeometry().setFromPoints(rv.track.map(([lon, lat]) => new THREE.Vector3(lon, lat, 0.03)));
        const mapLine = new THREE.Line(flat, new THREE.LineBasicMaterial({ color: accent }));
        mapLine.renderOrder = 3;
        this.mapTrackGroup.add(mapLine);
      }
      const title = `${rv.name} · ${t.solShort} ${rv.sol} · ${rv.distKm.toFixed(1)} km ${t.driven}`;
      this.addMarker('rover', rv.name, title, rv.lat, rv.lon, !layers.rovers, () => {
        this.visit(rv.lat, rv.lon, 0.9, 0.1);
        this.ngZone.run(() => this.state.selected.set(rv.id));
      });
    }
    for (const l of LANDERS) {
      this.addMarker('lander', l.name, `${l.name} · ${l.agency} · ${l.year}`, l.lat, l.lon, !layers.landers, () => {
        this.visit(l.lat, l.lon, 3.2, 0.12);
        this.ngZone.run(() => this.state.selected.set(l.id));
      });
    }
    this.requestRender();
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
    // Country flags of rovers and landers, before the name (inline SVG; decorative, the title names the agency)
    for (const code of OBJECT_FLAGS[this.markerId(kind, name)] ?? []) {
      const flag = document.createElement('span');
      flag.className = 'marker__flag';
      flag.innerHTML = FLAGS[code].svg;
      label.appendChild(flag);
    }
    label.appendChild(document.createTextNode(name));
    el.append(dot, label);
    el.addEventListener('click', onClick);
    this.markersRef.nativeElement.appendChild(el);
    this.markers.push({ el, kind, id: this.markerId(kind, name), w: 0, h: 0, pos: this.latLonToVec(lat, lon, this.R * 1.002), flat: new THREE.Vector3(lon, lat, 0) });
  }

  /**
   * Places the markers and keeps their labels apart. Labels are laid out by priority (selected object, rovers,
   * landers): one that would cover an earlier label or another marker's dot moves to the left of its dot,
   * and is hidden if that is taken too (the dot stays, with its tooltip). Markers at or behind the limb (globe) or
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
      const rank = m.id && m.id === selected ? 0 : m.kind === 'rover' ? 1 : 2;
      shown.push({ m, x: (this.tmpV.x * 0.5 + 0.5) * w, y: (-this.tmpV.y * 0.5 + 0.5) * h, rank });
      if (!m.w) {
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
    for (const { m, x, y } of shown.sort((a, b) => a.rank - b.rank)) {
      const right: Box = [x + 10, y - m.h / 2, x + 10 + m.w, y + m.h / 2];
      const left: Box = [x - 10 - m.w, right[1], x - 10, right[3]];
      const free = (box: Box) => box[0] >= 2 && box[2] <= w - 2 && !taken.some(t => hits(box, t));
      const flip = !free(right) && free(left);
      const box = flip ? left : right;
      const clear = flip || free(right);
      if (clear) taken.push(box);
      m.el.classList.toggle('marker--flip', flip);
      m.el.classList.toggle('marker--nolabel', !clear);
      const shift = flip ? ' translate(calc(-100% + 5px), -50%)' : ' translateY(-50%)';
      m.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)${shift}`;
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

    if (this.mapOn) this.drawMap(dt);
    else this.drawGlobe(dt);

    // Carry on only while something is animating (a glide, a fade, a flight, playback) or changed during the frame
    const busy = !!this.flight || !!this.mapTween || this.fade < 1 || this.state.playing() || this.dirty || (!!this.wind?.animating && !document.hidden);
    if (busy && !this.animId) this.ngZone.runOutsideAngular(() => (this.animId = requestAnimationFrame(this.animate)));
    else this.lastTime = 0;
  };

  /**
   * Advances the A -> B day crossfade (eased) and the playback clock. While playing the fade spans most of one day's
   * interval so the clouds morph continuously; manual steps use a short fade. The clock does not wait for the fade:
   * it only waits for the next day to be composed (state.tick checks shownIndex), so there is no pause between days.
   */
  private stepFade(_frameDt: number): void {
    const dt = this.clockDt;
    if (this.fade < 1) {
      const playing = this.state.playing();
      const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
      const dur = reduced ? FADE_REDUCED_S : playing ? Math.min(FADE_MAX_S, FADE_PLAY_SHARE / this.state.speed()) : FADE_MANUAL_S;
      this.fade = Math.min(1, this.fade + dt / dur);
      const k = this.fade * this.fade * (3 - 2 * this.fade); // smoothstep
      for (const m of [this.marsMat, this.cloudMat]) if (m) m.uniforms['uFade'].value = k;
    }
    this.state.tick(dt);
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
    this.updateSunDir();
    // 0.5° cloud cells are ~30 km wide: fade them out when zoomed onto a rover so the traverse shows
    if (this.cloudMat) {
      const alt = this.camera.position.length() - this.R;
      this.cloudMat.uniforms['uNearFade'].value = THREE.MathUtils.smoothstep(alt, 0.35, 2.2);
    }

    this.stepFade(dt);

    this.stars?.position.copy(this.camera.position);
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
    canvas.addEventListener('dblclick', () => {
      if (this.mapOn) this.frameBox(WORLD, true);
    });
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
    const l = 16;
    const b = dock && dock.top > h * 0.35 ? dock.top - 12 : h - 16;
    return { l, t: 70, r: w - 16, b };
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
    const rect = this.usableRect(w, h);
    const x = lon - ((rect.l + rect.r) / 2 - w / 2) * upp;
    const y = lat + ((rect.t + rect.b) / 2 - h / 2) * upp;
    const to = this.limitMap({ x, y, upp }, w, h);
    const cur = this.currentMapFrame();
    if (animate && cur) this.mapTween = { from: cur, to, t: 0 };
    else {
      this.mapTween = null;
      this.applyMapFrame(to);
    }
    this.requestRender();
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
    if (this.cloudMat) this.cloudMat.uniforms['uNearFade'].value = 1;
    this.stepFade(dt);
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

  /** Map edge, graticule, landmark labels and a scale bar, redrawn only when the view or the labels change. */
  private updateOverlay(): void {
    const canvas = this.canvasRef.nativeElement;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const cur = this.currentMapFrame();
    if (!cur) return;
    const c = this.orthoCam;
    const upp = cur.upp;
    const t = this.i18n.t();
    const key = `${t.htmlLang}|${c.position.x.toFixed(3)}|${c.position.y.toFixed(3)}|${upp.toFixed(5)}|${w}|${h}|${this.markers.length}`;
    if (key === this.overlayKey) return;
    this.overlayKey = key;

    const sx = (lon: number) => (lon - c.position.x) / upp + w / 2;
    const sy = (lat: number) => h / 2 - (lat - c.position.y) / upp;
    const rect = this.usableRect(w, h);
    // The part of the map that is on screen, and the part of that which the header and dock leave free
    const map = { l: Math.max(0, sx(-180)), r: Math.min(w, sx(180)), t: Math.max(0, sy(90)), b: Math.min(h, sy(-90)) };
    const vis = { l: Math.max(map.l, rect.l), r: Math.min(map.r, rect.r), t: Math.max(map.t, rect.t), b: Math.min(map.b, rect.b) };

    // Grid step: the finest one whose lines stay at least 70 px apart
    const step = [1, 2, 5, 10, 15, 30, 60, 90].find(st => st / upp >= 70) ?? 90;
    const fmtLat = (v: number) => `${Math.abs(v)}°${v > 0 ? 'N' : v < 0 ? 'S' : ''}`;
    const fmtLon = (v: number) => `${(((v % 360) + 360) % 360).toFixed(0)}°E`;
    const n = (v: number) => v.toFixed(1);
    const parts: string[] = [];
    for (let lon = -180; lon <= 180; lon += step) {
      const x = sx(lon);
      if (x < map.l - 0.5 || x > map.r + 0.5) continue;
      if (Math.abs(lon) < 180) parts.push(`<line class="g" x1="${n(x)}" y1="${n(map.t)}" x2="${n(x)}" y2="${n(map.b)}"/>`);
      if (x > vis.l + 40 && x < vis.r - 20) parts.push(`<text class="gl" x="${n(x)}" y="${n(vis.b - 6)}" text-anchor="middle">${fmtLon(lon)}</text>`);
    }
    for (let lat = -Math.floor(90 / step) * step; lat <= 90; lat += step) {
      const y = sy(lat);
      if (y < map.t - 0.5 || y > map.b + 0.5) continue;
      if (Math.abs(lat) < 90) parts.push(`<line class="g" x1="${n(map.l)}" y1="${n(y)}" x2="${n(map.r)}" y2="${n(y)}"/>`);
      if (y > vis.t + 14 && y < vis.b - 22) parts.push(`<text class="gl" x="${n(vis.l + 4)}" y="${n(y - 4)}">${fmtLat(lat)}</text>`);
    }
    parts.push(`<rect class="edge" x="${n(sx(-180))}" y="${n(sy(90))}" width="${n(360 / upp)}" height="${n(180 / upp)}"/>`);

    // Scale bar, top right of the free map area. East-west distances shrink with latitude in this projection, so
    // the bar is for the latitude in the middle of the view and says so
    const midLat = Math.round(THREE.MathUtils.clamp(c.position.y + (h / 2 - (vis.t + vis.b) / 2) * upp, -80, 80) / 5) * 5;
    const kmPerPx = upp * KM_PER_DEG * Math.cos(midLat * DEG);
    const target = Math.min(180, (vis.r - vis.l) * 0.22) * kmPerPx;
    const nice = [25, 50, 100, 200, 500, 1000, 2000, 5000].reduce((best, v) => (v <= target ? v : best), 25);
    const len = nice / kmPerPx;
    const note = midLat === 0 ? t.map.scaleEquator : t.map.scaleAt.replace('{lat}', fmtLat(midLat));
    const label = `${new Intl.NumberFormat(t.htmlLang).format(nice)} km ${note}`;
    const boxW = Math.max(len, label.length * 6.2) + 16;
    const boxX = vis.r - boxW - 8;
    const boxY = vis.t + 8;
    const bx = boxX + (boxW - len) / 2;
    const by = boxY + 18;
    // The longitude labels along the bottom and the scale bar are kept clear as well
    const taken: Box[] = [...this.markerBoxes, [boxX, boxY, boxX + boxW, boxY + 30], [vis.l, vis.b - 20, vis.r, vis.b]];

    // Landmarks: only the major ones until zoomed in; a label that would cover another one is left out
    for (const f of [...FEATURES].sort((a, b) => Number(!!b.major) - Number(!!a.major))) {
      if (!f.major && upp > 0.16) continue;
      const x = sx(f.lon);
      const y = sy(f.lat);
      if (x < vis.l || x > vis.r || y < vis.t || y > vis.b) continue;
      const tw = f.name.length * (f.major ? 7 : 6);
      const right: Box = [x - 3, y - 8, x + 7 + tw, y + 8];
      const left: Box = [x - 7 - tw, y - 8, x + 3, y + 8];
      const free = (b: Box) => b[0] >= vis.l && b[2] <= vis.r && !taken.some(o => hits(b, o));
      const flip = !free(right) && free(left);
      if (!flip && !free(right)) continue;
      taken.push(flip ? left : right);
      parts.push(
        `<g class="${f.major ? 'f f--major' : 'f'}"><circle cx="${n(x)}" cy="${n(y)}" r="3"/><text x="${n(flip ? x - 7 : x + 7)}" y="${n(y + 4)}"${flip ? ' text-anchor="end"' : ''}>${f.name}</text></g>`
      );
    }
    parts.push(
      `<g class="sb"><rect x="${n(boxX)}" y="${n(boxY)}" width="${n(boxW)}" height="30" rx="8"/>` +
        `<text x="${n(boxX + boxW / 2)}" y="${n(boxY + 13)}" text-anchor="middle">${label}</text>` +
        `<line x1="${n(bx)}" y1="${n(by + 4)}" x2="${n(bx + len)}" y2="${n(by + 4)}"/>` +
        `<line x1="${n(bx)}" y1="${n(by)}" x2="${n(bx)}" y2="${n(by + 8)}"/><line x1="${n(bx + len)}" y1="${n(by)}" x2="${n(bx + len)}" y2="${n(by + 8)}"/></g>`
    );
    const svg = this.overlayRef.nativeElement;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.innerHTML = parts.join('');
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
    const top = 64;
    const shiftY = bottom ? Math.max(Math.round(h * 0.09), Math.round((bottom - top) / 2)) : Math.round(h * (mobile ? 0.14 : 0.09));
    this.camera.zoom = bottom ? Math.min(1, Math.max(0.62, (h - bottom - top) / (h * 0.87))) : 1;
    this.camera.setViewOffset(w, h, 0, shiftY, w, h);
    this.camera.updateProjectionMatrix();
  }
}
