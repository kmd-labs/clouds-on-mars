import { Injectable, signal } from '@angular/core';

/** Pause before the one automatic retry of a failed download. */
const RETRY_MS = 1500;

/** The map's code (components/map-parts) is a separate download: fetched once, retried once, then reported. */
@Injectable({ providedIn: 'root' })
export class MapCodeService {
  readonly ready = signal(false);
  readonly failed = signal(false);
  private pending: Promise<void> | null = null;

  load(): Promise<void> {
    return (this.pending ??= this.fetch());
  }

  private async fetch(): Promise<void> {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await import('../../components/map-parts');
        this.ready.set(true);
        return;
      } catch (error) {
        console.warn('The map could not be downloaded', error);
        if (!attempt) await new Promise(done => setTimeout(done, RETRY_MS));
      }
    }
    this.failed.set(true);
  }
}
