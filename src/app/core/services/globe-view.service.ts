import { Injectable, signal } from '@angular/core';

/** The planet in its default framing for the window as it is now, CSS px. */
export interface HomeDisc {
  cx: number;
  cy: number;
  r: number;
  height: number;
}

type Look = (lat: number, lon: number) => void;
/** Where the Sun stands overhead, and how strongly the night is drawn (0..1). */
type Sun = (lat: number, lon: number, on: number) => void;

/**
 * What the globe tells the windows around it. `home` is a signal (it changes with the window and the dock); the
 * place under the camera and the gliding day-night boundary change every frame while they move, so they go to plain listeners that move an element
 * themselves, without a change detection.
 */
@Injectable({ providedIn: 'root' })
export class GlobeViewService {
  readonly home = signal<HomeDisc | null>(null, {
    equal: (a, b) => a?.cx === b?.cx && a?.cy === b?.cy && a?.r === b?.r && a?.height === b?.height
  });

  private readonly listeners = new Set<Look>();
  private last: [number, number] | null = null;

  /** The globe: the point below the camera (the centre of the view), degrees, longitude -180..180. */
  look(lat: number, lon: number): void {
    if (this.last && Math.abs(this.last[0] - lat) < 0.01 && Math.abs(this.last[1] - lon) < 0.01) return;
    this.last = [lat, lon];
    for (const listener of this.listeners) listener(lat, lon);
  }

  /** Follow that point, starting with where it is now; returns the way to stop. */
  watch(listener: Look): () => void {
    this.listeners.add(listener);
    if (this.last) listener(...this.last);
    return () => this.listeners.delete(listener);
  }

  private readonly sunListeners = new Set<Sun>();
  private lastSun: [number, number, number] | null = null;

  /** The day-night layer: the subsolar point as drawn in this frame. */
  sun(lat: number, lon: number, on: number): void {
    const l = this.lastSun;
    if (l && l[0] === lat && l[1] === lon && l[2] === on) return;
    this.lastSun = [lat, lon, on];
    for (const listener of this.sunListeners) listener(lat, lon, on);
  }

  /** Follow that point like `watch`. */
  watchSun(listener: Sun): () => void {
    this.sunListeners.add(listener);
    if (this.lastSun) listener(...this.lastSun);
    return () => this.sunListeners.delete(listener);
  }
}
