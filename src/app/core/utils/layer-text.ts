import { Dict } from '../i18n/i18n.types';
import { Species } from '../models/clouds.model';

/** Instruments behind a layer: water ice comes from the dataset's own sources; dust and CO₂ always from MCS. */
export function sourceNames(t: Dict, sources: string[] | undefined, species: Species): string {
  const inst = t.panel.instruments;
  const ids = species === 'h2o' ? (sources ?? []) : ['mcs'];
  return ids.map(id => inst[id] ?? id.toUpperCase()).join(' · ');
}

/** One-line baseline description: "Seasonal baseline · Ls 150–155° · average of 9 days of MAVEN/IUVS". */
export function baselineLineText(t: Dict, b: { lsFrom: number; lsTo: number; days: number }, sources: string): string {
  const forms = t.panel.dayCount;
  const form = new Intl.PluralRules(t.htmlLang).select(b.days);
  const days = (form === 'one' ? forms.one : form === 'few' ? forms.few : forms.other).replace('{n}', String(b.days));
  return t.panel.baselineLine
    .replace('{from}', String(b.lsFrom % 360))
    .replace('{to}', String(b.lsTo))
    .replace('{days}', days)
    .replace('{source}', sources);
}
