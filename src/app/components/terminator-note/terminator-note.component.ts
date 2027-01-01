import { Component, computed, inject, input } from '@angular/core';
import { LucideAngularModule, ChevronLeft, ChevronRight, SunMoon } from 'lucide-angular';
import { I18nService } from '../../core/i18n/i18n.service';
import { TerminatorService } from '../../core/services/terminator.service';
import { MarsStateService } from '../../core/services/mars-state.service';
import { ScreenService } from '../../core/services/screen.service';
import { VmcService } from '../../core/services/vmc.service';
import { InfoTipComponent } from '../info/info-tip.component';

/**
 * Which moment the day-night boundary on screen belongs to, with a stepper where the day has several, and the
 * longer explanation behind the "i". Sits in the dock's Earth-date row, or floats with the dock's notices on narrow screens.
 */
@Component({
  selector: 'app-terminator-note',
  standalone: true,
  imports: [LucideAngularModule, InfoTipComponent],
  template: `
    @let t = i18n.t().terminator;
    @if (terminator.on()) {
      <div class="tn" [class.tn--inline]="inline()" [class.tn--aside]="!inline() && screen.short()">
        <lucide-icon [img]="icons.SunMoon" [size]="13" aria-hidden="true"></lucide-icon>
        @if (view(); as v) {
          @if (v.shot) {
            <!-- Shot by shot the dock's date row already says when: only what the line belongs to -->
            <p class="tn__text">{{ v.shot }}</p>
          } @else {
          <p class="tn__text" [attr.aria-live]="state.playing() ? 'off' : 'polite'">
            <span class="tn__title">{{ t.prefix }}</span>
            <span class="tn__when"><span class="mono">{{ v.date }}, {{ v.time }} UTC</span> · {{ v.source }}@if (v.scan) {<span class="mono tn__scan">{{ v.scan }}</span>}</span>
          </p>
          }
          @if (v.count > 1) {
            <span class="tn__step">
              <button type="button" [disabled]="v.index === 0" [attr.aria-label]="t.previous" (click)="terminator.step(-1)">
                <lucide-icon [img]="icons.ChevronLeft" [size]="14" aria-hidden="true"></lucide-icon>
              </button>
              <span class="mono">{{ t.step(v.index + 1, v.count) }}</span>
              <button type="button" [disabled]="v.index === v.count - 1" [attr.aria-label]="t.next" (click)="terminator.step(1)">
                <lucide-icon [img]="icons.ChevronRight" [size]="14" aria-hidden="true"></lucide-icon>
              </button>
            </span>
          }
          <app-info-tip [label]="t.toggle" [text]="v.about"></app-info-tip>
        } @else if (terminator.status() === 'error') {
          <p class="tn__text" role="alert">{{ t.error }}</p>
        } @else if (terminator.status() !== 'loading') {
          <p class="tn__text">{{ t.none }}</p>
        }
      </div>
    }
  `,
  styleUrl: './terminator-note.component.scss'
})
export class TerminatorNoteComponent {
  /** Set into a row of the dock instead of floating above it. */
  readonly inline = input(false);
  readonly i18n = inject(I18nService);
  readonly state = inject(MarsStateService);
  readonly terminator = inject(TerminatorService);
  readonly screen = inject(ScreenService);
  readonly icons = { ChevronLeft, ChevronRight, SunMoon };

  private readonly vmc = inject(VmcService);

  readonly view = computed(() => {
    const m = this.terminator.moment();
    if (!m) return null;
    const lang = this.i18n.t().htmlLang;
    const t = this.i18n.t().terminator;
    const date = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(m.t);
    // Whole minutes, cut like the times in the IMAGE and PROFILE windows
    const clock = (ms: number) => new Date(ms).toISOString().slice(11, 16);
    // One exposure or one profile: nothing to step through
    const single = m.source === 'vmc' || m.source === 'acs' || this.state.shots();
    const s = this.i18n.t().shots.terminator;
    const photo = this.vmc.on() && this.vmc.current();
    const shot = this.state.shots() ? `${s[this.state.shotKind()]}${photo ? ` (${s.notVmc})` : ''}` : '';
    const scan = m.scan ? `${clock(m.scan[0])}–${clock(m.scan[1])}` : '';
    return {
      shot,
      date,
      time: clock(m.t),
      source: t.sources[m.source],
      scan,
      index: single ? 0 : Math.min(this.terminator.pick(), this.terminator.dayMoments().length - 1),
      count: single ? 1 : this.terminator.dayMoments().length,
      about: m.scan ? `${t.scanAbout(clock(m.scan[0]), clock(m.scan[1]))} ${t.about}` : t.about
    };
  });
}
