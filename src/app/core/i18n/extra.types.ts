import { DayNoteId } from '../constants/day-notes';

/** Texts of the smaller tools (value readout, share link, day notes), kept apart from the large dictionaries. */
export interface ExtraDict {
  /** How this app was made: a line of the landing page's closing notes. */
  madeWith: string;
  /** The introduction's chart of the days each dataset has data (components/data-timeline). */
  dataTimeline: {
    title: string;
    kinds: { map: string; picture: string; profile: string };
    twilight: string;
    shapes: string;
    /** Beside a bar: {n} days with data */
    nDays: string;
    /** {days} with data, {span} from the first to the last */
    days: string;
    /** {n} */
    profiles: string;
    legendShown: string;
    legendArchive: string;
    shown: string;
    /** {years}; {source}, {years} */
    archiveShort: string;
    sourceShort: string;
    /** {from}, {to}; {source} */
    inArchive: string;
    sourceData: string;
    growing: string;
    /** A combined map; {a}, {b} */
    parts: string;
    caption: string;
  };
  /** Events and seasons on the timeline and the planet (texts of the events: core/constants/events.ts). */
  events: {
    toggle: string;
    about: string;
    blocked: string;
    kinds: { storm: string; cloud: string; sky: string; ground: string; mission: string; season: string };
    /** {n} */
    count: string;
    /** {date} */
    nearest: string;
    /** {from}, {to} */
    seasonDates: string;
    show: string;
    more: string;
    back: string;
    close: string;
    sources: string;
    /** Added to the caption of the introduction's chart. */
    chartNote: string;
  };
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
    /** Beside a value: where its ± comes from, or that there is none. */
    plusMinus: string;
    typicalError: string;
    withinError: string;
    noUncertainty: string;
    uncertaintyFailed: string;
    atTop: string;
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
