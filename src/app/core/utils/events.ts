import { MarsEvent } from '../constants/events';
import { MARS_YEAR_DAYS, marsYear, marsYearStart, solarLongitude } from './mars-clock';

const DAY = 864e5;

export const dayMs = (iso: string): number => Date.parse(iso.slice(0, 10));
const isoDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** Days of one occurrence: an event's own, or a season's in one Mars year. */
export interface Span {
  from: string;
  to: string;
}

export const eventSpan = (e: MarsEvent): Span => ({ from: e.start, to: e.end ?? e.start });

/** The instant of a solar longitude in a Mars Year. */
function lsTime(my: number, ls: number): number {
  const start = marsYearStart(my);
  let t = start + (ls / 360) * MARS_YEAR_DAYS * DAY;
  for (let i = 0; i < 8; i++) {
    const err = ((solarLongitude(t) - ls + 540) % 360) - 180;
    t -= (err / 360) * MARS_YEAR_DAYS * DAY;
  }
  return t;
}

/** The occurrences of a season that touch the days from `first` to `last`. */
export function seasonSpans(e: MarsEvent, first: string, last: string): Span[] {
  if (!e.season) return [];
  const out: Span[] = [];
  for (let my = marsYear(dayMs(first)) - 1; my <= marsYear(dayMs(last)) + 1; my++) {
    const span = { from: isoDay(lsTime(my, e.season[0])), to: isoDay(lsTime(my, e.season[1])) };
    if (span.to >= first && span.from <= last) out.push(span);
  }
  return out;
}

export const within = (day: string, s: Span): boolean => day >= s.from && day <= s.to;
