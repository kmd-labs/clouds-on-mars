import { NgZone } from '@angular/core';
import * as THREE from 'three';
import { BaselineWindow, DatasetMeta, Frame, Species } from '../../core/models/clouds.model';
import { CloudsDataService } from '../../core/services/clouds-data.service';
import { BaselineInfo, MarsStateService } from '../../core/services/mars-state.service';
import { CLIMATOLOGY_MODES, ComposeCounts, GapMode, windowIndices } from '../../core/utils/compose';
import { Composed, Composer } from '../../core/utils/composer';
import { BLEND_DAYS, Crossfade, FADE_REDUCED_S, FADE_SETTLE_S, FADE_STEP_S, FADE_WRAP_S, Weights, kernel } from './day-blend';

/** Days (today + previous) kept visible while playing in Raw mode. */
const PERSIST_DAYS = 3;
/** Composed days kept: up to BLEND_DAYS on screen and the ones prepared ahead. */
const SLOTS = 9;
/** Large pictures (about 40 MB a day in memory): fewer days kept, and fewer decoded copies. */
const LARGE_WIDTH = 2400;
const LARGE_SLOTS = 6;
const LARGE_DECODED = 3;
const MAX_LOADING = 2;
const RETRY_MS = 5000;

/** Everything but the day that decides what a composed day looks like. */
interface Settings {
  meta: DatasetMeta;
  species: Species;
  mode: GapMode;
  windowDays: number;
  baseOn: boolean;
  baselineWindow: BaselineWindow;
  persist: boolean;
  /** Top of the colour scale for index datasets. */
  indexMax: number;
  /** Comparison: the dataset on the right of the divider and, for a pinned day, its index. */
  compare: DatasetMeta | null;
  pin: number | null;
  id: string;
}

/** One composed day in GPU textures. */
interface Slot {
  key: string;
  ready: boolean;
  loading: boolean;
  failedAt: number;
  imagery: boolean;
  compareOn: boolean;
  compImagery: boolean;
  tex: THREE.DataTexture;
  cap: THREE.DataTexture;
  comp: THREE.DataTexture;
  counts: ComposeCounts | null;
  info: BaselineInfo | null;
}

export interface DayPlayerHost {
  renderer: THREE.WebGLRenderer;
  cloud: THREE.ShaderMaterial;
  mars: THREE.ShaderMaterial;
  /** Day weights, shared by both materials (uW). */
  weights: THREE.Vector4;
  data: CloudsDataService;
  state: MarsStateService;
  zone: NgZone;
  requestRender(): void;
  firstFrame(): void;
}

/**
 * Keeps the composed days around the selected one, runs the playback clock and tells the shaders which days to
 * blend (see day-blend.ts). Driven by the render loop: every state change is picked up on the next frame, and
 * signals are only written from here, never from an effect. Days are composed in a worker and uploaded as they
 * arrive, ahead of the frame that first shows them.
 */
export class DayPlayer {
  private readonly slots: Slot[] = [];
  private readonly fade = new Crossfade<Slot>();
  private readonly composer = new Composer();
  private readonly images = new Map<string, Promise<Uint8Array>>();
  private meta: DatasetMeta | null = null;
  private index = 0;
  private playing = false;
  private signature = '';
  private reduced = false;
  /** Offset from the middle of the selected day, in days (-0.5 … 0.5). */
  private u = 0;
  /** Current speed in days per second: eases towards the chosen one, and to a halt while a day is missing. */
  private velocity = 0;
  private published: Slot | null = null;

  constructor(private readonly host: DayPlayerHost) {}

