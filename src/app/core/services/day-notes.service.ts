import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { ScreenService } from './screen.service';
import { ReadoutService } from './readout.service';
import { DAY_NOTES, DayNote } from '../constants/day-notes';
import { CloudsDataService } from './clouds-data.service';
import { MarsStateService } from './mars-state.service';
import { dayOf } from '../utils/shots';

/** Which day note belongs to what is on screen, and the way from one to the next. */
@Injectable({ providedIn: 'root' })
export class DayNotesService {
  private readonly data = inject(CloudsDataService);
  private readonly state = inject(MarsStateService);
  readonly screen = inject(ScreenService);
  private readonly readout = inject(ReadoutService);

  /** The note of the shown day in the shown dataset. */
  readonly current = computed<DayNote | null>(() => {
    const frame = this.data.frames()[this.state.frameIndex()];
    const id = this.data.meta()?.id;
    if (!frame || !id || id !== this.state.datasetId() || this.state.displayMode() === 'base') return null;
    return DAY_NOTES.find(n => n.datasets.includes(id) && n.dates.includes(dayOf(frame.date))) ?? null;
  });

  private readonly closed = signal<DayNote | null>(null);
  /** Where notes do not open by themselves (ScreenService.quietNotes): the one that was asked for. */
  private readonly opened = signal<DayNote | null>(null);
  readonly shown = computed(() => {
    const current = this.current();
    if (this.screen.quietNotes()) return current && current === this.opened() ? current : null;
    return current === this.closed() ? null : current;
  });
  /** A note of this day waits behind the button. */
  readonly waiting = computed(() => this.screen.quietNotes() && !!this.current() && !this.shown());
  /** Something else is open where a small screen would show the note: it steps aside until that is closed. */
  readonly covered = computed(() => this.screen.quietNotes() && (this.state.openMenu() !== null || this.readout.point() !== null || this.state.selected() !== null));
  /** The cloud shape outlines were switched on for a note, so leaving it switches them off. */
  private shapesBorrowed = false;

  constructor() {
    // Leaving the day forgets that its note was asked for: coming back does not open it again
    effect(() => {
      const current = this.current();
      untracked(() => {
        if (this.opened() && this.opened() !== current) this.opened.set(null);
      });
    });
  }

  close(): void {
    this.closed.set(this.current());
    this.opened.set(null);
  }

  /**
   * The button beside the date: bring back a closed note, else go on to the next one. On small screens it opens and
   * closes the day's note; `hidden`: something was over it, so it only has to come back.
   */
  async look(hidden = false): Promise<void> {
    const current = this.current();
    if (!current) return this.go(this.nearest());
    if (this.screen.quietNotes()) {
      this.closed.set(null);
      if (hidden) {
        this.readout.close();
        this.state.selected.set(null);
        this.opened.set(current);
      } else if (this.shown()) this.close();
      else this.opened.set(current);
    } else if (this.closed() === current) this.closed.set(null);
    else await this.step(1);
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
    this.opened.set(note);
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
