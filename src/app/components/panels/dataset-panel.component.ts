import { Component, computed, inject, input, output } from '@angular/core';
import { LucideAngularModule, Database } from 'lucide-angular';
import { PopupService } from '@kmd/design-system';
import { I18nService } from '../../core/i18n/i18n.service';
import { CloudsDataService } from '../../core/services/clouds-data.service';
import { COMPARE_DATE, MarsStateService } from '../../core/services/mars-state.service';
import { SourcesBrowserComponent } from '../sources-browser/sources-browser.component';

let nextId = 0;

/** "Dataset": which observations are on the map, what they are compared with, and where they come from. */
@Component({
  selector: 'app-dataset-panel',
  standalone: true,
  imports: [LucideAngularModule],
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

  /** Recent multi-source sets and the MARCI archive, each with its period. */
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
            return { id: d.id, name: t.datasetShort[d.id] ?? d.title, description: t.datasetDesc[d.id], period: from === to ? from : `${from} – ${to}` };
          })
      }))
      .filter(g => g.items.length);
  });

  /** Split-screen comparison: off, another date of this dataset, or another dataset. */
  readonly compareOptions = computed<{ value: string; label: string }[]>(() => {
    const t = this.i18n.t();
    const current = this.state.datasetId();
    // The UV-colour pictures have no numeric values to compare, in either direction
    const imagery = this.state.isImagery();
    return [
      { value: '', label: t.compareNone },
      ...(imagery ? [] : [{ value: COMPARE_DATE, label: t.compareDate }]),
      ...(this.data.index()?.datasets ?? [])
        .filter(d => d.id !== current && d.kind !== 'imagery' && !imagery)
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