  /** Advance by `dt` seconds. Returns whether another frame is needed. */
  step(dt: number): boolean {
    const { data, state } = this.host;
    const meta = data.meta();
    if (!meta || data.status() !== 'ready') return false;
    const n = meta.frames.length;
    let i = state.frameIndex();
    if (i >= n) return false;
    const playing = state.playing();
    // Animation switched off (or reduced motion): days change one by one instead of blending
    const reduced = !state.animation() || (typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches);
    let settings = this.settings(meta, playing);
    const fadeFor = (s: number) => this.fade.start(reduced ? FADE_REDUCED_S : s);

    if (!this.meta || meta.id !== this.meta.id) {
      // Another dataset: show it at once
      this.fade.cut();
      this.published = null;
      this.u = this.velocity = 0;
    } else {
      // The other set of frames of this dataset (day by day / shot by shot): one soft change
      if (meta !== this.meta) {
        fadeFor(FADE_SETTLE_S);
        this.u = this.velocity = 0;
      } else if (i !== this.index) {
        fadeFor(FADE_STEP_S);
        this.u = 0;
      }
      if (playing !== this.playing) {
        fadeFor(FADE_SETTLE_S);
        this.u = this.velocity = 0;
      } else if (reduced !== this.reduced) fadeFor(FADE_REDUCED_S);
      else if (settings.id !== this.signature) fadeFor(playing ? FADE_SETTLE_S : FADE_STEP_S);
    }
    this.meta = meta;
    this.index = i;
    this.playing = playing;
    this.signature = settings.id;
    this.reduced = reduced;

    if (playing) {
      const ready = (k: number) => this.done(settings, k % n);
      const gate = reduced ? ready(i + 1) : ready(i) && ready(i + 1) && ready(i + 2);
      // While the next day is missing, slow to a halt short of the change instead of jumping
      const aim = state.speed() * (gate ? 1 : THREE.MathUtils.clamp((0.45 - this.u) / 0.35, 0, 1));
      this.velocity += (aim - this.velocity) * (1 - Math.exp(-dt * 8));
      this.u += Math.min(0.5, this.velocity * dt);
      if (!gate) this.u = Math.min(this.u, 0.45);
      else if (this.u >= 0.5) {
        const wrap = i === n - 1;
        // The last day does not sweep into the first: one soft crossfade
        this.u = wrap ? -0.5 : this.u - 1;
        if (wrap) fadeFor(FADE_WRAP_S);
        this.host.zone.run(() => state.advance(1));
        i = this.index = state.frameIndex();
      }
    }

    this.prepare(settings, i, n, playing, reduced);
    const target = this.target(settings, i, n, playing && !reduced);
    this.fade.update(target, dt);
    this.apply(target);
    this.publish(settings, i, target);
    if (state.playing()) state.emitPlayPosition(reduced ? i : i + this.u);
    else state.emitPlayPosition(null);
    return playing || this.fade.active || this.slots.some(s => s.loading);
  }

  /** The textures of the heaviest day on screen (used by the picture capture script). */
  shownSlot(): { tex: THREE.DataTexture } | null {
    return [...this.fade.shown].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  }

  dispose(): void {
    this.composer.dispose();
    for (const s of this.slots) for (const t of [s.tex, s.cap, s.comp]) t.dispose();
  }

  private settings(meta: DatasetMeta, playing: boolean): Settings {
    const { state, data } = this.host;
    const imagery = !!meta.imagery;
    const baseOn = state.baselineOn();
    // While playing in Raw, the previous PERSIST_DAYS - 1 days stay visible, fading out, so partial coverage glides
    const persist = !imagery && !baseOn && !meta.shots && playing && state.gap() === 'raw';
    // Beside pictures the gap switch is off, so the other side shows only what was observed
    const mode: GapMode = persist ? 'A' : baseOn || imagery ? 'raw' : state.gap();
    const windowDays = persist ? PERSIST_DAYS : state.windowDays();
    const species = state.species();
    const baselineWindow = state.baselineWindow();
    const indexMax = state.indexMax();
    // Pictures can stand beside a dataset of the same days, not beside another day of their own (single photos can)
    const pin = imagery && !meta.shots ? null : state.comparePin();
    let compare = pin !== null ? meta : data.compareMeta();
    if (pin !== null && !meta.frames[pin]) compare = null;
    const id = [meta.folder, species, mode, mode === 'A' ? windowDays : 0, baseOn ? baselineWindow : 0, +persist, compare?.folder ?? '', pin ?? '', indexMax, state.reloadNonce()].join('|');
    return { meta, species, mode, windowDays, baseOn, baselineWindow, persist, indexMax, compare, pin, id };
  }

  private slot(s: Settings, index: number): Slot | undefined {
    const key = `${s.id}#${index}`;
    return this.slots.find(slot => slot.key === key);
  }

  /** Composed, or known to have failed (playback passes over it and says so). */
  private done(s: Settings, index: number): boolean {
    const slot = this.slot(s, index);
    return !!slot && (slot.ready || slot.failedAt > 0);
  }

