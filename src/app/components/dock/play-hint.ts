import { DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { SplashService } from '@kmd/design-system';
import { CloudsDataService } from '../../core/services/clouds-data.service';
import { MarsStateService } from '../../core/services/mars-state.service';

const STORAGE_KEY = 'mars-clouds.play-hint';
/** Matches the CSS animation of .dock__hint. */
const HINT_MS = 6000;

/**
 * A one-time highlight around the play button. It starts when the map is actually in view (no landing page, no
 * splash, tab visible) and, once it has played or the user has pressed play, never returns.
 */
export function playHint() {
  const state = inject(MarsStateService);
  const data = inject(CloudsDataService);
  const splash = inject(SplashService);
  const visible = signal(false);
  const tabShown = signal(document.visibilityState === 'visible');
  let done = false;
  let timer = 0;
  try {
    done = localStorage.getItem(STORAGE_KEY) !== null;
  } catch {
    // localStorage unavailable: once per visit
  }

  const end = () => {
    done = true;
    clearTimeout(timer);
    timer = 0;
    visible.set(false);
    try {
      localStorage.setItem(STORAGE_KEY, 'seen');
    } catch {
      // localStorage unavailable
    }
  };

  const onVisibility = () => tabShown.set(document.visibilityState === 'visible');
  document.addEventListener('visibilitychange', onVisibility);
  inject(DestroyRef).onDestroy(() => {
    document.removeEventListener('visibilitychange', onVisibility);
    clearTimeout(timer);
  });

  effect(() => {
    const playing = state.playing();
    const inView = state.entry() === null && data.status() === 'ready' && state.shownIndex() >= 0 && !splash.visible() && tabShown();
    untracked(() => {
      if (done) return;
      // Signals are written after the effect has run
      if (playing) queueMicrotask(end);
      else if (inView && !timer) {
        timer = window.setTimeout(end, HINT_MS);
        queueMicrotask(() => !done && visible.set(true));
      }
    });
  });

  return { visible: visible.asReadonly() };
}
