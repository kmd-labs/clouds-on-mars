/**
 * The pictures of twilight clouds on the globe and the 2D map: a soft ice-white veil just above the cloud layer.
 * Only the neighbourhood of each listed cloud is drawn (a feathered ellipse round its outline); the rest of the
 * IUVS strip, with its noise and unlisted patches, stays invisible. Lit by itself: these clouds are sunlit while the
 * ground below is dark.
 */
import * as THREE from 'three';
import { TWILIGHT_DIR, TwilightDay } from '../../core/services/twilight.service';
import { ShapesHalf } from '../../core/services/shapes.service';

const MARS_KM = 3389.5;
const DEG = Math.PI / 180;
/** Most listed clouds on one day. */
const MAX = 4;

const VERTEX = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Unit vectors: x to (0°, 0°), y to (0°, 90° E), z north
const FRAGMENT = `
  uniform sampler2D uMap;     // grey = sqrt(brightness above the twilight glow), alpha = observed
  uniform vec4 uBox;          // west, east, south, north (degrees); it may run past 180°
  uniform vec2 uClip;         // drawn between these drawing-buffer pixels (split screen)
  uniform vec3 uC[${MAX}];    // centre of each cloud
  uniform vec3 uA[${MAX}];    // its two axes, each divided by the semi-axis (in planet radii)
  uniform vec3 uB[${MAX}];
  uniform int uCount;
  uniform float uPhotoOpacity;
  varying vec2 vUv;

  void main() {
    if (gl_FragCoord.x < uClip.x || gl_FragCoord.x > uClip.y) discard;
    float lon = vUv.x * 360.0 - 180.0;
    float lat = vUv.y * 180.0 - 90.0;
    float la = radians(lat);
    float lo = radians(lon);
    vec3 p = vec3(cos(la) * cos(lo), cos(la) * sin(lo), sin(la));
    float near = 0.0;
    for (int i = 0; i < ${MAX}; i++) {
      if (i >= uCount) break;
      if (dot(p, uC[i]) < 0.0) continue;
      vec3 d = p - uC[i];
      near = max(near, 1.0 - smoothstep(0.85, 1.55, length(vec2(dot(d, uA[i]), dot(d, uB[i])))));
    }
    if (near <= 0.0) discard;
    vec2 t = vec2(mod(lon - uBox.x, 360.0), lat - uBox.z) / (uBox.yw - uBox.xz);
    if (t.x > 1.0 || t.y < 0.0 || t.y > 1.0) discard;
    // A little blur, so the scan's pixels do not read as blocks
    vec2 px = 1.3 / vec2(textureSize(uMap, 0));
    vec4 s = texture2D(uMap, t) * 0.4
      + (texture2D(uMap, t + vec2(px.x, px.y)) + texture2D(uMap, t + vec2(-px.x, px.y))
       + texture2D(uMap, t + vec2(px.x, -px.y)) + texture2D(uMap, t - px)) * 0.15;
    float v = s.a > 0.001 ? s.r / s.a : 0.0;
    float alpha = smoothstep(0.14, 0.7, v) * near * s.a * 0.94;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(mix(vec3(0.45, 0.60, 0.82), vec3(0.93, 0.97, 1.0), smoothstep(0.2, 0.85, v)), alpha * uPhotoOpacity);
    #include <colorspace_fragment>
  }
`;

const vec = (lat: number, lon: number) =>
  new THREE.Vector3(Math.cos(lat * DEG) * Math.cos(lon * DEG), Math.cos(lat * DEG) * Math.sin(lon * DEG), Math.sin(lat * DEG));

interface Slot {
  material: THREE.ShaderMaterial;
  meshes: THREE.Mesh[];
  side: ShapesHalf['side'];
  day: TwilightDay | null;
}

export class TwilightLayer {
  /** null = still loading. */
  private readonly textures = new Map<string, THREE.Texture | null>();
  private readonly loader = new THREE.TextureLoader();
  private readonly geos: THREE.BufferGeometry[];
  /** One per side of a split screen. */
  private readonly slots: Slot[];
  private splitPx = 0;