  /** Compose the days needed now and next, most urgent first. */
  private prepare(s: Settings, i: number, n: number, playing: boolean, reduced: boolean): void {
    const large = Math.max(s.meta.imagery?.width ?? 0, s.compare?.imagery?.width ?? 0) >= LARGE_WIDTH;
    const limit = large ? LARGE_SLOTS : SLOTS;
    const offsets = !playing ? [0] : reduced ? [0, 1, 2] : large ? [0, 1, -1, 2] : [0, 1, -1, 2, 3];
    const wanted = offsets.map(o => (o < 0 ? Math.max(0, i + o) : (i + o) % n));
    const keys = new Set(wanted.map(k => `${s.id}#${k}`));
    this.trim(limit, keys);
    for (const k of wanted) {
      const old = this.slot(s, k);
      if (old) {
        if (old.failedAt && k !== i && performance.now() - old.failedAt > RETRY_MS) old.key = '';
        continue;
      }
      if (this.slots.filter(x => x.loading).length >= MAX_LOADING) break;
      let free = this.slots.length < limit ? undefined : this.slots.find(x => !x.loading && !keys.has(x.key) && !this.fade.uses(x));
      if (!free) {
        if (this.slots.length >= limit) break;
        free = this.newSlot();
        this.slots.push(free);
      }
      void this.load(free, s, k);
    }
  }

  /** Let go of the days above the limit that are neither on screen nor needed next. */
  private trim(limit: number, keys: Set<string>): void {
    for (let k = this.slots.length - 1; k >= 0 && this.slots.length > limit; k--) {
      const s = this.slots[k];
      if (s.loading || s === this.published || keys.has(s.key) || this.fade.uses(s)) continue;
      for (const t of [s.tex, s.cap, s.comp]) t.dispose();
      this.slots.splice(k, 1);
    }
  }

  private target(s: Settings, i: number, n: number, blend: boolean): Weights<Slot> | null {
    const [a, b, c] = blend ? kernel(this.u) : [0, 1, 0];
    const target: Weights<Slot> = new Map();
    for (const [k, w] of [[Math.max(0, i - 1), a], [i, b], [Math.min(n - 1, i + 1), c]]) {
      if (w <= 0) continue;
      const slot = this.slot(s, k);
      if (slot?.failedAt) continue;
      if (!slot?.ready) return null;
      target.set(slot, (target.get(slot) ?? 0) + w);
    }
    const sum = [...target.values()].reduce((p, w) => p + w, 0);
    if (!sum) return null;
    for (const [slot, w] of target) target.set(slot, w / sum);
    return target;
  }

  private apply(target: Weights<Slot> | null): void {
    const { cloud, mars, weights } = this.host;
    const shown = [...this.fade.shown];
    cloud.uniforms['uHasData'].value = shown.length ? 1 : 0;
    if (!shown.length) return;
    for (let k = 0; k < BLEND_DAYS; k++) {
      const [slot] = shown[k] ?? shown[0];
      cloud.uniforms[`uF${k}`].value = slot.tex;
      // A day composed without a comparison starts the right half from its own picture
      cloud.uniforms[`uC${k}`].value = slot.compareOn ? slot.comp : slot.tex;
      mars.uniforms[`uCap${k}`].value = slot.cap;
    }
    weights.set(shown[0]?.[1] ?? 0, shown[1]?.[1] ?? 0, shown[2]?.[1] ?? 0, shown[3]?.[1] ?? 0);
    cloud.uniforms['uImagery'].value = shown[0][0].imagery ? 1 : 0;
    cloud.uniforms['uImageryRight'].value = (shown[0][0].compareOn ? shown[0][0].compImagery : shown[0][0].imagery) ? 1 : 0;
    const head = target?.keys().next().value;
    if (head) cloud.uniforms['uCompare'].value = head.compareOn ? 1 : 0;
  }

  /** Tell the dock which day the picture shows. */
  private publish(s: Settings, i: number, target: Weights<Slot> | null): void {
    const { state, zone, data } = this.host;
    const slot = this.slot(s, i);
    if (slot?.failedAt) {
      if (state.dayError() !== i) zone.run(() => state.dayError.set(i));
      return;
    }
    if (!slot?.ready || !target || (slot === this.published && state.shownIndex() === i)) return;
    this.published = slot;
    zone.run(() => {
      state.baselineInfo.set(slot.info);
      state.coverage.set(slot.counts);
      state.dayError.set(null);
      state.shownIndex.set(i);
    });
    this.host.firstFrame();
    // Warm the chunks ahead: two while playing, one in the second half of a chunk otherwise
    const info = s.meta.frames[i];
    const size = s.meta.chunks[info.chunk]?.frames ?? 8;
    const ahead = state.playing() ? 2 : info.slot >= size / 2 ? 1 : 0;
    if (ahead) data.prefetchAfter(s.meta, i, ahead);
  }

