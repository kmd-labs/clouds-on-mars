import { Component, inject, signal } from '@angular/core';
import { LucideAngularModule, Share2 } from 'lucide-angular';
import { BreakpointService, ButtonComponent, TooltipDirective } from '@kmd/design-system';
import { I18nService } from '../../core/i18n/i18n.service';
import { UrlStateService } from '../../core/services/url-state.service';
import { CameraLinkService, formatCamera } from '../../core/services/camera-link.service';

/** Copies (on phones: hands to the system's share sheet) the link to what is on screen, camera included. */
@Component({
  selector: 'app-share-button',
  standalone: true,
  imports: [LucideAngularModule, ButtonComponent, TooltipDirective],
  template: `
    @let t = i18n.t().share;
    <app-button variant="ghost" [size]="bp.mobileLandscape() ? 'sm' : 'md'" [iconOnly]="true" [ariaLabel]="t.label" [appTooltip]="t.label" (btnClick)="share()">
      <lucide-icon [img]="icon" [size]="16" aria-hidden="true"></lucide-icon>
    </app-button>
    <span class="note" role="status">
      @if (note(); as n) {
        <span class="note__text">{{ n }}</span>
      }
    </span>
  `,
  styles: `
    :host {
      position: relative;
      display: inline-flex;
    }

    .note__text {
      position: absolute;
      top: calc(100% + 14px);
      left: 50%;
      transform: translateX(-50%);
      padding: 5px 10px;
      border: 1px solid var(--color-line-strong);
      border-radius: var(--hud-radius);
      background: var(--hud-solid);
      font-size: 12px;
      white-space: nowrap;
      color: var(--color-text-main);
    }
  `
})
export class ShareButtonComponent {
  readonly i18n = inject(I18nService);
  readonly bp = inject(BreakpointService);
  private readonly url = inject(UrlStateService);
  private readonly camera = inject(CameraLinkService);
  readonly icon = Share2;
  readonly note = signal('');
  private timer = 0;

  async share(): Promise<void> {
    const cam = this.camera.read();
    const link = `${location.origin}${location.pathname}${this.url.hash}${cam ? `&cam=${formatCamera(cam)}` : ''}`;
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try {
        await navigator.share({ title: this.i18n.t().docTitle, url: link });
        return;
      } catch (e) {
        // The sheet was closed by the visitor; any other failure falls back to copying
        if (e instanceof DOMException && e.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(link);
      this.say(this.i18n.t().share.copied);
    } catch (e) {
      console.warn('Could not copy the link', e);
      this.say(this.i18n.t().share.failed);
    }
  }

  private say(text: string): void {
    this.note.set(text);
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.note.set(''), 2500);
  }
}
