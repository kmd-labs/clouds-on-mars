import { Injectable, effect, inject, signal } from '@angular/core';
import { SplashService } from '@kmd/design-system';

/** As app-splash: the finished logo is held this long, and a new round starts after this fade. */
const HOLD_MS = 550;
const LOGO_FADE_MS = 360;
/** As SplashService.finish(). */
const LEAVE_MS = 620;

/**
 * The first picture (#boot in index.html, scripts/build-boot.mjs) is the loading screen of the first load: it was
 * on screen before any code, so it stays as it is, follows SplashService and fades where app-splash would have.
 * app-splash is created once it is gone, for the later loading screens.
 */
@Injectable({ providedIn: 'root' })
export class BootService {
  private readonly splash = inject(SplashService);
  private readonly el = document.getElementById('boot');
  readonly gone = signal(!this.el);
  private leaving = false;

  constructor() {
    const el = this.el;
    if (!el) return;
    effect(() => {
      const progress = this.splash.progress();
      const status = this.splash.status();
      if (this.splash.fading() || !this.splash.visible()) this.leave(el);
      else if (progress) {
        el.querySelectorAll<HTMLElement>('.splash__fill').forEach(f => (f.style.width = `${progress}%`));
        el.querySelectorAll('.splash__status').forEach(s => (s.textContent = status));
      }
    });
  }

  /** Call `done` once the logo has been written and held, then keep the logo going while the loading lasts. */
  whenRevealed(done: () => void): void {
    const reveal = () => {
      this.splash.markRevealed();
      done();
    };
    // The sign on show: in the picture's place on the introduction, centred for a shared link
    const sign = this.el && Array.from(this.el.querySelectorAll<HTMLElement>('.splash')).find(s => s.getClientRects().length);
    const dot = sign?.querySelector('.splash__dot')?.getAnimations?.()[0];
    if (!sign || !dot || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      queueMicrotask(reveal);
      return;
    }
    const end = Number(dot.effect?.getComputedTiming().endTime ?? 0);
    setTimeout(() => {
      reveal();
      this.replay(sign, end);
    }, Math.max(0, end + HOLD_MS - Number(dot.currentTime ?? 0)));
  }

  private replay(sign: HTMLElement, duration: number): void {
    const logo = sign.querySelector<SVGElement>('.splash__logo');
    if (!logo || this.leaving) return;
    logo.classList.add('splash__logo--fading');
    setTimeout(() => {
      if (this.leaving) return;
      const next = logo.cloneNode(true) as SVGElement;
      next.classList.remove('splash__logo--fading');
      logo.replaceWith(next);
      setTimeout(() => this.replay(sign, duration), duration + HOLD_MS);
    }, LOGO_FADE_MS);
  }

  private leave(el: HTMLElement): void {
    if (this.leaving) return;
    this.leaving = true;
    el.classList.add('boot--leaving');
    setTimeout(() => {
      el.remove();
      this.gone.set(true);
    }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : LEAVE_MS);
  }
}
