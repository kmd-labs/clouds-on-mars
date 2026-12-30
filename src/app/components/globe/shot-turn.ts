import * as THREE from 'three';

/** A photo farther than this from the middle of the view turns the globe to it. */
const OUT_OF_SIGHT_DEG = 50;
/** The camera stays off the poles, so the planet keeps its usual bearing. */
const MAX_LAT = 45;
/** Critically damped spring: a turn of half the planet settles in about 1.6 s. */
const SMOOTH_S = 0.4;

const DEG = Math.PI / 180;
const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;

/** [lat, lon] of a camera position (the inverse of the globe's latLonToVec). */
function latLon(p: THREE.Vector3): [number, number] {
  return [90 - Math.acos(THREE.MathUtils.clamp(p.y / p.length(), -1, 1)) / DEG, wrap(Math.atan2(p.z, -p.x) / DEG - 180)];
}

function angle(a: [number, number], b: [number, number]): number {
  const c = Math.sin(a[0] * DEG) * Math.sin(b[0] * DEG) + Math.cos(a[0] * DEG) * Math.cos(b[0] * DEG) * Math.cos((a[1] - b[1]) * DEG);
  return Math.acos(THREE.MathUtils.clamp(c, -1, 1)) / DEG;
}

/**
 * Turns the globe to the middle of the observed area of the photo on screen: by latitude and longitude (no roll, the
 * distance stays), only when that place is out of sight, and not after the visitor has dragged or zoomed until the
 * next step or play press.
 */
export class ShotTurn {
  private target: [number, number] | null = null;
  private velocity: [number, number] = [0, 0];
  private key = '';
  private nonce = -1;
  private suspended = false;
  /** The very first photo of a visit (a link) is simply there. */
  private first = true;

  suspend(): void {
    this.suspended = true;
    this.stop();
  }

  stop(): void {
    this.target = null;
    this.velocity = [0, 0];
  }

  /** Once per drawn frame. Moves `camera` and returns whether it has farther to go. */
  step(camera: THREE.Vector3, centre: [number, number] | undefined, key: string, nonce: number, instant: boolean, held: boolean, dt: number): boolean {
    if (nonce !== this.nonce) {
      this.nonce = nonce;
      this.suspended = false;
      this.key = '';
    }
    if (key !== this.key) {
      this.key = key;
      const snap = this.first;
      this.first = false;
      if (!centre) this.stop();
      else if (!this.suspended && !held && angle(centre, this.target ?? latLon(camera)) > OUT_OF_SIGHT_DEG) {
        this.target = [THREE.MathUtils.clamp(centre[0], -MAX_LAT, MAX_LAT), centre[1]];
        if (snap) instant = true;
      }
    }
    if (!this.target) return false;
    const now = latLon(camera);
    const r = camera.length();
    const gap: [number, number] = [this.target[0] - now[0], wrap(this.target[1] - now[1])];
    const next: [number, number] = [this.target[0], this.target[1]];
    let done = instant || (Math.hypot(...gap) < 0.05 && Math.hypot(...this.velocity) < 0.5);
    if (!done) {
      const w = 2 / SMOOTH_S;
      const x = w * dt;
      const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
      for (const k of [0, 1] as const) {
        const temp = (this.velocity[k] - w * gap[k]) * dt;
        this.velocity[k] = (this.velocity[k] - w * temp) * decay;
        next[k] = now[k] + gap[k] + (-gap[k] + temp) * decay;
      }
    }
    const phi = (next[1] + 180) * DEG;
    const theta = (90 - next[0]) * DEG;
    camera.set(-r * Math.cos(phi) * Math.sin(theta), r * Math.cos(theta), r * Math.sin(phi) * Math.sin(theta));
    if (done) this.stop();
    return !done;
  }
}
