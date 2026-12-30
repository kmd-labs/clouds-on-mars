/**
 * "What to see": days of the shipped data with something worth a look. Every statement in the texts (i18n
 * `notes.items`) was checked against the files themselves: add a note only with such a check.
 */
export type DayNoteId = 'tes-belt' | 'moc-volcanoes' | 'marci-belt' | 'elysium' | 'acs-south' | 'twilight' | 'acs-highest';

export interface DayNote {
  id: DayNoteId;
  /** The days it is shown on; stepping to it opens the first. */
  dates: string[];
  /** Datasets in which what the text says can be seen; stepping to it opens the first. */
  datasets: string[];
  /** Where to look. */
  lat: number;
  lon: number;
  /** Needs the cloud shape outlines, which mark the listed twilight clouds. */
  shapes?: boolean;
}

/** In time order. */
export const DAY_NOTES: readonly DayNote[] = [
  { id: 'tes-belt', dates: ['2001-01-13'], datasets: ['tes-my25'], lat: 10, lon: -100 },
  { id: 'moc-volcanoes', dates: ['2001-01-13'], datasets: ['moc-my25'], lat: 20, lon: -134 },
  { id: 'marci-belt', dates: ['2021-07-05'], datasets: ['marci-my36'], lat: 10, lon: -100 },
  { id: 'elysium', dates: ['2025-11-13'], datasets: ['mix-uv-2025', 'exi-2025', 'iuvs-2025', 'iuvs-color-2025', 'vmc-2025', 'mix-2025'], lat: 22, lon: 147 },
  { id: 'acs-south', dates: ['2025-11-27'], datasets: ['acs-2025'], lat: -32.6, lon: -73.5 },
  { id: 'twilight', dates: ['2025-12-01', '2025-12-02', '2025-12-03'], datasets: ['mix-uv-2025', 'iuvs-2025', 'iuvs-color-2025'], lat: -40, lon: -145, shapes: true },
  { id: 'acs-highest', dates: ['2025-12-01'], datasets: ['acs-2025'], lat: -48.5, lon: -41.1 }
];
