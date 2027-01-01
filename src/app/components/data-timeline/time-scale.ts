import { TIMELINE_YEARS } from '../../core/constants/data-timeline';

const START = Date.UTC(TIMELINE_YEARS.from, 0, 1);
const END = Date.UTC(TIMELINE_YEARS.to, 0, 1);

/** Where a date (ISO, UTC) stands on the timeline's axis: 0 at its start, 1 at its end. */
export function timeFraction(iso: string): number {
  return (Date.parse(iso) - START) / (END - START);
}
