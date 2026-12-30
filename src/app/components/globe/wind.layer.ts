import * as THREE from 'three';
import { WIND_RAMP } from '../../core/constants/wind-ramp';

const DEG = Math.PI / 180;
/** Points per streak (head + trail), and seconds between two trail points. */
const TRAIL = 24;
const TRAIL_DT = 0.05;
/** A streak lives 3.5 - 7 s, then respawns somewhere else (before it can drain into a sink of the coarse grid). */
const LIFE_MIN = 3.5;
const LIFE_SPAN = 3.5;
/** Fraction of the colour-scale top below which a streak is sitting in a calm spot and is respawned. */
const MIN_FRAC = 0.04;
/** Streaks stay clear of the poles on the globe (the lon/lat wind is ill-defined there). */
const MAX_LAT = 84;
/** Streaks on the 2D map, as a share of the globe's (so a phone, with fewer of those, draws fewer here too). */
const MAP_SHARE = 0.35;
/** Static (reduced-motion) streamlines. */
const STATIC_COUNT = 900;
/** How far past the region box (fraction of its size) streaks are spawned and kept. */
const MAP_PAD = 0.25;

export type WindBox = [number, number, number, number];

/**
 * Each trail segment is one instance of a quad, widened on the screen so a streak is the same number of pixels
 * wide on the globe and on the maps. aP0 / aP1 are the segment's two ends (the same buffer, one point apart);
 * speed and envelope are per streak (the attribute advances once per TRAIL instances); the position along the
 * trail comes from gl_InstanceID.
 */
const VERT = `
  attribute vec3 aP0;
  attribute vec3 aP1;
  attribute vec2 aInfo;
  uniform vec2 uInvRes;
  uniform float uWidth;
  uniform float uVMax;
  varying float vAlpha;
  varying float vS;
  void main() {
    int k = gl_InstanceID - (gl_InstanceID / TRAIL) * TRAIL;
    if (k == TRAIL - 1) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // the last point has no segment
      vAlpha = 0.0;
      vS = 0.0;
      return;
    }
    float t = float(k) / float(TRAIL - 1);
    float t1 = float(k + 1) / float(TRAIL - 1);
    float s = clamp(aInfo.x / uVMax, 0.0, 1.0);
    vS = s;
    float along = position.x;
    float tt = mix(t, t1, along);
    vAlpha = pow(1.0 - tt, 0.8) * aInfo.y * (0.6 + 0.4 * s);
    mat4 mvp = projectionMatrix * modelViewMatrix;
    vec4 a = mvp * vec4(aP0, 1.0);
    vec4 b = mvp * vec4(aP1, 1.0);
    vec2 d = (b.xy / b.w - a.xy / a.w) / uInvRes;
    float l = length(d);
    d = l > 1e-4 ? d / l : vec2(1.0, 0.0);
    vec2 n = vec2(-d.y, d.x);
    vec4 p = mix(a, b, along);
    p.xy += n * position.y * uWidth * 0.5 * mix(1.0, 0.3, tt) * uInvRes * p.w;
    gl_Position = p;
  }
`;

const FRAG = `
  uniform sampler2D uRamp;
  uniform float uAlpha;
  uniform float uDark;
  varying float vAlpha;
  varying float vS;
  void main() {
    vec3 c = mix(texture2D(uRamp, vec2(vS, 0.5)).rgb, vec3(0.03, 0.04, 0.07), uDark);
    gl_FragColor = vec4(c, vAlpha * uAlpha);
  }
`;

/**
 * Animated wind streaks (Windy-style): a few thousand particles carried by a bilinearly interpolated
 * (u, v) field on the sphere, each leaving a fading trail. One instanced draw (a dark, wider copy under a
 * speed-coloured one) so the streaks read over every basemap and cloud colour.
 * Works on the globe (3D positions) and on the flat 2D map (x = lon, y = lat, same world units as the map;
 * longitude is not wrapped there, streaks leaving the map are respawned).
 * With `reduced` (prefers-reduced-motion) nothing moves: short fading streamlines show the flow direction.
 */
export class WindLayer {
  /** Added to the globe group / the map group. */
  readonly globeGroup = new THREE.Group();
  readonly mapGroup = new THREE.Group();

  private readonly N: number;
  private nLon = 1;
  private nLat = 1;
  private step = 3;
  private u: Float32Array = new Float32Array(1);
  private v: Float32Array = new Float32Array(1);
  private vmax = 20;
  private hasField = false;

