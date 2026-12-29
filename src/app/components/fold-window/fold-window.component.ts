import { ChangeDetectorRef, Component, ElementRef, OnInit, inject, input, signal, viewChild } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';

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
  host: { '[class.at-end]': "align() === 'end'" }
})
export class FoldWindowComponent implements OnInit {
  readonly i18n = inject(I18nService);
  private readonly cdr = inject(ChangeDetectorRef);

  /** The window's name, as on the folded label. */
  readonly name = input.required<string>();
  readonly storageKey = input.required<string>();
  /** The side of the screen the folded label keeps to. */
  readonly align = input<'start' | 'end'>('start');

  readonly folded = signal(false);
  readonly bodyId = `fold-${nextId++}`;

  private readonly showButton = viewChild.required<ElementRef<HTMLButtonElement>>('show');
  private readonly hideButton = viewChild.required<ElementRef<HTMLButtonElement>>('hide');

  ngOnInit(): void {
    try {
      this.folded.set(localStorage.getItem(this.storageKey()) === 'hidden');
    } catch {
      // localStorage unavailable: open
    }
  }

  set(folded: boolean): void {
    this.folded.set(folded);
    try {
      localStorage.setItem(this.storageKey(), folded ? 'hidden' : 'open');
    } catch {
      // localStorage unavailable: for this visit only
    }
    // The other button takes the focus, once it can
    this.cdr.detectChanges();
    (folded ? this.showButton() : this.hideButton()).nativeElement.focus({ preventScroll: true });
  }
}