  constructor(
    radius: number,
    opacity: THREE.IUniform<number>,
    globe: THREE.Object3D,
    map: THREE.Object3D,
    private readonly requestRender: () => void
  ) {
    this.geos = [new THREE.SphereGeometry(radius * 1.0045, 192, 96), new THREE.PlaneGeometry(360, 180)];
    this.slots = [0, 1].map(() => {
      const vectors = () => Array.from({ length: MAX }, () => new THREE.Vector3());
      const material = new THREE.ShaderMaterial({
        uniforms: {
          uMap: { value: null },
          uBox: { value: new THREE.Vector4() },
          uClip: { value: new THREE.Vector2(-1e9, 1e9) },
          uC: { value: vectors() },
          uA: { value: vectors() },
          uB: { value: vectors() },
          uCount: { value: 0 },
          uPhotoOpacity: opacity
        },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: false
      });
      const meshes = this.geos.map(g => new THREE.Mesh(g, material));
      meshes[1].position.z = 0.015;
      for (const m of meshes) {
        m.renderOrder = 1.6;
        m.visible = false;
      }
      globe.add(meshes[0]);
      map.add(meshes[1]);
      return { material, meshes, side: 'all', day: null };
    });
  }

  /**
   * Show these days, one per side of the screen. All listed pictures are fetched ahead, so that playing across the
   * days never waits for one.
   */
  set(halves: { side: ShapesHalf['side']; day: TwilightDay }[], all: TwilightDay[], splitPx: number): void {
    all.forEach(d => this.load(d));
    this.splitPx = splitPx;
    this.slots.forEach((slot, i) => {
      slot.side = halves[i]?.side ?? 'all';
      slot.day = halves[i]?.day ?? null;
    });
    this.apply();
  }

  setSplit(splitPx: number): void {
    this.splitPx = splitPx;
    this.apply();
  }

  private load(day: TwilightDay): void {
    const { file, extent } = day.picture;
    if (this.textures.has(file)) return;
    this.textures.set(file, null);
    this.loader.load(
      TWILIGHT_DIR + file,
      tex => {
        tex.colorSpace = THREE.NoColorSpace;
        tex.premultiplyAlpha = true;
        tex.generateMipmaps = false;
        tex.minFilter = THREE.LinearFilter;
        tex.userData['extent'] = extent;
        this.textures.set(file, tex);
        this.apply();
      },
      undefined,
      () => {
        this.textures.delete(file);
        console.warn(`Could not load the twilight picture ${file}`);
      }
    );
  }

  private apply(): void {
    for (const slot of this.slots) {
      const u = slot.material.uniforms;
      const tex = slot.day && this.textures.get(slot.day.picture.file);
      for (const m of slot.meshes) m.visible = !!tex;
      if (!tex || !slot.day) continue;
      const e = tex.userData['extent'] as TwilightDay['picture']['extent'];
      u['uMap'].value = tex;
      (u['uBox'].value as THREE.Vector4).set(e.west, e.east, e.south, e.north);
      (u['uClip'].value as THREE.Vector2).set(slot.side === 'right' ? this.splitPx : -1e9, slot.side === 'left' ? this.splitPx : 1e9);
      const marks = slot.day.marks.slice(0, MAX);
      u['uCount'].value = marks.length;
      marks.forEach(([, lat, lon, a, b, bearing], i) => {
        const east = new THREE.Vector3(-Math.sin(lon * DEG), Math.cos(lon * DEG), 0);
        const centre = vec(lat, lon);
        const north = centre.clone().cross(east);
        const sin = Math.sin(bearing * DEG);
        const cos = Math.cos(bearing * DEG);
        (u['uC'].value as THREE.Vector3[])[i].copy(centre);
        (u['uA'].value as THREE.Vector3[])[i].copy(east).multiplyScalar(sin).addScaledVector(north, cos).multiplyScalar(MARS_KM / a);
        (u['uB'].value as THREE.Vector3[])[i].copy(east).multiplyScalar(cos).addScaledVector(north, -sin).multiplyScalar(MARS_KM / b);
      });
    }
    this.requestRender();
  }

  dispose(): void {
    this.textures.forEach(t => t?.dispose());
    this.geos.forEach(g => g.dispose());
    this.slots.forEach(s => s.material.dispose());
  }
}
