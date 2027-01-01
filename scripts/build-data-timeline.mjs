#!/usr/bin/env node
/**
 * The days each dataset has data, for the timeline of the introduction
 * (src/app/components/data-timeline) -> src/app/core/constants/data-timeline.ts.
 *
 * The introduction must not download the datasets' meta.json files, so the days are condensed here, at build time, into
 * runs of consecutive days. Reads shipped files in src/assets/data. Rerun after any of them changes.
 *
 * The cloud shape statistics ship no dates, so their days are the names of the MARCI files build-shapes.mjs read
 * (scripts/.cache/marci/). Without that cache, the days already in the output file are kept.
 *
 * Usage: node scripts/build-data-timeline.mjs           writes the file
 *        node scripts/build-data-timeline.mjs --check   fails (exit 1) when the file is out of date
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'src/assets/data');
const OUT = path.join(ROOT, 'src/app/core/constants/data-timeline.ts');
const MARCI_CACHE = path.join(ROOT, 'scripts/.cache/marci');

const read = file => JSON.parse(fs.readFileSync(path.join(DATA, file), 'utf8'));
const dayNumber = iso => Date.parse(iso) / 864e5;

// ---------------------------------------------------------------- what the public archives hold
// Checked by hand, not read from the shipped files: first and last month of the PRODUCT the app uses. The notes are
// copied above each line of the written file. `open`: the archive is still being extended.
const CHECKED = '2027-01-01';
const ARCHIVE = {
  'tes-my25': { from: '1999-02', to: '2004-08', notes: [
    'start and stop time of the IR aerosol optical depth collection label, 1999-02-28 to 2004-08-31',
    'https://atmos.nmsu.edu/PDS/data/PDS4/mgs_tes_atmos_dust-ice/data_IR_Aerosol_Optical_Depth/collection_mgs_tes_atmos_dust-ice_data_derived_ir-aerosol-optical-depth.xml'] },
  'moc-my25': { from: '1999-06', to: '2006-10', notes: [
    'daily maps m02 to s23; months worked out from the Ls of the first day of m02 (150.2, 1999) and the last of s23 (121.5, 2006)',
    'https://lweb.cfa.harvard.edu/atmosphere/MARS/moc/ (same set as https://doi.org/10.7910/DVN/WWRT1V)'] },
  'marci-my36': { from: '2006-11', to: '2022-12', notes: [
    'first file of MY28 (2006, day 314) and last of MY36 (2022, day 360); no index for MY27 or MY37',
    'https://asimov.msss.com/mro_marci_iceclouds/docs/cld_daily/my28/clouds_index_my28.html and .../my36/clouds_index_my36.html'] },
  'exi-2025': { from: '2021-02', to: '2026-01', open: true, notes: [
    'first release covers 9 Feb to 22 May 2021 (press coverage); end: 17 January 2026, from a logged-in listing of the',
    'EMM SDC, checked December 2026',
    'https://sdc.emiratesmarsmission.ae/'] },
  'mcs-2025': { from: '2006-09', to: '2026-07', open: true, notes: [
    'DDR volumes: MROM_2001 begins with 2006/200609, MROM_2239 holds 202607, no later volume has data',
    'https://atmos.nmsu.edu/PDS/data/MROM_2001/DATA/2006/ and https://atmos.nmsu.edu/PDS/data/MROM_2239/DATA/2026/'] },
  'iuvs-2025': { from: '2014-10', to: '2025-12', notes: [
    'L1B apoapse mid-UV files: first 2014-10-18, last 2025-12-05 (contact lost 6 Dec 2025)',
    'https://atmos.nmsu.edu/PDS/data/PDS4/MAVEN/iuvs_calibrated_bundle/l1b/disk/'] },
  'vmc-2025': { from: '2007-01', to: '2025-12', open: true, notes: [
    'ESA PSA table psa.epn_core, VMC with target Mars: first 2007-01-29, last 2025-12-17',
    'https://archives.esac.esa.int/psa/epn-tap/tap/sync and https://pds-geosciences.wustl.edu/missions/mars_express/vmc.htm'] },
  'acs-2025': { from: '2018-04', to: '2026-04', notes: [
    'first and last observation of ACS-MIR_coord_profiles_2026-08-10.csv, 2018-04-22 and 2026-04-17',
    'https://doi.org/10.5281/zenodo.24943834'] }
};
ARCHIVE['iuvs-color-2025'] = { ...ARCHIVE['iuvs-2025'], notes: ['made from the same files as iuvs-2025'] };

/** A day of a combined map exists where either part has data (build-datasets.mjs), so its span is the parts' together. */
function together(a, b) {
  const [x, y] = [ARCHIVE[a], ARCHIVE[b]];
  return { from: x.from < y.from ? x.from : y.from, to: x.to > y.to ? x.to : y.to, open: x.open || y.open, notes: [`made here: at least one of ${a} and ${b}`] };
}
ARCHIVE['mix-uv-2025'] = together('exi-2025', 'iuvs-2025');
ARCHIVE['mix-2025'] = together('exi-2025', 'mcs-2025');
// Lists made by KMD Labs: the span of the data they could be made from, labelled as such on the chart
ARCHIVE['twilight'] = { ...ARCHIVE['iuvs-2025'], source: 'MAVEN IUVS', notes: ['source data of the list: as iuvs-2025'] };
ARCHIVE['shapes'] = { ...ARCHIVE['marci-my36'], source: 'MRO MARCI', notes: ['source maps of the statistics: as marci-my36'] };

