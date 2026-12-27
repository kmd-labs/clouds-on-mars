/**
 * Which days are on screen, and how strongly. Pure timing and weights, no drawing.
 *
 * While playing, the clock is a continuous position in days (day `i` + `u`, u in [-0.5, 0.5)). Around the middle of
 * its day the picture is that day alone; around the change of date it eases into the next one. The selected day (and
 * so the date label) is always the nearest one. Paused, the target is the selected day alone.
 *
 * Anything that is not the clock moving (a step, a drag, play, pause, a setting, the wrap to the first day) is a
 * soft crossfade from whatever is on screen to the new target.
 */

/** Days on screen at once at most (samplers in the shader). */
export const BLEND_DAYS = 4;

export const FADE_STEP_S = 0.35;
export const FADE_SETTLE_S = 0.5;
export const FADE_WRAP_S = 0.8;
export const FADE_REDUCED_S = 0.12;

export type Weights<T> = Map<T, number>;

/** Share of a day during which the picture changes to the next one; the rest of the time a day stands still. */
const CHANGE = 0.6;

/** Weights of the previous, nearest and next day at offset `u` from the middle of the nearest. */
export function kernel(u: number): [number, number, number] {
  const x = Math.max(0, (Math.abs(u) - (1 - CHANGE) / 2) / CHANGE); // 0 … 0.5, half way at the change of date
  const w = x * x * (3 - 2 * x);
  return u < 0 ? [w, 1 - w, 0] : [0, 1 - w, w];
}

export class Crossfade<T> {
  private from: Weights<T> | null = null;
  private t = 0;
  private dur = 0;
  /** What is on screen now. */
  shown: Weights<T> = new Map();

  get active(): boolean {
    return this.from !== null;
  }

  /** Start fading from what is on screen towards whatever `update` is given next. */
  start(seconds: number): void {
    if (!this.shown.size) return;
    this.from = new Map(this.shown);
    this.t = 0;
    this.dur = seconds;
  }

  /** Show the next target at once. */
  cut(): void {
    this.from = null;
    this.shown = new Map();
  }

  /** Move towards `target` (null while its days are not ready: the picture holds). */
  update(target: Weights<T> | null, dt: number): void {
    if (!target) return;
    if (!this.from) {
      this.shown = target;
      return;
    }
    this.t = Math.min(1, this.t + dt / this.dur);
    const k = this.t * this.t * (3 - 2 * this.t);
    const mix: Weights<T> = new Map();
    for (const [key, w] of this.from) mix.set(key, w * (1 - k));
    for (const [key, w] of target) mix.set(key, (mix.get(key) ?? 0) + w * k);
    // Several steps in quick succession can leave more days than the shader takes: drop the faintest
    const kept = [...mix].filter(([, w]) => w > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, BLEND_DAYS);
    const sum = kept.reduce((s, [, w]) => s + w, 0);
    this.shown = new Map(kept.map(([key, w]) => [key, w / sum]));
    if (this.t >= 1) {
      this.from = null;
      this.shown = target;
    }
  }

  /** Days that must stay in memory. */
  uses(key: T): boolean {
    return this.shown.has(key) || !!this.from?.has(key);
  }
}
