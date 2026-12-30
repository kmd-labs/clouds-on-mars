import { ChangeDetectorRef, Component, ElementRef, OnDestroy, OnInit, computed, inject, input, signal, viewChild } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { SideWindow, SideWindowsService } from '../../core/services/side-windows.service';

let nextId = 0;

/**
 * A window beside the globe that can be put away: the title row (`[foldHead]`) and, at its right end, a quiet
 * "Hide" that shows on hover or keyboard focus. Folded, a slim "[ NAME ]" stays in its place. The choice is kept
 * in localStorage under `storageKey`.
 */
@Component({
  selector: 'app-fold-window',
  standalone: true,
  templateUrl: './fold-window.component.html',
  styleUrl: './fold-window.component.scss',
  host: { '[class.at-end]': "align() === 'end'", '[class.stacked]': '!!slot()' }
})
export class FoldWindowComponent implements OnInit, OnDestroy {
  readonly i18n = inject(I18nService);
  private readonly cdr = inject(ChangeDetectorRef);

  /** The window's name, as on the folded label. */
  readonly name = input.required<string>();
  readonly storageKey = input.required<string>();
  /** The side of the screen the folded label keeps to. */
  readonly align = input<'start' | 'end'>('start');

  /** Set for a window of the right-hand column, which has to share its height (see SideWindowsService). */
  readonly slot = input<SideWindow>();
  private readonly column = inject(SideWindowsService);

  /** Put away by the reader (stored). */
  readonly folded = signal(false);
  /** Folded on screen: put away, or making room for the other window of the column. */
  readonly shut = computed(() => this.folded() || (!!this.slot() && this.column.covered(this.slot()!)));
  readonly bodyId = `fold-${nextId++}`;

  private readonly showButton = viewChild.required<ElementRef<HTMLButtonElement>>('show');
  private readonly hideButton = viewChild.required<ElementRef<HTMLButtonElement>>('hide');

  ngOnInit(): void {
    try {
      this.folded.set(localStorage.getItem(this.storageKey()) === 'hidden');
    } catch {
      // localStorage unavailable: open
    }
    const slot = this.slot();
    if (slot) this.column.open(slot, this.folded());
  }

  ngOnDestroy(): void {
    const slot = this.slot();
    if (slot) this.column.close(slot);
  }

  set(folded: boolean): void {
    this.folded.set(folded);
    try {
      localStorage.setItem(this.storageKey(), folded ? 'hidden' : 'open');
    } catch {
      // localStorage unavailable: for this visit only
    }
    const slot = this.slot();
    if (slot) {
      this.column.setHidden(slot, folded);
      if (!folded) this.column.raise(slot);
    }
    // The other button takes the focus, once it can
    this.cdr.detectChanges();
    (folded ? this.showButton() : this.hideButton()).nativeElement.focus({ preventScroll: true });
  }
}
