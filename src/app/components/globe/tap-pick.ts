import * as THREE from 'three';
import { Place, ReadoutService } from '../../core/services/readout.service';

/** A second tap within this time and distance is a double tap (which reframes), not two readings. */
const DOUBLE_MS = 350;
const DOUBLE_PX = 32;
/** A press that moved farther or lasted longer than this is a drag. */
const MOVE_MOUSE_PX = 5;
const MOVE_TOUCH_PX = 12;
const HOLD_MS = 500;

export interface TapHost {
  canvas: HTMLCanvasElement;
  readout: ReadoutService;
  camera(): THREE.PerspectiveCamera;
  mapCamera(): THREE.OrthographicCamera;
  mapOn(): boolean;
  /** Globe radius. */
  R: number;
  latLonToVec(lat: number, lon: number, r: number, target?: THREE.Vector3): THREE.Vector3;
  /** An open header panel: the tap only closes it. */
  busy(): boolean;
  split(): number;
  requestRender(): void;
}

/** Turns a tap or click on the globe or 2D map into a place to read, and keeps the pin on it. */
export class TapPick {
  private readonly ray = new THREE.Raycaster();
  private readonly v = new THREE.Vector3();
  private down: { id: number; x: number; y: number; t: number; far: boolean; touch: boolean } | null = null;
  private pending: { timer: number; x: number; y: number } | null = null;
  private lastTap = { x: 0, y: 0, t: -1e9 };
  private readonly off = new AbortController();

  constructor(private readonly host: TapHost) {
    const c = host.canvas;
    const signal = this.off.signal;
    c.addEventListener('pointerdown', e => {
      // A second finger makes it a pinch
      if (!e.isPrimary || e.button !== 0 || host.busy()) {
        this.down = null;
        return;
      }
      this.down = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, far: false, touch: e.pointerType === 'touch' };
    }, { signal });
    c.addEventListener('pointermove', e => {
      const d = this.down;
      if (d && e.pointerId === d.id && Math.hypot(e.clientX - d.x, e.clientY - d.y) > (d.touch ? MOVE_TOUCH_PX : MOVE_MOUSE_PX)) d.far = true;
    }, { signal });
    c.addEventListener('pointercancel', () => (this.down = null), { signal });
    c.addEventListener('pointerup', e => {
      const d = this.down;
      this.down = null;
      if (!d || e.pointerId !== d.id || d.far || e.timeStamp - d.t > HOLD_MS) return;
      const second = e.timeStamp - this.lastTap.t < DOUBLE_MS && Math.hypot(e.clientX - this.lastTap.x, e.clientY - this.lastTap.y) < DOUBLE_PX;
      this.lastTap = { x: e.clientX, y: e.clientY, t: second ? -1e9 : e.timeStamp };
      this.cancel();
      if (second) return;
      const x = e.clientX;
      const y = e.clientY;
      this.pending = { x, y, timer: window.setTimeout(() => this.read(x, y), DOUBLE_MS) };
    }, { signal });
    // A slow double click still reframes: it must not leave a reading behind
    c.addEventListener('dblclick', () => this.cancel(), { signal });
  }

  dispose(): void {
    this.cancel();
    this.off.abort();
  }

  /** Once per drawn frame: where the pinned place is now. */
  frame(): void {
    const p = this.host.readout.point();
    if (!p) return;
    const c = this.host.canvas;
    const box = c.getBoundingClientRect();
    let visible = true;
    if (this.host.mapOn()) {
      this.v.set(p.lon, p.lat, 0).project(this.host.mapCamera());
    } else {
      const camera = this.host.camera();
      this.host.latLonToVec(p.lat, p.lon, this.host.R * 1.002, this.v);
      visible = this.v.dot(camera.position) > this.host.R * this.host.R;
      this.v.project(camera);
    }
    const x = box.left + (this.v.x * 0.5 + 0.5) * box.width;
    const y = box.top + (-this.v.y * 0.5 + 0.5) * box.height;
    visible &&= x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
    const right = x > box.left + this.host.split() * box.width;
    if (right !== this.host.readout.rightSide()) this.host.readout.rightSide.set(right);
    this.host.readout.pin(x, y, visible);
  }

  private cancel(): void {
    if (this.pending) clearTimeout(this.pending.timer);
    this.pending = null;
  }

  private read(x: number, y: number): void {
    this.pending = null;
    const place = this.pick(x, y);
    if (!place) {
      this.host.readout.close();
      return;
    }
    this.host.readout.rightSide.set(x > this.host.canvas.getBoundingClientRect().left + this.host.split() * this.host.canvas.clientWidth);
    this.host.readout.open(place);
    this.host.requestRender();
  }

  /** The place under a screen point; null beside the planet or off the map. */
  private pick(x: number, y: number): Place | null {
    const box = this.host.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((x - box.left) / box.width) * 2 - 1, -((y - box.top) / box.height) * 2 + 1);
    if (this.host.mapOn()) {
      this.v.set(ndc.x, ndc.y, 0).unproject(this.host.mapCamera());
      return Math.abs(this.v.x) <= 180 && Math.abs(this.v.y) <= 90 ? { lat: this.v.y, lon: this.v.x } : null;
    }
    this.ray.setFromCamera(ndc, this.host.camera());
    const hit = this.ray.ray.intersectSphere(new THREE.Sphere(new THREE.Vector3(), this.host.R), this.v);
    if (!hit) return null;
    const lat = (Math.asin(hit.y / hit.length()) * 180) / Math.PI;
    let lon = (Math.atan2(hit.z, -hit.x) * 180) / Math.PI - 180;
    if (lon < -180) lon += 360;
    return { lat, lon };
  }
}
