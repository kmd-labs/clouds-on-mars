import { NgTemplateOutlet } from '@angular/common';
import { Component, ElementRef, HostListener, Injector, OnDestroy, TemplateRef, afterNextRender, computed, contentChild, effect, inject, input, viewChild } from '@angular/core';
import { LucideAngularModule, LucideIconData, ChevronDown } from 'lucide-angular';
import { ButtonComponent, ButtonSize } from '@kmd/design-system';
import { HeaderMenu, MarsStateService } from '../../core/services/mars-state.service';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * A header pill (caption over the current value) that opens a glass popover with its panel. Only one is open at a
 * time (`state.openMenu`). Keyboard: Esc closes and returns focus to the pill, Tab stays inside the popover, a
 * click outside closes it.
 */
@Component({
  selector: 'app-header-menu',
  standalone: true,
  imports: [NgTemplateOutlet, LucideAngularModule, ButtonComponent],
  templateUrl: './header-menu.component.html',
  styleUrl: './header-menu.component.scss'
})
export class HeaderMenuComponent implements OnDestroy {
  private readonly state = inject(MarsStateService);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly injector = inject(Injector);

  readonly menu = input.required<HeaderMenu>();
  readonly caption = input.required<string>();
  readonly value = input.required<string>();
  /** Longer wording for the pill's tooltip. */
  readonly detail = input<string | null>(null);
  readonly icon = input.required<LucideIconData>();
  readonly size = input<ButtonSize>('md');
  readonly panel = contentChild.required(TemplateRef);

  readonly chevron = ChevronDown;
  readonly open = computed(() => this.state.openMenu() === this.menu());

  private readonly trigger = viewChild('trigger', { read: ElementRef });
  private readonly pop = viewChild<ElementRef<HTMLElement>>('pop');

  constructor() {
    // The design-system button has no aria-expanded input: mirror the state onto its native <button>
    effect(() => {
      const btn = this.triggerButton();
      if (!btn) return;
      btn.setAttribute('aria-haspopup', 'dialog');
      btn.setAttribute('aria-expanded', String(this.open()));
    });
  }

  ngOnDestroy(): void {
    if (this.open()) this.state.openMenu.set(null);
  }

  private triggerButton(): HTMLButtonElement | null {
    return (this.trigger()?.nativeElement as HTMLElement | undefined)?.querySelector('button') ?? null;
  }

  toggle(): void {
    if (this.open()) this.close(true);
    else this.show();
  }

  private show(): void {
    this.state.openMenu.set(this.menu());
    afterNextRender(
      () => {
        const el = this.pop()?.nativeElement;
        if (!el) return;
        this.keepOnScreen(el);
        // Focus the selected choice of the first group once the popover is drawn
        const first = el.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]:not([disabled])') ?? el.querySelector<HTMLElement>(FOCUSABLE);
        (first ?? el).focus({ preventScroll: true });
      },
      { injector: this.injector }
    );
  }

  /** The popover hangs from its pill's right edge; on narrow screens shift it so it does not leave the screen. */
  private keepOnScreen(el: HTMLElement): void {
    el.style.right = '';
    const left = el.getBoundingClientRect().left;
    if (left < 8) el.style.right = `${left - 12}px`;
  }

  close(returnFocus: boolean): void {
    if (!this.open()) return;
    this.state.openMenu.set(null);
    if (returnFocus) this.triggerButton()?.focus();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.close(true);
  }

  @HostListener('document:pointerdown', ['$event'])
  onPointerDown(e: PointerEvent): void {
    if (this.open() && !(this.host.nativeElement as HTMLElement).contains(e.target as Node)) this.close(false);
  }

  /** Focus trap: Tab and Shift+Tab cycle through the popover's controls. */
  onPopKeydown(e: KeyboardEvent): void {
    if (e.key !== 'Tab') return;
    const el = this.pop()?.nativeElement;
    if (!el) return;
    const items = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(n => n.offsetParent !== null);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === el)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  }
}
