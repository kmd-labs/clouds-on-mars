import { Component, inject, input, output } from '@angular/core';
import { LucideAngularModule, ChevronLeft, ChevronRight, Eye, X } from 'lucide-angular';
import { I18nService } from '../../core/i18n/i18n.service';
import { DayNotesService } from '../../core/services/day-notes.service';
import { MarsStateService } from '../../core/services/mars-state.service';
import { DAY_NOTES } from '../../core/constants/day-notes';
import { CitedComponent } from '../cited/cited.component';

/** The note of the shown day, floating with the dock's notices: it never changes the dock's height. */
@Component({
  selector: 'app-day-note',
  standalone: true,
  imports: [LucideAngularModule, CitedComponent],
  template: `
    @let t = i18n.t().notes;
    @if (!(sheet() && notes.screen.quietNotes()) && !notes.covered() && notes.shown(); as note) {
      <aside class="dn" [attr.aria-label]="t.title" [attr.aria-live]="state.playing() ? 'off' : 'polite'">
        <p class="dn__text"><app-cited [text]="t.items[note.id]" mode="author" /></p>
        <div class="dn__nav">
          <button type="button" [attr.aria-label]="t.previous" (click)="notes.step(-1)"><lucide-icon [img]="icons.ChevronLeft" [size]="14" aria-hidden="true"></lucide-icon></button>
          <span class="dn__count">{{ all.indexOf(note) + 1 }} / {{ all.length }}</span>
          <button type="button" [attr.aria-label]="t.next" (click)="notes.step(1)"><lucide-icon [img]="icons.ChevronRight" [size]="14" aria-hidden="true"></lucide-icon></button>
          <button type="button" class="dn__close" [attr.aria-label]="t.close" (click)="notes.close()"><lucide-icon [img]="icons.X" [size]="13" aria-hidden="true"></lucide-icon></button>
        </div>
      </aside>
    }
  `,
  styleUrl: './day-note.component.scss'
})
export class DayNoteComponent {
  /** The phone's settings sheet is open. */
  readonly sheet = input(false);
  readonly i18n = inject(I18nService);
  readonly notes = inject(DayNotesService);
  readonly state = inject(MarsStateService);
  readonly all = DAY_NOTES;
  readonly icons = { ChevronLeft, ChevronRight, Eye, X };
}

/** "What to see", in the dock's date row. */
@Component({
  selector: 'app-day-note-button',
  standalone: true,
  imports: [LucideAngularModule],
  template: `
    @let t = i18n.t().notes;
    <button type="button" class="dn-btn" [class.dn-btn--waiting]="notes.waiting()" [attr.aria-label]="notes.waiting() ? t.title + ': ' + t.available : t.title" [title]="t.title" (click)="look()">
      <lucide-icon [img]="icon" [size]="13" aria-hidden="true"></lucide-icon><span class="dn-btn__text">{{ t.title }}</span>
    </button>
  `,
  styleUrl: './day-note.component.scss'
})
export class DayNoteButtonComponent {
  readonly i18n = inject(I18nService);
  readonly notes = inject(DayNotesService);
  readonly icon = Eye;
  /** The phone's settings sheet is open; `uncover` closes it. */
  readonly sheet = input(false);
  readonly uncover = output<void>();

  look(): void {
    const hidden = this.notes.covered() || (this.sheet() && this.notes.screen.quietNotes());
    if (hidden) this.uncover.emit();
    void this.notes.look(hidden);
  }
}
