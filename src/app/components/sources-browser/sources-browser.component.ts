import { Component, computed, input } from '@angular/core';
import { DataSource, SOURCES, SourceStatus } from '../../core/constants/sources';
import { DatasetSummary } from '../../core/models/clouds.model';
import { citeToken } from '../../core/utils/cite';
import { CitedComponent } from '../cited/cited.component';

export interface SourcesBrowserLabels {
  intro: string;
  status: Record<SourceStatus, string>;
  coverage: string;
  latency: string;
  method: string;
  access: string;
  show: string;
  showing: string;
  website: string;
  refs: string;
  datasetNames: Partial<Record<string, string>>;
  notInApp: string;
}

/**
 * The "Data sources" browser shown in a popup: every known Mars cloud/dust/ice source with its status,
 * coverage and method, and buttons to switch the globe to a dataset built from it.
 */
@Component({
  selector: 'app-sources-browser',
  standalone: true,
  imports: [CitedComponent],
  templateUrl: './sources-browser.component.html',
  styleUrl: './sources-browser.component.scss'
})
export class SourcesBrowserComponent {
  readonly lang = input<'en' | 'pl'>('en');
  readonly labels = input.required<SourcesBrowserLabels>();
  readonly datasets = input<DatasetSummary[]>([]);
  readonly activeDataset = input<string | null>(null);
  readonly onSelect = input<(id: string) => void>(() => undefined);

  readonly sources = SOURCES;
  readonly token = citeToken;

  readonly datasetTitle = computed(() => {
    const m = new Map(this.datasets().map(d => [d.id, d] as const));
    return (id: string) => m.get(id);
  });

  text(s: DataSource, key: 'band' | 'coverage' | 'latency' | 'method' | 'access'): string {
    return s[key][this.lang()];
  }
}
