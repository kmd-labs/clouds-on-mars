import { Component, computed, inject, input, output } from '@angular/core';
import { LucideAngularModule, LucideIconData, Archive, Blend, Camera, ChartSpline, Database, Image, ScanLine, Thermometer } from 'lucide-angular';
import { InfoTipComponent } from '../info/info-tip.component';
import { PopupService } from '@kmd/design-system';
import { I18nService } from '../../core/i18n/i18n.service';
import { Dict } from '../../core/i18n/i18n.types';
import { CloudsDataService } from '../../core/services/clouds-data.service';
import { COMPARE_DATE, MarsStateService } from '../../core/services/mars-state.service';
import { SourcesBrowserComponent } from '../sources-browser/sources-browser.component';

let nextId = 0;

/** What kind of instrument each dataset comes from: the icon, and the first words of its tooltip. */
const DATASET_TYPE: Record<string, { type: keyof Dict['datasetType']; icon: LucideIconData }> = {
  'mix-2025': { type: 'merged', icon: Blend },
  'mix-uv-2025': { type: 'mixUv', icon: Blend },
  'exi-2025': { type: 'camera', icon: Camera },
  'mcs-2025': { type: 'sounder', icon: Thermometer },
  'iuvs-2025': { type: 'spectrograph', icon: ScanLine },
  'iuvs-color-2025': { type: 'imagery', icon: Image },
  'marci-my36': { type: 'archive', icon: Archive },
  'tes-my25': { type: 'irSpectrometer', icon: Thermometer },
  'moc-my25': { type: 'wideAngle', icon: Image },
  'vmc-2025': { type: 'photos', icon: Camera },
  'acs-2025': { type: 'profiles', icon: ChartSpline }
};

/** "Dataset": which observations are on the map, what they are compared with, and where they come from. */
@Component({
  selector: 'app-dataset-panel',
  standalone: true,
  imports: [LucideAngularModule, InfoTipComponent],
  templateUrl: './dataset-panel.component.html',
  styleUrl: './dataset-panel.component.scss'
})
export class DatasetPanelComponent {
  readonly i18n = inject(I18nService);
  readonly state = inject(MarsStateService);
  private readonly data = inject(CloudsDataService);
  private readonly popup = inject(PopupService);

  readonly sheet = input(false);
  /** A popup is about to open over the panel: the host closes itself. */
  readonly leave = output<void>();
  readonly icons = { Database };
  readonly uid = `dataset-${nextId++}`;

  /** Recent sets and the archive ones, each with its period. */
  readonly groups = computed(() => {
    const t = this.i18n.t();
    const fmt = new Intl.DateTimeFormat(t.htmlLang, { month: 'short', year: 'numeric', timeZone: 'UTC' });
    const all = this.data.index()?.datasets ?? [];
    return (['recent', 'archive'] as const)
      .map(key => ({
        key,
        label: t.datasetGroups[key],
        items: all
          .filter(d => (d.group === 'archive') === (key === 'archive'))
          .map(d => {
            const from = fmt.format(new Date(d.from));
            const to = fmt.format(new Date(d.to));
            const kind = DATASET_TYPE[d.id] ?? { type: 'archive' as const, icon: Database };
            const picture = t.panel.pictures[d.id];
            const about = picture ? `. ${picture.about}` : '';
            const description = `${t.datasetType[kind.type]}. ${t.datasetDesc[d.id] ?? ''}${about}`;
            return { id: d.id, name: t.datasetShort[d.id] ?? d.title, description, icon: kind.icon, period: from === to ? from : `${from} – ${to}` };
          })
      }))
      .filter(g => g.items.length);
  });

  /** Split-screen comparison: off, another date of this dataset, or another dataset. */
  readonly compareOptions = computed<{ value: string; label: string }[]>(() => {
    const t = this.i18n.t();
    const current = this.state.datasetId();
    // Another date of the same dataset is offered for numbers only
    return [
      { value: '', label: t.compareNone },
      // Two single photos side by side, pictures too
      ...(this.state.isImagery() && !this.state.shots() ? [] : [{ value: COMPARE_DATE, label: t.compareDate }]),
      ...(this.data.index()?.datasets ?? [])
        .filter(d => !!current && this.data.canCompare(current, d.id))
        .map(d => ({ value: d.id, label: t.datasetShort[d.id] ?? d.title }))
    ];
  });
  readonly compareValue = computed(() => (this.state.comparePin() !== null ? COMPARE_DATE : (this.state.compareId() ?? '')));

  setCompare(id: string): void {
    if (id === COMPARE_DATE) this.state.pinDate();
    else {
      this.state.comparePin.set(null);
      void this.state.selectCompare(id || null);
    }
  }

  openSources(): void {
    this.leave.emit();
    const t = this.i18n.t();
    this.popup.open({
      id: 'sources',
      title: computed(() => this.i18n.t().dataSources),
      component: SourcesBrowserComponent,
      componentInputs: {
        lang: this.i18n.lang(),
        labels: {
          intro: t.sourcesIntro,
          status: t.sourceStatus,
          coverage: t.sourceCoverage,
          latency: t.sourceLatency,
          method: t.sourceMethod,
          access: t.sourceAccess,
          show: t.sourceShow,
          showing: t.sourceShowing,
          website: t.sourceWebsite,
          notInApp: t.sourceNotInApp,
          refs: t.sourceRefs,
          datasetNames: t.datasetShort
        },
        datasets: this.data.index()?.datasets ?? [],
        activeDataset: this.state.datasetId(),
        onSelect: (id: string) => {
          void this.state.selectDataset(id);
          this.popup.close();
        }
      },
      size: 'lg',
      actions: [{ label: computed(() => this.i18n.t().close), variant: 'default' }]
    });
  }
}
