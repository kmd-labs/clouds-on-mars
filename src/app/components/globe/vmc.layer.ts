/**
 * The VMC photo on the globe and the 2D map. The picture itself is mixed into the planet's own shader (so it lies on
 * the surface, under tracks and clouds); the thin outline of its footprint is a separate shell above the clouds.
 */
import * as THREE from 'three';
import { VMC_DIR, VmcImage } from '../../core/services/vmc.service';

const PHOTO_AT = `
  uniform sampler2D uPhoto;   // equirectangular, north up, premultiplied alpha
  uniform vec4 uPhotoBox;     // west, east, south, north (degrees)
  uniform float uPhotoClipX;  // nothing right of this drawing-buffer pixel (pinned-day split screen)
  // The photo at a point of the whole-planet uv (v = 1 at the north pole); transparent outside its box
  vec4 photoAt(vec2 uv) {
    vec2 at = vec2(uv.x * 360.0 - 180.0, uv.y * 180.0 - 90.0);
    vec2 t = (at - uPhotoBox.xz) / (uPhotoBox.yw - uPhotoBox.xz);
    // A box 360 wide has no side edges: testing them would cut a line along ±180°, where t.x runs a hair past 0 or 1
    float inX = max(step(0.0, t.x) * step(t.x, 1.0), step(359.0, uPhotoBox.y - uPhotoBox.x));
    float inside = inX * step(0.0, t.y) * step(t.y, 1.0);
    return texture2D(uPhoto, t) * inside * step(gl_FragCoord.x, uPhotoClipX);
  }
`;

/** Declarations and the mixing step for the planet's fragment shader (`col` is the shaded surface, linear). */
export const PHOTO_GLSL = `${PHOTO_AT}
  uniform float uPhotoOn;
  uniform float uPhotoGain;
`;
export const PHOTO_MIX = `
  if (uPhotoOn > 0.5) {
    vec4 photo = photoAt(vUv);
    if (photo.a > 0.004) col = mix(col, pow(photo.rgb / photo.a, vec3(2.2)) * uPhotoGain, photo.a);
  }
`;

export interface PhotoUniforms {
  [name: string]: THREE.IUniform;
}

/** Uniforms shared by the planet's material and the outline. */
export function photoUniforms(): PhotoUniforms {
  const empty = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat);
  empty.needsUpdate = true;
  return {
    uPhoto: { value: empty },
    uPhotoBox: { value: new THREE.Vector4(-180, 180, -90, 90) },
    uPhotoClipX: { value: 1e9 },
    uPhotoOn: { value: 0 },
    uPhotoGain: { value: 1 }
  };
}

export class VmcLayer {
  /** null = still loading. */
  private readonly textures = new Map<string, THREE.Texture | null>();
  private readonly loader = new THREE.TextureLoader();
  private readonly outline: THREE.ShaderMaterial;
  private readonly geos: THREE.BufferGeometry[];
  private readonly meshes: THREE.Mesh[];
  private want: VmcImage | null = null;
  private playing = false;

  constructor(
    private readonly uniforms: PhotoUniforms,
    radius: number,
    px: number,
    globe: THREE.Object3D,
    map: THREE.Object3D,
    private readonly requestRender: () => void
  ) {
    this.outline = new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uPx: { value: px } },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        ${PHOTO_AT}
        uniform float uPx;
        varying vec2 vUv;
        void main() {
          float a = photoAt(vUv).a;
          float w = fwidth(a);
          if (w < 1e-4) discard;
          float d = abs(a - 0.2) / w; // drawing-buffer pixels from the contour
          float core = 1.0 - smoothstep(0.25 * uPx, 0.25 * uPx + 1.0, d);
          float casing = 1.0 - smoothstep(1.1 * uPx, 1.1 * uPx + 1.2, d);
          float alpha = max(core * 0.62, casing * 0.3);
          if (alpha < 0.02) discard;
          gl_FragColor = vec4(mix(vec3(0.001, 0.003, 0.008), vec3(0.72, 0.84, 1.0), core), alpha);
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false
    });
    this.geos = [new THREE.SphereGeometry(radius * 1.0045, 192, 96), new THREE.PlaneGeometry(360, 180)];
    this.meshes = this.geos.map(g => new THREE.Mesh(g, this.outline));
    this.meshes[1].position.z = 0.02;
    for (const m of this.meshes) {
      m.renderOrder = 1.5;
      m.visible = false;
    }
    globe.add(this.meshes[0]);
    map.add(this.meshes[1]);
  }

  /**
   * The photo that belongs to the shown day (null: none) and the ones beside it in time, which are fetched ahead.
   * While playing, the previous photo stays until the next one has arrived, so nothing blinks.
   */
  set(want: VmcImage | null, neighbours: VmcImage[], playing: boolean): void {
    this.want = want;
    this.playing = playing;
    const keep = want ? [want, ...neighbours] : [];
    for (const image of keep) this.load(image);
    this.apply();
    const shown = this.uniforms['uPhoto'].value as THREE.Texture;
    for (const [id, tex] of this.textures) {
      if (!tex || tex === shown || keep.some(i => i.id === id)) continue;
      tex.dispose();
      this.textures.delete(id);
    }
  }

  private load(image: VmcImage): void {
    if (this.textures.has(image.id)) return;
    this.textures.set(image.id, null);
    this.loader.load(
      VMC_DIR + image.map.file,
      tex => {
        tex.colorSpace = THREE.NoColorSpace;
        tex.premultiplyAlpha = true;
        tex.generateMipmaps = false;
        tex.minFilter = THREE.LinearFilter;
        // A picture across ±180° is 360° wide: no seam there
        if (image.map.extent.east - image.map.extent.west >= 359) tex.wrapS = THREE.RepeatWrapping;
        tex.userData['extent'] = image.map.extent;
        this.textures.set(image.id, tex);
        this.apply();
      },
      undefined,
      () => {
        this.textures.delete(image.id);
        console.warn(`Could not load the VMC photo ${image.map.file}`);
      }
    );
  }

  private apply(): void {
    const tex = this.want && this.textures.get(this.want.id);
    if (tex) {
      const e = tex.userData['extent'] as VmcImage['map']['extent'];
      this.uniforms['uPhoto'].value = tex;
      (this.uniforms['uPhotoBox'].value as THREE.Vector4).set(e.west, e.east, e.south, e.north);
      this.show(true);
    } else if (!this.want || !this.playing) {
      this.show(false);
    }
    this.requestRender();
  }

  private show(on: boolean): void {
    this.uniforms['uPhotoOn'].value = on ? 1 : 0;
    for (const m of this.meshes) m.visible = on;
  }

  dispose(): void {
    this.textures.forEach(t => t?.dispose());
    this.geos.forEach(g => g.dispose());
    this.outline.dispose();
  }
}
