import { Component, ElementRef, OnDestroy, inject, input } from '@angular/core';
import { LucideAngularModule, Info } from 'lucide-angular';
import { TooltipService } from '@kmd/design-system';

let nextId = 0;

/**
 * A small "i" that holds an explanation: shown in the tooltip on hover, keyboard focus or tap (the design-system
 * tooltip directive only does hover and long press). The text is always there for screen readers, as the button's
 * description; `textId` lets another control point at it too.
 */
@Component({
  selector: 'app-info-tip',
  standalone: true,
  imports: [LucideAngularModule],
  template: `
    <button
      type="button"
      class="info"
      [attr.aria-label]="label()"
      [attr.aria-describedby]="textId"
      (pointerenter)="$event.pointerType === 'mouse' && show()"
      (pointerleave)="$event.pointerType === 'mouse' && !pinned && hide()"
      (focus)="onFocus($event)"
      (blur)="hide()"
      (click)="onClick($event)"
      (keydown)="onKey($event)">
      <lucide-icon [img]="icon" [size]="14" aria-hidden="true"></lucide-icon>
    </button>
    <span class="sr-only" [id]="textId">{{ text() }}</span>
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
    }

    .info {
      display: inline-grid;
      place-items: center;
      width: 24px;
      height: 24px;
      padding: 0;
      border: 0;
      border-radius: var(--hud-radius-sm);
      color: var(--color-text-dim);
      background: transparent;
      cursor: help;
    }

    .info:hover,
    .info:focus-visible {
      color: var(--hud-ice);
      background: var(--color-btn-hover);
    }

    /* Finger-sized where there is no hover */
    @media (pointer: coarse) {
      .info {
        width: 40px;
        height: 40px;
      }
    }
  `
})
export class InfoTipComponent implements OnDestroy {
  private readonly tooltip = inject(TooltipService);
  private readonly host = inject(ElementRef<HTMLElement>);

  readonly text = input.required<string>();
  /** Accessible name of the button: what the explanation is about. */
  readonly label = input.required<string>();
  readonly icon = Info;
  readonly textId = `info-${nextId++}`;

  /** Opened by a tap or click: it stays until the next one, Esc or a press elsewhere. */
  pinned = false;
  private shown = false;
  private readonly onOutside = (e: PointerEvent) => {
    if (!(this.host.nativeElement as HTMLElement).contains(e.target as Node)) this.hide();
  };

  show(): void {
    const r = (this.host.nativeElement as HTMLElement).getBoundingClientRect();
    const top = r.bottom > window.innerHeight - 160;
    this.tooltip.show(this.text(), r.left + r.width / 2, top ? r.top - 8 : r.bottom + 8, top ? 'top' : 'bottom');
    this.shown = true;
    document.addEventListener('pointerdown', this.onOutside, true);
  }

  hide(): void {
    if (!this.shown) return;
    this.shown = this.pinned = false;
    this.tooltip.hide();
    document.removeEventListener('pointerdown', this.onOutside, true);
  }

  onFocus(e: FocusEvent): void {
    // A tap focuses too: the click that follows decides then
    if ((e.target as HTMLElement).matches(':focus-visible')) this.show();
  }

  onClick(e: Event): void {
    e.stopPropagation();
    if (this.pinned) this.hide();
    else {
      this.show();
      this.pinned = true;
    }
  }

  /** Esc closes the tooltip first, and only the tooltip. */
  onKey(e: KeyboardEvent): void {
    if (e.key !== 'Escape' || !this.shown) return;
    e.stopPropagation();
    this.hide();
  }

  ngOnDestroy(): void {
    this.hide();
  }
}
