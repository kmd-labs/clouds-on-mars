import { Injectable, signal } from '@angular/core';
import { Rover, RoversSnapshot } from '../models/clouds.model';

/** Daily rover snapshot written by `scripts/fetch-rovers.mjs` (NASA MMGIS) and refreshed in CI. */
@Injectable({ providedIn: 'root' })
export class RoversService {
  readonly rovers = signal<Rover[]>([]);
  readonly generated = signal<string | null>(null);

  async load(): Promise<void> {
    try {
      const r = await fetch('assets/data/rovers.json');
      if (!r.ok) throw new Error(`rovers.json: HTTP ${r.status}`);
      const snap = (await r.json()) as RoversSnapshot;
      this.rovers.set(snap.rovers);
      this.generated.set(snap.generated);
    } catch (e) {
      console.warn('Rover snapshot unavailable', e);
    }
  }
}