  private async load(slot: Slot, s: Settings, index: number): Promise<void> {
    slot.key = `${s.id}#${index}`;
    slot.ready = false;
    slot.loading = true;
    slot.failedAt = 0;
    try {
      if (s.meta.imagery) await this.loadPicture(slot, s, index);
      else await this.loadPlanes(slot, s, index);
      slot.ready = true;
    } catch (e) {
      console.warn('Could not load frame', index, e);
      slot.failedAt = performance.now();
    }
    slot.loading = false;
    this.host.requestRender();
  }

  private async loadPlanes(slot: Slot, s: Settings, index: number): Promise<void> {
    const day = await this.composeDay(s, s.meta, index, s.mode, s.baseOn, s.persist);
    if (!day) throw new Error('no data for this day');
    const compare = await this.compareSide(s, s.meta.frames[index].date);
    const n = s.meta.grid.width * s.meta.grid.height * 4;
    // Persisted cells are not observations of the shown day: the dock keeps the day's own coverage
    const c = day.counts;
    slot.counts = s.persist ? { ...c, estimated: 0, missing: c.total - c.observed } : c;
    slot.info = day.info;
    slot.imagery = false;
    slot.tex = this.sized(slot.tex, false, s.meta.grid.width, s.meta.grid.height);
    this.upload(slot.tex, day.out);
    this.upload(slot.cap, day.cap);
    this.fillCompare(slot, compare, n);
  }

  /** The right half of a split screen for one date: a composed day, or a picture of that very day. */
  private async compareSide(s: Settings, date: string): Promise<{ px: Uint8Array | null; picture: DatasetMeta['imagery'] } | null> {
    if (!s.compare) return null;
    const picture = s.compare.imagery;
    if (picture) {
      // Only the same day: a neighbouring picture would be another day under this date
      const ci = s.pin ?? s.compare.frames.findIndex(f => f.date.slice(0, 10) === date.slice(0, 10));
      return { px: ci >= 0 ? await this.decode(s.compare, ci) : null, picture };
    }
    const ci = s.pin ?? this.host.data.indexForDate(s.compare, date);
    const baseOn = this.host.state.baselineOn() && !!s.compare.baseline;
    const mode = baseOn ? 'raw' : s.persist ? this.host.state.gap() : s.mode;
    // No observation that day: an all-empty texture shows the "no data" veil on the right
    const px = ci >= 0 ? ((await this.composeDay(s, s.compare, ci, mode, baseOn, false))?.out ?? null) : null;
    return { px, picture: undefined };
  }

  private fillCompare(slot: Slot, side: Awaited<ReturnType<DayPlayer['compareSide']>>, planeBytes: number): void {
    slot.compareOn = !!side;
    slot.compImagery = !!side?.picture;
    if (!side) return;
    const w = side.picture?.width ?? slot.cap.image.width;
    const h = side.picture?.height ?? slot.cap.image.height;
    slot.comp = this.sized(slot.comp, !!side.picture, w, h);
    this.upload(slot.comp, side.px ?? new Uint8Array(side.picture ? w * h * 4 : planeBytes));
  }

  private async composeDay(
    s: Settings,
    meta: DatasetMeta,
    index: number,
    mode: GapMode,
    baseOn: boolean,
    persist: boolean
  ): Promise<(Composed & { info: BaselineInfo | null }) | null> {
    const { data } = this.host;
    let frames: Frame[];
    let clim = null;
    let info: BaselineInfo | null = null;
    if (baseOn) {
      const b = await this.baselineFrameOf(meta, index, s.baselineWindow);
      if (!b) return null;
      frames = [b.frame];
      info = b.info;
    } else {
      const idx = mode === 'A' ? windowIndices(meta, index, s.windowDays) : [index];
      frames = (await Promise.all(idx.map(i => data.frameOf(meta, i)))).filter((f): f is Frame => !!f);
      if (CLIMATOLOGY_MODES.includes(mode) && s.species === 'h2o' && frames.length) clim = await data.climatology(meta.frames[index].ls);
    }
    if (!frames.length) return null;
    const out = await this.composer.run({ meta, species: s.species, mode, windowDays: s.windowDays, frames, clim, persist, indexMax: s.indexMax });
    return { ...out, info };
  }

