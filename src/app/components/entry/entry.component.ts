import { Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { LucideAngularModule, ArrowRight, ChevronDown, ChevronUp, Palette, X } from 'lucide-angular';
import { ThemeService } from '@kmd/design-system';
import { I18nService } from '../../core/i18n/i18n.service';
import { Lang } from '../../core/i18n/i18n.types';
import { DEFAULT_START, MarsStateService } from '../../core/services/mars-state.service';
import { CloudsDataService } from '../../core/services/clouds-data.service';
import { STORY, StoryScene } from '../../core/constants/story';

export type Look = 'light' | 'dark';
export const THEME_KEY = 'mars-clouds.theme';

/** The entry fades onto the map (ms; the SCSS uses the same). */
const FADE_MS = 280;
/** After the divider sweeps aside, the story fades in (ms; as in the SCSS). */
const SWEEP_MS = 600;
/** Width of the story panel on wide screens (px, including its margin). */
const STORY_W = 476;

/**
 * The entry screen, as in kmd-labs/sea-meadows: first a choice of look (light or dark, each half of the screen
 * a button over the planet), then a scrolling story beside the live globe. As each part of the story crosses the
 * screen, the globe shows its scene. "Open the map" (or skip) leaves the visitor on the default start view.
 */
@Component({
  selector: 'app-entry',
  standalone: true,
  imports: [LucideAngularModule],
  templateUrl: './entry.component.html',
  styleUrl: './entry.component.scss'
})
export class EntryComponent {
  readonly i18n = inject(I18nService);
  readonly state = inject(MarsStateService);
  private readonly data = inject(CloudsDataService);
  private readonly theme = inject(ThemeService);
  readonly icons = { ArrowRight, ChevronDown, ChevronUp, Palette, X };

  private readonly dialog = viewChild<ElementRef<HTMLElement>>('dialog');
  private readonly story = viewChild<ElementRef<HTMLElement>>('story');

  readonly parts = STORY;
  readonly looks: Look[] = ['light', 'dark'];
  readonly step = computed(() => this.state.entry());
  readonly lang = computed(() => (this.i18n.lang() === 'pl' ? 'pl' : 'en'));
  readonly current = computed<Look>(() => (this.theme.isDark() ? 'dark' : 'light'));

  /** Hovered half: the divider leans toward it. */
  readonly lean = signal<Look | null>(null);
  readonly split = computed(() => (this.lean() === 'light' ? 58 : this.lean() === 'dark' ? 42 : 50));
  readonly leaving = signal(false);
  readonly closable = computed(() => this.step() !== 'look' || this.state.entryDone());

  /** Story part on screen, and how far the story has been read (0..1). */
  readonly index = signal(0);
  readonly progress = signal(0);

  readonly logo = computed(() =>
    this.current() === 'dark' && this.step() !== 'look' ? 'assets/design-system/logo/kmd-white-orange.svg' : 'assets/design-system/logo/kmd-black-orange.svg'
  );

  constructor() {
    // The story panel covers the left of the stage: shift the globe beside it while the story is open
    effect(() => {
      const wide = typeof innerWidth === 'number' && innerWidth > 960;
      this.state.stageInsetLeft.set(this.step() === 'intro' && wide ? STORY_W : 0);
    });
  }

  pick(look: Look): void {
    this.theme.setMode(look);
    try {
      localStorage.setItem(THEME_KEY, look);
    } catch {
      /* the look lasts for this visit */
    }
    this.lean.set(null);
    this.state.entry.set('intro');
    this.index.set(0);
    this.progress.set(0);
    void this.applyScene(this.parts[0].scene);
    setTimeout(() => {
      const el = this.story()?.nativeElement;
      if (el) el.scrollTop = 0;
      (this.dialog()?.nativeElement.querySelector('.story .part__title') as HTMLElement | null)?.focus({ preventScroll: true });
    }, SWEEP_MS);
  }

  toLooks(): void {
    this.state.entry.set('look');
  }

  setLang(l: Lang): void {
    this.i18n.setLang(l);
  }

  /** The part whose card crosses the middle of the panel sets the globe's scene. */
  onScroll(): void {
    const el = this.story()?.nativeElement;
    if (!el) return;
    const max = el.scrollHeight - el.clientHeight;
    this.progress.set(max > 0 ? Math.min(1, el.scrollTop / max) : 0);
    const mid = el.getBoundingClientRect().top + el.clientHeight * 0.45;
    const cards = Array.from(el.querySelectorAll<HTMLElement>('.part'));
    let i = 0;
    cards.forEach((c, k) => {
      if (c.getBoundingClientRect().top <= mid) i = k;
    });
    if (i !== this.index()) {
      this.index.set(i);
      void this.applyScene(this.parts[i].scene);
    }
  }

  /** To a part by its index (outline, arrows). */
  jump(i: number): void {
    const el = this.story()?.nativeElement;
    const card = el?.querySelectorAll<HTMLElement>('.part')[i];
    if (!el || !card) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ top: card.offsetTop - 12, behavior: reduce ? 'auto' : 'smooth' });
  }

  stepBy(d: number): void {
    this.jump(Math.max(0, Math.min(this.parts.length - 1, this.index() + d)));
  }

  /** Into the map: the entry fades out and the default start view begins to play. */
  enter(): void {
    if (this.leaving()) return;
    this.leaving.set(true);
    setTimeout(async () => {
      // This component (and its inset effect) is removed with the entry, so give the stage back here
      this.state.stageInsetLeft.set(0);
      this.state.entryDone.set(true);
      this.state.entry.set(null);
      this.leaving.set(false);
      await this.applyScene({ date: DEFAULT_START.date, view: 'globe', style: 'bands' });
      if (DEFAULT_START.autoplay && !this.state.playing()) this.state.togglePlay();
    }, FADE_MS);
  }

  close(): void {
    if (this.closable()) this.enter();
  }

  /** Show a story scene: the MARCI archive on that day, with that view and colour scale. */
  private async applyScene(s: StoryScene): Promise<void> {
    this.state.playing.set(false);
    this.state.selected.set(null);
    this.state.style.set(s.style);
    this.state.view.set(s.view);
    if (this.state.datasetId() !== DEFAULT_START.dataset) {
      await this.state.selectDataset(DEFAULT_START.dataset, s.date);
      return;
    }
    const meta = this.data.meta();
    if (meta) this.state.setFrame(this.data.indexForDate(meta, s.date));
  }
}
