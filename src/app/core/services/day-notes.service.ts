import { Injectable, computed, inject, signal } from '@angular/core';
import { DAY_NOTES, DayNote } from '../constants/day-notes';
import { CloudsDataService } from './clouds-data.service';
import { MarsStateService } from './mars-state.service';
import { dayOf } from '../utils/shots';

/** Which day note belongs to what is on screen, and the way from one to the next. */
@Injectable({ providedIn: 'root' })
export class DayNotesService {
  private readonly data = inject(CloudsDataService);
  private readonly state = inject(MarsStateService);

  /** The note of the shown day in the shown dataset. */
  readonly current = computed<DayNote | null>(() => {
    const frame = this.data.frames()[this.state.frameIndex()];
    const id = this.data.meta()?.id;
    if (!frame || !id || id !== this.state.datasetId() || this.state.displayMode() === 'base') return null;
    return DAY_NOTES.find(n => n.datasets.includes(id) && n.dates.includes(dayOf(frame.date))) ?? null;
  });

  private readonly closed = signal<DayNote | null>(null);
  readonly shown = computed(() => (this.current() === this.closed() ? null : this.current()));
  /** The cloud shape outlines were switched on for a note, so leaving it switches them off. */
  private shapesBorrowed = false;

  close(): void {
    this.closed.set(this.current());
  }

  /** The button beside the date: bring back a closed note, else go on to the next one. */
  async look(): Promise<void> {
    const current = this.current();
    if (current && this.closed() === current) this.closed.set(null);
    else if (current) await this.step(1);
    else await this.go(this.nearest());
  }

  step(dir: -1 | 1): Promise<void> {
    const at = DAY_NOTES.indexOf(this.current()!);
    return this.go(DAY_NOTES[(at + dir + DAY_NOTES.length) % DAY_NOTES.length]);
  }

  private nearest(): DayNote {
    const t = Date.parse(dayOf(this.data.frames()[this.state.frameIndex()]?.date ?? '2025-12-05'));
    const gap = (n: DayNote) => Math.abs(Date.parse(n.dates[0]) - t);
    return DAY_NOTES.reduce((best, n) => (gap(n) < gap(best) ? n : best));
  }

  /** Open the note's day in its dataset and turn to the place. */
  private async go(note: DayNote): Promise<void> {
    this.closed.set(null);
    this.state.playing.set(false);
    if (this.state.view() === 'heights') this.state.view.set('globe');
    this.state.displayMode.set('day');
    this.state.species.set('h2o');
    await this.state.chooseDataset(note.datasets[0]);
    const at = this.data.frames().findIndex(f => dayOf(f.date) === note.dates[0]);
    if (at < 0) return;
    this.state.setFrame(at);
    // The days passed over on the way are not news here
    this.state.gapNotice.set(null);
    if (note.shapes && !this.state.shapesOn()) {
      this.state.shapesOn.set(true);
      this.shapesBorrowed = true;
    } else if (!note.shapes && this.shapesBorrowed) {
      this.state.shapesOn.set(false);
      this.shapesBorrowed = false;
    }
    // Farther on a tall screen, so that the surroundings of the place stay in view
    this.state.flyTo(note.lat, note.lon, 14 / Math.min(1, Math.max(0.4, innerWidth / innerHeight)));
  }
}