  /** A seasonal-baseline "frame": the Ls-window mean planes plus that day's polar caps. */
  private async baselineFrameOf(meta: DatasetMeta, index: number, window: BaselineWindow): Promise<{ frame: Frame; info: BaselineInfo } | null> {
    const { data } = this.host;
    const win: BaselineWindow = meta.baseline30 ? window : 10;
    const [day, b] = await Promise.all([data.frameOf(meta, index), data.baseline(meta, meta.frames[index].ls, win)]);
    if (!day || !b) return null;
    let n = 0;
    let sum = 0;
    for (const c of b.frame.count) {
      if (c !== 255) {
        n++;
        sum += c;
      }
    }
    return {
      frame: { index, value: b.frame.value, cap: day.cap, capd: day.capd, dust: b.frame.dust, co2: b.frame.co2 },
      info: { lsFrom: b.bin.lsFrom, lsTo: b.bin.lsTo, days: b.bin.days, avgDays: n ? sum / n : 0, window: win, date: b.bin.date }
    };
  }

  /** A picture dataset: the day's picture over the basemap (no numeric planes, caps or gap modes). */
  private async loadPicture(slot: Slot, s: Settings, index: number): Promise<void> {
    const meta = s.meta;
    const im = meta.imagery!;
    const px = await this.decode(meta, index);
    const compare = await this.compareSide(s, meta.frames[index].date);
    slot.tex = this.sized(slot.tex, true, im.width, im.height);
    this.upload(slot.tex, px);
    const cap = slot.cap.image.data as Uint8Array;
    for (let o = 0; o < cap.length; o += 4) {
      cap[o] = 0;
      cap[o + 1] = 128;
      cap[o + 3] = 255;
    }
    this.upload(slot.cap, cap);
    slot.imagery = true;
    this.fillCompare(slot, compare, slot.cap.image.width * slot.cap.image.height * 4);
    slot.info = null;
    // Observed share of the day, from the dataset's statistics
    const total = slot.cap.image.width * slot.cap.image.height;
    const observed = Math.round(meta.frames[index].coverage * total);
    slot.counts = { observed, estimated: 0, missing: total - observed, total };
  }

  /** Decoded, premultiplied RGBA pixels of one picture (small cache; the browser caches the file). */
  private decode(meta: DatasetMeta, index: number): Promise<Uint8Array> {
    const im = meta.imagery!;
    // Picture datasets name their files by date: the key needs the folder too
    const name = im.files[meta.frames[index].slot];
    // A dataset with no pictures (single profiles): a clear layer, the planet stays bare
    if (name === undefined) return Promise.resolve(new Uint8Array(im.width * im.height * 4));
    const file = `${im.dir}${name}`;
    let p = this.images.get(file);
    if (!p) {
      p = (async () => {
        const r = await fetch(file);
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
      p.catch(() => this.images.delete(file));
      this.images.set(file, p);
      while (this.images.size > (im.width >= LARGE_WIDTH ? LARGE_DECODED : 6)) this.images.delete(this.images.keys().next().value!);
    }
    return p;
  }

  private newSlot(): Slot {
    const w = 720;
    const h = 360;
    return { key: '', ready: false, loading: false, failedAt: 0, imagery: false, compareOn: false, compImagery: false, tex: this.texture(w, h, false), cap: this.texture(w, h, false), comp: this.texture(w, h, false), counts: null, info: null };
  }

  private texture(w: number, h: number, picture: boolean): THREE.DataTexture {
    const t = new THREE.DataTexture(new Uint8Array(w * h * 4), w, h, THREE.RGBAFormat);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = picture ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
    t.generateMipmaps = picture;
    t.wrapS = THREE.RepeatWrapping;
    if (picture) t.anisotropy = this.host.renderer.capabilities.getMaxAnisotropy();
    return t;
  }

  /** Numeric planes and pictures differ in size and filtering: a texture of the wrong kind is replaced. */
  private sized(t: THREE.DataTexture, picture: boolean, w: number, h: number): THREE.DataTexture {
    if (t.image.width === w && t.image.height === h && t.generateMipmaps === picture) return t;
    t.dispose();
    return this.texture(w, h, picture);
  }

  /** Write and upload now (between frames), so the frame that first shows the day does not pay for it. */
  private upload(t: THREE.DataTexture, data: Uint8Array): void {
    (t.image.data as Uint8Array).set(data);
    t.needsUpdate = true;
    this.host.renderer.initTexture(t);
  }
}
