import { Injectable } from '@angular/core';

/** The view a shared link names: the place in the middle, and the camera distance (globe) or degrees per px (2D map). */
export interface LinkCamera {
  lat: number;
  lon: number;
  zoom: number;
}

/** Allowed third number: the globe camera's distance from the centre (scene units), or the map's degrees per CSS px. */
const RANGE = { globe: [10.12, 110], map: [0.04, 5] } as const;

/** `cam=lat,lon,zoom` of a link's hash; null when absent or anything about it is not valid. */
export function parseCamera(hash: string): LinkCamera | null {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  const view = p.get('v');
  const parts = p.get('cam')?.split(',') ?? [];
  if (view === 'heights' || parts.length !== 3 || !parts.every(s => /^-?\d+(\.\d+)?$/.test(s))) return null;
  const [lat, lon, zoom] = parts.map(Number);
  const [min, max] = RANGE[view === 'map' ? 'map' : 'globe'];
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && zoom >= min && zoom <= max ? { lat, lon, zoom } : null;
}

export const formatCamera = (c: LinkCamera): string => `${c.lat.toFixed(2)},${c.lon.toFixed(2)},${+c.zoom.toPrecision(5)}`;

/**
 * The camera of a shared link. It is only read when the app opens and only written into the link being shared,
 * never into the address bar. A link that names one starts exactly there: while `holds`, the globe ignores the
 * turns it would make by itself to a photo, a profile or a cloud. The first press or key outside the globe ends that.
 */
@Injectable({ providedIn: 'root' })
export class CameraLinkService {
  readonly wanted = parseCamera(location.hash);
  holds = this.wanted !== null;
  /** The visitor has moved the view since: a resize must not put the link's camera back. */
  moved = false;
  /** Set by the globe: the camera as it is now (null before there is one). */
  read: () => LinkCamera | null = () => null;

  constructor() {
    if (!this.holds) return;
    const off = new AbortController();
    const release = (e: Event) => {
      // Dragging and zooming the globe or map is not a request to go anywhere
      if (e.target instanceof HTMLCanvasElement) {
        this.moved = true;
        return;
      }
      this.holds = false;
      off.abort();
    };
    for (const type of ['pointerdown', 'keydown', 'wheel']) window.addEventListener(type, release, { capture: true, passive: true, signal: off.signal });
  }
}
