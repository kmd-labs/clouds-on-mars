import { Injectable, signal } from '@angular/core';

/** The planet in its default framing for the window as it is now, CSS px. */
export interface HomeDisc {
  cx: number;
  cy: number;
  r: number;
  height: number;
}

type Look = (lat: number, lon: number) => void;

/**
 * What the globe tells the windows around it. `home` is a signal (it changes with the window and the dock); the
 * place under the camera changes every frame while turning, so it goes to plain listeners that move an element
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
}
