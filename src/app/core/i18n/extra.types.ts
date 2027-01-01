import { DayNoteId } from '../constants/day-notes';

/** Texts of the smaller tools (value readout, share link, day notes), kept apart from the large dictionaries. */
export interface ExtraDict {
  /** How this app was made: a line of the landing page's closing notes. */
  madeWith: string;
  /** Short screens: the folded legend and coverage of the dock. */
  legendFold: { show: string; hide: string };
  /** Curiosity's weather station, in the rover card; {n} = days. */
  weather: { title: string; min: string; max: string; pressure: string; sunrise: string; sunset: string; daysAgo: { one: string; few: string; other: string }; credit: string };
  /** "What to see" (core/constants/day-notes.ts); texts may carry citation tokens. */
  notes: { title: string; previous: string; next: string; close: string; available: string; items: Record<DayNoteId, string> };
  share: { label: string; copied: string; failed: string };
  readout: {
    title: string;
    close: string;
    measured: string;
    estimated: string;
    average: string;
    noData: string;
    picture: string;
    detected: string;
    loading: string;
    error: string;
    playing: string;
    near: string;
    levels: { veryLow: string; low: string; moderate: string; high: string; top: string };
    /** {level}, {max} */
    onScale: string;
    relative: string;
    co2: string;
    pictureNote: string;
    pointsNote: string;
    noDataNote: string;
    /** {days} of the average */
    averageDays: string;
    /** {days} */
    fromEarlier: string;
    interpolated: string;
    typical: string;
    modelled: string;
    occurrence: string;
    source: string;
    wholeDay: string;
    /** {from}, {to} */
    lsRange: string;
  };
}
