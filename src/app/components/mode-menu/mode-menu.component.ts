import { Component, ElementRef, HostListener, afterNextRender, computed, effect, inject, input, signal, viewChild, Injector } from '@angular/core';
import { LucideAngularModule, ChevronDown, SlidersHorizontal } from 'lucide-angular';
import { ButtonComponent, ButtonSize } from '@kmd/design-system';
import { I18nService } from '../../core/i18n/i18n.service';
import { MarsStateService } from '../../core/services/mars-state.service';
import { ModePanelComponent } from './mode-panel.component';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * Header pill "Mode" (top right, next to the view and dataset pills): its label sums up the current analysis
 * and layer; it opens a glass popover with the Mode choices. Keyboard: Esc closes and returns focus to the pill,
 * Tab stays inside the popover while it is open, a click outside closes it.
 */
@Component({
  selector: 'app-mode-menu',
  standalone: true,
  imports: [LucideAngularModule, ButtonComponent, ModePanelComponent],
  templateUrl: './mode-menu.component.html',
  styleUrl: './mode-menu.component.scss'
})
export class ModeMenuComponent {
  readonly i18n = inject(I18nService);
  readonly state = inject(MarsStateService);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly injector = inject(Injector);

  readonly size = input<ButtonSize>('md');
  readonly open = signal(false);
  readonly icons = { ChevronDown, SlidersHorizontal };

  private readonly trigger = viewChild('trigger', { read: ElementRef });
  private readonly pop = viewChild<ElementRef<HTMLElement>>('pop');

  /** "Day by day · H₂O ice" (with the gap-filling letter when one is on: "Day by day · C · H₂O ice"). */
  readonly summary = computed(() => {
    const m = this.i18n.t().mode;
    if (this.state.isImagery()) return `${m.short.day} · ${m.imagery}`;
    const base = this.state.baselineOn();
    const gap = this.state.gapMode();
    const window = this.state.baselineWindow() === 10 ? m.baselineWindows.w10 : m.baselineWindows.w30;
    return [base ? `${m.short.base} (${window})` : m.short.day, ...(!base && gap !== 'raw' ? [gap] : []), m.layerShort[this.state.species()]].join(' · ');
  });

  /** Full wording for the pill's tooltip. */
  readonly detail = computed(() => {
    const t = this.i18n.t();
    const analysis = t.displayModeNames[this.state.baselineOn() ? 'base' : 'day'];
    const gaps = this.state.baselineOn() || this.state.isImagery() ? '—' : t.gapNames[this.state.gapMode()];
    const layer = this.state.isImagery() ? t.panel.imgTitle : t.speciesNames[this.state.species()];
    return `${t.mode.analysis}: ${analysis} · ${t.mode.gaps}: ${gaps} · ${t.mode.layer}: ${layer}`;
  });

  constructor() {
    // The design-system button has no aria-expanded input: mirror the state onto its native <button>
    effect(() => {
      const btn = this.triggerButton();
      if (!btn) return;
      btn.setAttribute('aria-haspopup', 'dialog');
      btn.setAttribute('aria-expanded', String(this.open()));
    });
  }

  private triggerButton(): HTMLButtonElement | null {
    return (this.trigger()?.nativeElement as HTMLElement | undefined)?.querySelector('button') ?? null;
  }

  toggle(): void {
    if (this.open()) this.close(true);
    else this.show();
  }

  private show(): void {
    this.open.set(true);
    // Focus the selected choice of the first group once the popover is drawn
    afterNextRender(
      () => {
        const el = this.pop()?.nativeElement;
        const first = el?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]:not([disabled])') ?? el?.querySelector<HTMLElement>(FOCUSABLE);
        (first ?? el)?.focus();
      },
      { injector: this.injector }
    );
  }

  close(returnFocus: boolean): void {
    if (!this.open()) return;
    this.open.set(false);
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
