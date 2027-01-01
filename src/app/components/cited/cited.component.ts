import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { Reference, reference } from '../../core/constants/references';

interface Cite {
  ref: Reference;
  no: number;
  label: string;
}
type Part = { text: string } | { cites: Cite[] };

/** The citation last followed to the reference list, so the list can offer the way back. */
export const followedCite = signal<{ id: string; from: HTMLElement } | null>(null);

/**
 * Text with citation tokens (`[@wolff2019]`, `[@a,@b]`). `num` (landing page) renders superscript numbers that
 * jump to the entry `#ref-<id>` in the reference list; `author` (map UI, no list on screen) renders author-year
 * links to the publication itself.
 */
@Component({
  selector: 'app-cited',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@for (p of parts(); track $index) {@if ('text' in p) {{{ p.text }}} @else if (mode() === 'num') {<sup class="cite">@for (c of p.cites; track c.ref.id) {<a [href]="c.ref.url" [title]="c.label" [attr.aria-label]="c.label" (click)="jump($event, c.ref.id)">{{ c.no }}</a>@if (!$last) {<span>,</span>}}</sup>} @else {<span class="cite-ay"> (@for (c of p.cites; track c.ref.id) {<a [href]="c.ref.url" [title]="c.label" target="_blank" rel="noopener">{{ c.ref.short }}@if (c.ref.year) { {{ c.ref.year }}}</a>@if (!$last) {<span>; </span>}})</span>}}`,
  styles: `
    :host { display: inline; }
    .cite { font-size: max(0.72em, 10px); line-height: 0; margin-left: 0.1em; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .cite a { padding: 0.5em 0.12em; }
    a { color: var(--color-info, #56b4e9); text-decoration: none; }
    a:hover, a:focus-visible { text-decoration: underline; }
  `
})
export class CitedComponent {
  readonly text = input.required<string>();
  readonly mode = input<'num' | 'author'>('num');

  readonly parts = computed<Part[]>(() =>
    this.text()
      .split(/\s*(\[@[^\]]+\])/)
      .filter(s => s !== '')
      .map(s => {
        if (!s.startsWith('[@')) return { text: s };
        const cites = s
          .slice(1, -1)
          .split(',')
          .map(t => reference(t.trim().replace(/^@/, '')))
          .filter(r => r !== undefined)
          .map(r => ({ ...r, label: `${r.ref.authors}${r.ref.year ? ` (${r.ref.year})` : ''}. ${r.ref.title}. ${r.ref.source}.` }))
          .sort((a, b) => a.no - b.no);
        return { cites };
      })
  );

  jump(e: MouseEvent, id: string): void {
    const el = document.getElementById(`ref-${id}`);
    // Modified clicks keep the browser's behaviour (open the paper in a new tab)
    if (!el || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    followedCite.set({ id, from: e.currentTarget as HTMLElement });
    // At once: a smooth scroll over a whole article is slow and disorienting
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    el.focus({ preventScroll: true });
  }
}
