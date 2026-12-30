import { Injectable, computed, inject, signal } from '@angular/core';
import { MarsStateService } from './mars-state.service';

export type SideWindow = 'image' | 'profile';

/** Height (CSS px) the column needs to hold both windows open. */
const PAIR_HEIGHT = 670;

/**
 * The column of windows right of the globe (IMAGE and PROFILE). Where both do not fit, the one opened last is open
 * and the other shows its folded label; the stored preference (hidden or not) is not touched by that.
 */
@Injectable({ providedIn: 'root' })
export class SideWindowsService {
  private readonly state = inject(MarsStateService);

  /** The windows on screen, the one opened last at the end. */
  private readonly list = signal<{ id: SideWindow; hidden: boolean }[]>([]);
  /** Phones: the one strip that is opened out. */
  readonly expanded = signal<SideWindow | null>(null);

  private readonly height = signal(window.innerHeight);
  /** Is there room for both, between the header and the dock? */
  private readonly room = computed(() => this.height() - this.state.stageInsetBottom() - 84 >= PAIR_HEIGHT);
  /** Both windows are open together. */
  readonly pair = computed(() => this.room() && this.list().filter(w => !w.hidden).length > 1);

  constructor() {
    window.addEventListener('resize', () => this.height.set(window.innerHeight));
  }

  open(id: SideWindow, hidden: boolean): void {
    this.list.update(l => [...l.filter(w => w.id !== id), { id, hidden }]);
  }

  /** Bring a window to the front (no change to whether the reader has hidden it). */
  raise(id: SideWindow): void {
    const w = this.list().find(x => x.id === id);
    if (w) this.open(id, w.hidden);
  }

  setHidden(id: SideWindow, hidden: boolean): void {
    this.list.update(l => l.map(w => (w.id === id ? { id, hidden } : w)));
  }

  close(id: SideWindow): void {
    this.list.update(l => l.filter(w => w.id !== id));
    if (this.expanded() === id) this.expanded.set(null);
  }

  /** Folded for lack of room, in favour of the window opened after it. */
  covered(id: SideWindow): boolean {
    if (this.room()) return false;
    const shown = this.list().filter(w => !w.hidden);
    return shown.length > 1 && shown.some(w => w.id === id) && shown[shown.length - 1].id !== id;
  }
}