/** [{ date }] -> [[first day, number of consecutive days]] */
function runs(entries) {
  const out = [];
  for (const day of [...new Set(entries.map(e => e.date.slice(0, 10)))].sort()) {
    const last = out[out.length - 1];
    if (last && dayNumber(day) === dayNumber(last[0]) + last[1]) last[1]++;
    else out.push([day, 1]);
  }
  return out;
}

const sets = {};
for (const d of read('datasets/index.json').datasets) sets[d.id] = { runs: runs(read(`datasets/${d.id}/meta.json`).frames) };
for (const d of read('imagery/index.json').datasets) sets[d.id] = { runs: runs(read(`imagery/${d.dir}/index.json`).frames) };
for (const d of read('profiles/index.json').datasets) {
  const { profiles } = read(`profiles/${d.dir}/profiles.json`);
  sets[d.id] = { runs: runs(profiles.map(p => ({ date: p.utc }))), profiles: profiles.length };
}
sets['twilight'] = { runs: runs(read('twilight/index.json').dates) };

/** Days of the cloud shape statistics: one MARCI file each, named cld_<year>_<day of year>_... */
function shapeRuns() {
  const { occurrence } = read('shapes/index.json');
  const days = Math.max(...occurrence.files.map(f => f.days));
  let out;
  if (fs.existsSync(MARCI_CACHE)) {
    out = runs(fs.readdirSync(MARCI_CACHE).flatMap(name => {
      const m = /^cld_(\d{4})_(\d{3})_.*\.fits\.gz$/.exec(name);
      return m ? [{ date: new Date(Date.UTC(+m[1], 0, +m[2])).toISOString() }] : [];
    }));
  } else {
    const line = fs.existsSync(OUT) && /'shapes': \{runs: (\[.*\])\}/.exec(fs.readFileSync(OUT, 'utf8'));
    if (!line) throw new Error('No MARCI cache and no earlier days of the shape statistics: run node scripts/fetch-marci-clouds.mjs');
    out = JSON.parse(line[1].replace(/'/g, '"'));
  }
  const found = out.reduce((sum, [, n]) => sum + n, 0);
  if (found !== days) throw new Error(`Shape statistics: ${found} days found, shapes/index.json says ${days}`);
  return out;
}
sets['shapes'] = { runs: shapeRuns() };

// The order of the keys does not depend on the order of the index files
const sorted = Object.keys(sets).sort();

for (const id of sorted) {
  const a = ARCHIVE[id];
  if (!a) throw new Error(`${id}: no archive period in ARCHIVE`);
  const [from, n] = sets[id].runs.at(-1);
  const last = new Date((dayNumber(from) + n - 1) * 864e5).toISOString().slice(0, 7);
  if (sets[id].runs[0][0].slice(0, 7) < a.from || last > a.to) throw new Error(`${id}: days shown outside the archive period ${a.from} to ${a.to}`);
}

// One axis, in whole years, around everything drawn
const year = iso => +iso.slice(0, 4);
const firstYear = Math.min(...sorted.map(id => year(ARCHIVE[id].from)));
const lastYear = Math.max(...sorted.map(id => year(ARCHIVE[id].to)));
const years = { from: firstYear, to: lastYear + 1 };

const archive = sorted.map(id => {
  const { from, to, open, source, notes } = ARCHIVE[id];
  return `${notes.map(n => `  // ${n}\n`).join('')}  '${id}': {from: '${from}', to: '${to}'${open ? ', open: true' : ''}${source ? `, source: '${source}'` : ''}}`;
});

const q = v => JSON.stringify(v).replace(/"([a-zA-Z]+)":/g, '$1: ').replace(/"/g, "'").replace(/,/g, ', ');
const text = `// Written by scripts/build-data-timeline.mjs from src/assets/data: do not edit. The days each dataset has data.

/** Runs of consecutive days with data: [first day, number of days]. */
export interface TimelineSet {
  runs: [string, number][];
  /** Datasets of single profiles: how many. */
  profiles?: number;
}

/** What the public archive holds: first and last month. */
export interface ArchivePeriod {
  from: string;
  to: string;
  /** Still being extended. */
  open?: boolean;
  /** The lists of KMD Labs have no archive of their own: the data they could be made from. */
  source?: string;
}

// Checked ${CHECKED} against the archives and their documentation.
export const TIMELINE_ARCHIVE: Record<string, ArchivePeriod> = {
${archive.join(',\n')}
};

/** The axis: from 1 January of \`from\` to 1 January of \`to\`. */
export const TIMELINE_YEARS: { from: number; to: number } = ${q(years)};

export const TIMELINE_SETS: Record<string, TimelineSet> = {
${sorted.map(id => `  '${id}': ${q(sets[id])}`).join(',\n')}
};
`;

if (process.argv.includes('--check')) {
  const now = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') : '';
  if (now !== text) {
    console.error(`${path.relative(ROOT, OUT)} is out of date: run node scripts/build-data-timeline.mjs`);
    process.exit(1);
  }
  console.log('data timeline up to date');
} else {
  fs.writeFileSync(OUT, text);
  console.log(`${path.relative(ROOT, OUT)}: ${sorted.length} sets, ${years.from} to ${years.to}`);
}