  /** Head of each streak (degrees) and its age, lifetime and wind speed. */
  private readonly lon: Float32Array;
  private readonly lat: Float32Array;
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  private readonly spd: Float32Array;
  /** Trail points, 3 floats each, TRAIL per streak, head first (+1 padding point: aP1 reads one point ahead). */
  private readonly pts: Float32Array;
  /** Per streak: speed (m/s) and fade envelope 0..1. */
  private readonly info: Float32Array;
  private readonly ptsBuf: THREE.InstancedInterleavedBuffer;
  private readonly infoAttr: THREE.InstancedBufferAttribute;
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly mats: THREE.ShaderMaterial[] = [];
  private readonly rampTex: THREE.DataTexture;
  private readonly disposables: { dispose(): void }[] = [];
  private readonly sample = { u: 0, v: 0 };

  private acc = 0;
  private map: WindBox | null = null;
  /** Reduced motion: draw static streamlines instead of animating. */
  reduced = false;
  private staticDirty = true;
  private active = 0;
  private seeded = false;
  private readonly globeR: number;
  private readonly pt: [number, number] = [0, 0];

  constructor(count: number, R: number) {
    this.N = count;
    this.globeR = R * 1.012;
    this.lon = new Float32Array(count);
    this.lat = new Float32Array(count);
    this.age = new Float32Array(count);
    this.life = new Float32Array(count);
    this.spd = new Float32Array(count);
    this.pts = new Float32Array((count * TRAIL + 1) * 3);
    this.info = new Float32Array(count * 2);

    // One quad per segment: x = along the segment (0 start, 1 end), y = side (-1 / +1)
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 0, 1, 0, 1, 1, 0]), 3));
    this.geo.setIndex([0, 1, 2, 1, 3, 2]);
    this.ptsBuf = new THREE.InstancedInterleavedBuffer(this.pts, 3, 1).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('aP0', new THREE.InterleavedBufferAttribute(this.ptsBuf, 3, 0));
    this.geo.setAttribute('aP1', new THREE.InterleavedBufferAttribute(this.ptsBuf, 3, 3));
    this.infoAttr = new THREE.InstancedBufferAttribute(this.info, 2, false, TRAIL);
    this.infoAttr.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('aInfo', this.infoAttr);
    this.geo.instanceCount = 0;
    this.disposables.push(this.geo);

    // Speed ramp as a 1-D texture of the raw sRGB stops (written as they are: no colour-space conversion)
    const RW = 64;
    const px = new Uint8Array(RW * 4);
    const c0 = new THREE.Color();
    const c1 = new THREE.Color();
    for (let i = 0; i < RW; i++) {
      const t = i / (RW - 1);
      let j = 0;
      while (j < WIND_RAMP.length - 2 && t > WIND_RAMP[j + 1][0]) j++;
      const [ta, ha] = WIND_RAMP[j];
      const [tb, hb] = WIND_RAMP[j + 1];
      c0.setStyle(ha, THREE.NoColorSpace);
      c1.setStyle(hb, THREE.NoColorSpace);
      c0.lerp(c1, Math.min(1, Math.max(0, (t - ta) / (tb - ta))));
      px.set([Math.round(c0.r * 255), Math.round(c0.g * 255), Math.round(c0.b * 255), 255], i * 4);
    }
    this.rampTex = new THREE.DataTexture(px, RW, 1, THREE.RGBAFormat);
    this.rampTex.magFilter = THREE.LinearFilter;
    this.rampTex.minFilter = THREE.LinearFilter;
    this.rampTex.needsUpdate = true;
    this.disposables.push(this.rampTex);

    const mat = (dark: boolean) => {
      const m = new THREE.ShaderMaterial({
        defines: { TRAIL },
        uniforms: {
          uRamp: { value: this.rampTex },
          uVMax: { value: this.vmax },
          uAlpha: { value: dark ? 0.3 : 0.95 },
          uWidth: { value: dark ? 3.2 : 1.7 },
          uInvRes: { value: new THREE.Vector2(0.002, 0.002) },
          uDark: { value: dark ? 1 : 0 }
        },
        vertexShader: VERT,
        fragmentShader: FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      this.mats.push(m);
      this.disposables.push(m);
      return m;
    };
    const make = (m: THREE.ShaderMaterial, order: number) => {
      const o = new THREE.Mesh(this.geo, m);
      o.frustumCulled = false;
      o.renderOrder = order;
      return o;
    };
    const shadow = mat(true);
    const main = mat(false);
    this.globeGroup.add(make(shadow, 3), make(main, 4));
    const a = make(shadow, 3);
    const b = make(main, 4);
    a.position.z = b.position.z = 0.02;
    this.mapGroup.add(a, b);
    this.globeGroup.visible = false;
    this.mapGroup.visible = false;
  }

  dispose(): void {
    this.disposables.forEach(d => d.dispose());
  }

  /** Whether anything is drawn (the caller shows / hides the groups through this). */
  get visible(): boolean {
    return this.globeGroup.visible || this.mapGroup.visible;
  }

  /** True while the streaks move (the render loop must keep running). */
  get animating(): boolean {
    return this.visible && this.hasField && !this.reduced;
  }

  /** Show the layer on the globe (`box` = null) or on the 2D map (`box` = its bounds); `on` false = hidden. */
  show(on: boolean, box: WindBox | null): void {
    const mapChanged = (box?.join() ?? '') !== (this.map?.join() ?? '');
    this.map = box;
    this.globeGroup.visible = on && !box;
    this.mapGroup.visible = on && !!box;
    if (on && (mapChanged || !this.seeded)) this.reseed();
  }

  /** Screen size in CSS px (streak width is in pixels). */
  setViewport(w: number, h: number): void {
    for (const m of this.mats) (m.uniforms['uInvRes'].value as THREE.Vector2).set(2 / w, 2 / h);
  }

  /** `reset` restarts every streak (a different height: other speeds, other legend top). */
  setField(nLon: number, nLat: number, step: number, u: Float32Array, v: Float32Array, vmax: number, reset: boolean): void {
    const resized = nLon !== this.nLon || nLat !== this.nLat;
    this.nLon = nLon;
    this.nLat = nLat;
    this.step = step;
    this.u = u;
    this.v = v;
    this.vmax = vmax;
    for (const m of this.mats) m.uniforms['uVMax'].value = vmax;
    const first = !this.hasField;
    this.hasField = true;
    this.staticDirty = true;
    if (resized || reset || first) this.reseed();
  }

  /** Bilinear (u, v) in m/s at lon/lat (degrees); false outside the field. */
  private wind(lon: number, lat: number): boolean {
    const fx = (((lon + 180) / this.step) % this.nLon + this.nLon) % this.nLon;
    const fy = (lat + 90) / this.step;
    if (fy < 0 || fy > this.nLat - 1) return false;
    const i0 = Math.floor(fx);
    const j0 = Math.min(Math.floor(fy), this.nLat - 2);
    const i1 = (i0 + 1) % this.nLon;
    const tx = fx - i0;
    const ty = fy - j0;
    const a = j0 * this.nLon + i0;
    const b = j0 * this.nLon + i1;
    const c = (j0 + 1) * this.nLon + i0;
    const d = (j0 + 1) * this.nLon + i1;
    const w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
    this.sample.u = this.u[a] * w00 + this.u[b] * w10 + this.u[c] * w01 + this.u[d] * w11;
    this.sample.v = this.v[a] * w00 + this.v[b] * w10 + this.v[c] * w01 + this.v[d] * w11;
    return true;
  }

  /** The box streaks are kept in on the map: the bounds plus a margin, cut to the planet. */
  private mapRect(): [number, number, number, number] {
    const [lo0, lo1, la0, la1] = this.map!;
    const pw = (lo1 - lo0) * MAP_PAD;
    const ph = (la1 - la0) * MAP_PAD;
    return [Math.max(-180, lo0 - pw), Math.min(180, lo1 + pw), Math.max(-88, la0 - ph), Math.min(88, la1 + ph)];
  }

  /** Area-uniform random point: over the globe, or over the (padded) region box on a map. */
  private randomPoint(out: [number, number]): void {
    if (this.map) {
      const [a, b, c, d] = this.mapRect();
      out[0] = a + Math.random() * (b - a);
      out[1] = c + Math.random() * (d - c);
    } else {
      const s = Math.sin(MAX_LAT * DEG);
      out[0] = Math.random() * 360 - 180;
      out[1] = Math.asin((Math.random() * 2 - 1) * s) / DEG;
    }
  }

  /** Write the 3D (globe) or flat (map) position of lon/lat into the trail point at float index `at`. */
  private put(at: number, lon: number, lat: number): void {
    const p = this.pts;
    if (this.map) {
      p[at] = lon;
      p[at + 1] = lat;
      p[at + 2] = 0;
    } else {
      // same mapping as the globe's latLonToVec
      const phi = (lon + 180) * DEG;
      const theta = (90 - lat) * DEG;
      const st = Math.sin(theta);
      p[at] = -this.globeR * Math.cos(phi) * st;
      p[at + 1] = this.globeR * Math.cos(theta);
      p[at + 2] = this.globeR * Math.sin(phi) * st;
    }
  }

  private spawn(i: number): void {
    for (let tries = 0; tries < 6; tries++) {
      this.randomPoint(this.pt);
      if (this.wind(this.pt[0], this.pt[1]) && Math.hypot(this.sample.u, this.sample.v) >= MIN_FRAC * this.vmax) break;
    }
    this.lon[i] = this.pt[0];
    this.lat[i] = this.pt[1];
    this.age[i] = 0;
    this.life[i] = LIFE_MIN + Math.random() * LIFE_SPAN;
    this.spd[i] = Math.hypot(this.sample.u, this.sample.v);
    const o = i * TRAIL * 3;
    this.put(o, this.pt[0], this.pt[1]);
    // the whole trail starts folded onto the head
    for (let k = 1; k < TRAIL; k++) this.pts.copyWithin(o + k * 3, o, o + 3);
  }

  /** (Re)start every streak at a random age, so the picture is full at once instead of filling in. */
  private reseed(): void {
    if (!this.hasField) return;
    this.active = this.reduced ? Math.min(this.N, STATIC_COUNT) : this.map ? Math.round(this.N * MAP_SHARE) : this.N;
    this.geo.instanceCount = this.active * TRAIL;
    for (let i = 0; i < this.active; i++) {
      this.spawn(i);
      this.age[i] = Math.random() * this.life[i];
    }
    this.seeded = true;
    this.staticDirty = true;
    // a short warm-up so trails are already drawn out
    if (!this.reduced) for (let s = 0; s < TRAIL * 2; s++) this.advance(TRAIL_DT);
    this.updateInfo();
  }

  setReduced(on: boolean): void {
    if (on === this.reduced) return;
    this.reduced = on;
    this.reseed();
  }

  /** Degrees of arc per second for a wind speed: sped up, with weak winds kept visible. */
  private degPerSec(speed: number): number {
    return 1.4 + 8 * Math.min(1.5, speed / this.vmax);
  }

  private advance(dt: number): void {
    this.acc += dt;
    const shift = this.acc >= TRAIL_DT;
    if (shift) this.acc = this.acc % TRAIL_DT;
    const rect = this.map ? this.mapRect() : null;
    const pts = this.pts;
    for (let i = 0; i < this.active; i++) {
      this.age[i] += dt;
      let lon = this.lon[i];
      let lat = this.lat[i];
      let alive = this.age[i] <= this.life[i] && this.wind(lon, lat);
      const sp = alive ? Math.hypot(this.sample.u, this.sample.v) : 0;
      if (alive && sp < MIN_FRAC * this.vmax) alive = false;
      if (alive) {
        if (rect) alive = lon >= rect[0] && lon <= rect[1] && lat >= rect[2] && lat <= rect[3];
        else alive = Math.abs(lat) <= MAX_LAT + 1;
      }
      if (!alive) {
        this.spawn(i);
        continue;
      }
      const d = this.degPerSec(sp) * dt;
      lon += ((this.sample.u / sp) * d) / Math.max(0.2, Math.cos(lat * DEG));
      lat += (this.sample.v / sp) * d;
      // maps keep the longitude continuous (the wind lookup wraps it); the globe wraps it
      if (!rect) {
        if (lon > 180) lon -= 360;
        else if (lon < -180) lon += 360;
      }
      this.lon[i] = lon;
      this.lat[i] = lat;
      this.spd[i] = sp;
      const o = i * TRAIL * 3;
      if (shift) pts.copyWithin(o + 3, o, o + (TRAIL - 1) * 3);
      this.put(o, lon, lat);
    }
  }

  /** Static streamlines: from each seed, step back against the flow so the bright head shows the direction. */
  private buildStatic(): void {
    for (let i = 0; i < this.active; i++) {
      this.spawn(i);
      const o = i * TRAIL * 3;
      let lon = this.lon[i];
      let lat = this.lat[i];
      this.age[i] = this.life[i] * 0.5;
      for (let k = 1; k < TRAIL; k++) {
        if (this.wind(lon, lat)) {
          const sp = Math.hypot(this.sample.u, this.sample.v) || 1e-6;
          const d = 0.1 + 0.25 * Math.min(1, sp / this.vmax);
          lon -= ((this.sample.u / sp) * d) / Math.max(0.2, Math.cos(lat * DEG));
          lat -= (this.sample.v / sp) * d;
          if (!this.map) {
            if (lon > 180) lon -= 360;
            else if (lon < -180) lon += 360;
          }
        }
        this.put(o + k * 3, lon, lat);
      }
    }
    this.staticDirty = false;
  }

  private updateInfo(): void {
    const reduced = this.reduced;
    for (let i = 0; i < this.active; i++) {
      const f = this.age[i] / this.life[i];
      this.info[i * 2] = this.spd[i];
      this.info[i * 2 + 1] = reduced ? 1 : Math.min(1, f * 5, (1 - f) * 3);
    }
    this.infoAttr.needsUpdate = true;
    this.ptsBuf.needsUpdate = true;
  }

  /** Advance the streaks by `dt` seconds and refill the vertex buffers. */
  update(dt: number): void {
    if (!this.visible || !this.hasField || !this.seeded) return;
    if (this.reduced) {
      if (!this.staticDirty) return;
      this.buildStatic();
    } else {
      this.advance(dt);
    }
    this.updateInfo();
  }
}
