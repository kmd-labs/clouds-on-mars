/**
 * The day-night boundary on the globe and the 2D map. The night side is dimmed inside the planet's and the cloud
 * layer's own shaders (TERMINATOR_GLSL); the thin line at the boundary is a separate shell above the clouds.
 * Everything is geometry from the subsolar point, in the latitude and longitude of each pixel: the decorative
 * light (uSunDir) plays no part.
 */
import * as THREE from 'three';
import { SubsolarPoint } from '../../core/utils/mars-clock';

export interface TerminatorUniforms {
  [name: string]: THREE.IUniform;
}

/** Uniforms shared by the planet's material, the cloud layer's and the line. */
export function terminatorUniforms(): TerminatorUniforms {
  return {
    uTermSun: { value: new THREE.Vector3(1, 0, 0) }, // towards the Sun: x = 0°E on the equator, z = north pole
    uTermOn: { value: 0 }, // 0 … 1, faded
    uTermClip: { value: 1e9 } // nothing right of this drawing-buffer pixel (split screen: another map or day)
  };
}

/** Cosine of the solar zenith angle at a point of the whole-planet uv (v = 1 at the north pole). */
const MU_GLSL = `
  uniform vec3 uTermSun;
  uniform float uTermOn;
  uniform float uTermClip;
  float sunCosine(vec2 uv) {
    float lon = (uv.x - 0.5) * 6.28318531;
    float lat = (uv.y - 0.5) * 3.14159265;
    return dot(vec3(cos(lat) * cos(lon), cos(lat) * sin(lon), sin(lat)), uTermSun);
  }
`;

/** Declarations for a fragment shader, and how much night a pixel has: 0 by day, up to 1 about 12° past the line. */
export const TERMINATOR_GLSL = `${MU_GLSL}
  float nightAt(vec2 uv) {
    float below = -sunCosine(uv);
    float night = 0.45 * smoothstep(-0.004, 0.006, below) + 0.55 * smoothstep(0.0, 0.21, below);
    return night * uTermOn * step(gl_FragCoord.x, uTermClip);
  }
`;

/** Degrees of longitude from a to b the short way round. */
const shortWay = (a: number, b: number) => ((((b - a + 180) % 360) + 360) % 360) - 180;

export class TerminatorLayer {
  private readonly material: THREE.ShaderMaterial;
  private readonly geos: THREE.BufferGeometry[];
  private readonly meshes: THREE.Mesh[];
  /** The subsolar point on screen and how fast it moves (degrees, degrees a second); the longitude is not wrapped. */
  private readonly at = { lat: 0, lon: 0 };
  private readonly speed = { lat: 0, lon: 0 };
  private to: SubsolarPoint | null = null;
  /** Response time of the glide: about a third of the time it takes to come to rest. */
  private ease = 0.3;
  private fade = 0.5;
  private on = 0;

  constructor(private readonly uniforms: TerminatorUniforms, radius: number, px: number, ink: string, casing: string, globe: THREE.Object3D, map: THREE.Object3D) {
    this.material = new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uPx: { value: px }, uInk: { value: new THREE.Color(ink) }, uCasing: { value: new THREE.Color(casing) } },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        ${MU_GLSL}
        uniform float uPx;
        uniform vec3 uInk;
        uniform vec3 uCasing;
        varying vec2 vUv;
        void main() {
          float mu = sunCosine(vUv);
          float d = abs(mu) / max(fwidth(mu), 1e-6); // drawing-buffer pixels from the boundary
          float core = 1.0 - smoothstep(0.3 * uPx, 0.3 * uPx + 1.0, d);
          float halo = 1.0 - smoothstep(1.0 * uPx, 1.0 * uPx + 1.6, d);
          float alpha = max(core * 0.72, halo * 0.32) * uTermOn * step(gl_FragCoord.x, uTermClip);
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(mix(uCasing, uInk, core), alpha);
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false
    });
    this.geos = [new THREE.SphereGeometry(radius * 1.0048, 192, 96), new THREE.PlaneGeometry(360, 180)];
    this.meshes = this.geos.map(g => new THREE.Mesh(g, this.material));
    this.meshes[1].position.z = 0.03;
    for (const m of this.meshes) {
      m.renderOrder = 1.6;
      m.visible = false;
    }
    globe.add(this.meshes[0]);
    map.add(this.meshes[1]);
  }

  /**
   * The boundary wanted now (null: fade it away). It glides there from wherever it is and at whatever speed it has,
   * so a new target on the way bends the movement instead of starting it again. A longer way takes longer.
   * `frameSeconds`: while playing, how long each picture stands; `reduced`: no visible glide.
   */
  set(sun: SubsolarPoint | null, frameSeconds: number | null, reduced: boolean): void {
    this.fade = reduced ? 0.12 : 0.5;
    if (!sun) {
      this.to = null;
      return;
    }
    if (this.on === 0) {
      // Nothing on screen to glide from
      Object.assign(this.at, { lat: sun.lat, lon: sun.lon });
      Object.assign(this.speed, { lat: 0, lon: 0 });
      this.to = { ...sun };
      return;
    }
    // The nearer way round, seen from a little ahead: a target almost opposite does not turn the movement back
    const ahead = this.at.lon + Math.max(-60, Math.min(60, this.speed.lon * 0.3));
    this.to = { ...sun, lon: ahead + shortWay(ahead, sun.lon) };
    const way = Math.min(1, Math.abs(this.to.lon - this.at.lon) / 180);
    const free = 0.24 + 0.3 * Math.sqrt(way);
    this.ease = reduced ? 0.03 : frameSeconds === null ? free : Math.max(0.08, Math.min(0.6, frameSeconds * 0.25));
  }

  /** Advance the glide and the fade; true while something still moves. `place` hears where the Sun now stands. */
  step(dt: number, place: (lat: number, lon: number, on: number) => void): boolean {
    const want = this.to ? 1 : 0;
    this.on = want > this.on ? Math.min(1, this.on + dt / this.fade) : Math.max(0, this.on - dt / this.fade);
    let gliding = false;
    if (this.to) {
      for (const k of ['lat', 'lon'] as const) gliding = this.glide(k, this.to[k], dt) || gliding;
      if (!gliding) this.to.lon = this.at.lon = shortWay(0, this.at.lon);
    }
    const lat = (this.at.lat * Math.PI) / 180;
    const lon = (this.at.lon * Math.PI) / 180;
    const shown = this.on * this.on * (3 - 2 * this.on);
    (this.uniforms['uTermSun'].value as THREE.Vector3).set(Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat));
    this.uniforms['uTermOn'].value = shown;
    for (const m of this.meshes) m.visible = this.on > 0;
    place(this.at.lat, shortWay(0, this.at.lon), shown);
    return this.on !== want || gliding;
  }

  /** A critically damped spring, solved exactly so that any frame rate draws the same path. False once at rest. */
  private glide(k: 'lat' | 'lon', to: number, dt: number): boolean {
    const off = this.at[k] - to;
    if (Math.abs(off) < 0.02 && Math.abs(this.speed[k]) < 0.1) {
      this.at[k] = to;
      this.speed[k] = 0;
      return false;
    }
    const w = 2 / this.ease;
    const b = this.speed[k] + w * off;
    const decay = Math.exp(-w * dt);
    this.at[k] = to + (off + b * dt) * decay;
    this.speed[k] = (b - w * (off + b * dt)) * decay;
    return true;
  }

  dispose(): void {
    this.geos.forEach(g => g.dispose());
    this.material.dispose();
  }
}
