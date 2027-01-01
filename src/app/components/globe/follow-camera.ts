/**
 * "Follow photo": the one mechanism that moves the camera to the picture on screen (a VMC photo, a single scan or
 * image, an ACS profile). It works on three numbers, so the globe and the 2D map share it: latitude, longitude and
 * the logarithm of the distance on the globe; x, y and the logarithm of the zoom on the map. A critically damped
 * spring carries them, so a new aim on the way bends the movement without a jump, and nothing ever rolls.
 */

export type FollowMode = 'globe' | 'map';
type Vec = [number, number, number];

export interface FollowSubject {
  /** Changes with every new picture. */
  key: string;
  /** Where to look; the third value null keeps the present distance. */
  aim: [number, number, number | null];
  /** A long way to this picture is taken at half the pace (Hope's disks can be half a planet apart). */
  calm?: boolean;
}

export interface FollowFrame {
  mode: FollowMode;
  /** null: nothing to follow; undefined: not known yet (still loading). */
  subject: FollowSubject | null | undefined;
  now: Vec;
  /** The visitor's switch. */
  on: boolean;
  /** Changes with every step and play press of the visitor. */
  nonce: number;
  /** Animation off or reduced motion: no glide. */
  instant: boolean;
  /** A finger or the mouse is down, or another flight has the camera. */
  held: boolean;
  /** Time constant of the spring (s). */
  smooth: number;
  dt: number;
}

/** With following off, only the first picture of a visit (a link) turns the globe, and only when out of sight. */
const OUT_OF_SIGHT_DEG = 50;
/** A next picture this close to the present aim does not move the camera. */
const SAME_DEG = 4;
const SAME_ZOOM = 0.03;
/** From here on a `calm` picture's way is a long one. */
const LONG_WAY_DEG = 40;

const DEG = Math.PI / 180;
const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;

/** Degrees between two places on the globe, or units (also degrees) on the map. */
function apart(mode: FollowMode, a: Vec, b: Vec): number {
  if (mode === 'map') return Math.hypot(a[0] - b[0], a[1] - b[1]);
  const c = Math.sin(a[0] * DEG) * Math.sin(b[0] * DEG) + Math.cos(a[0] * DEG) * Math.cos(b[0] * DEG) * Math.cos((a[1] - b[1]) * DEG);
  return Math.acos(Math.max(-1, Math.min(1, c))) / DEG;
}

export class FollowCamera {
  private target: Vec | null = null;
  private velocity: Vec = [0, 0, 0];
  private key = '';
  private nonce = -1;
  private mode: FollowMode = 'globe';
  /** The visitor turned the planet: wait for the next step, play press or switch. */
  private suspended = false;
  /** The visitor zoomed: keep their distance until they reframe or use the switch. */
  private ownZoom = false;
  private first = true;
  private pace = 1;

  suspend(): void {
    this.suspended = true;
    this.stop();
  }

  keepZoom(): void {
    this.ownZoom = true;
    if (this.target) this.velocity[2] = 0;
  }

  /** Aim again at the present picture, at its own distance. */
  resume(): void {
    this.suspended = false;
    this.ownZoom = false;
    this.key = '';
  }

  releaseZoom(): void {
    this.ownZoom = false;
  }

  stop(): void {
    this.target = null;
    this.velocity = [0, 0, 0];
  }

  /** Once per drawn frame: where the camera should be now, or null to leave it. `moving` asks for another frame. */
  step(f: FollowFrame): { next: Vec | null; moving: boolean } {
    const still = { next: null, moving: false };
    if (f.nonce !== this.nonce) {
      this.nonce = f.nonce;
      this.suspended = false;
      this.key = '';
    }
    if (f.mode !== this.mode) {
      this.mode = f.mode;
      this.key = '';
      this.stop();
    }
    let instant = f.instant;
    const s = f.subject;
    if (s === undefined) return still;
    const first = this.first;
    this.first = false;
    // Switched off: the movement stops where it is
    if (!f.on && !first) {
      this.stop();
      return still;
    }
    if (s && s.key !== this.key) {
      this.key = s.key;
      const aim: Vec = [s.aim[0], s.aim[1], this.ownZoom || s.aim[2] === null ? f.now[2] : s.aim[2]];
      const from = this.target ?? f.now;
      const far = apart(f.mode, aim, from);
      const wanted = f.on ? far > SAME_DEG || Math.abs(aim[2] - from[2]) > SAME_ZOOM : f.mode === 'globe' && far > OUT_OF_SIGHT_DEG;
      if (wanted && !this.suspended && !f.held) {
        // Without the switch the distance is never touched
        this.target = f.on ? aim : [aim[0], aim[1], f.now[2]];
        this.pace = s.calm && far > LONG_WAY_DEG ? 2 : 1;
        if (first) instant = true;
      }
    }
    if (!this.target || f.held) return still;
    const t = this.target;
    if (this.ownZoom) t[2] = f.now[2];
    const gap: Vec = [t[0] - f.now[0], f.mode === 'globe' ? wrap(t[1] - f.now[1]) : t[1] - f.now[1], t[2] - f.now[2]];
    const done = instant || (Math.hypot(gap[0], gap[1]) < 0.05 && Math.abs(gap[2]) < 0.001 && Math.hypot(this.velocity[0], this.velocity[1]) < 0.5);
    const next: Vec = [t[0], t[1], t[2]];
    if (!done) {
      const w = 2 / (f.smooth * this.pace);
      const x = w * f.dt;
      const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
      for (const k of [0, 1, 2]) {
        const temp = (this.velocity[k] - w * gap[k]) * f.dt;
        this.velocity[k] = (this.velocity[k] - w * temp) * decay;
        next[k] = f.now[k] + gap[k] + (-gap[k] + temp) * decay;
      }
    } else this.stop();
    return { next, moving: !done };
  }
}
