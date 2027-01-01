import { Injectable, computed, inject, signal } from '@angular/core';
import { BreakpointService } from '@kmd/design-system';

/** Window height (CSS px) up to which the dock is compact: a phone on its side, a small laptop. */
export const SHORT_HEIGHT = 720;

/**
 * What the screen has room for, beyond the width breakpoints (BreakpointService). The app's height conditions are
 * here only: stylesheets follow the classes set from these signals.
 */
@Injectable({ providedIn: 'root' })
export class ScreenService {
  private readonly bp = inject(BreakpointService);
  private readonly low = media(`(max-height: ${SHORT_HEIGHT}px)`);
  private readonly portrait = media('(orientation: portrait)');

  /** Short and wider than a phone: the dock is compact and its legend folded. */
  readonly short = computed(() => this.low() && !this.bp.mobile());
  /** The windows beside the globe are small strips: phones, and tablets held upright (they would cover the planet). */
  readonly compactWindows = computed(() => this.bp.mobile() || this.bp.mobileLandscape() || (this.bp.tablet() && this.portrait()));
  /** No room for a day note that nobody asked for. */
  readonly quietNotes = computed(() => this.bp.mobile() || this.short());
}

function media(query: string) {
  const state = signal(false);
  if (typeof matchMedia !== 'function') return state.asReadonly();
  const list = matchMedia(query);
  state.set(list.matches);
  list.addEventListener('change', e => state.set(e.matches));
  return state.asReadonly();
}
