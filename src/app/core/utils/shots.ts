import { FrameInfo } from '../models/clouds.model';

/**
 * "Shot by shot": a second set of frames of a dataset, one per MAVEN scan or Hope image instead of one per day
 * (DatasetMeta.shots). Which set is loaded is decided in MarsStateService; these are the helpers both sets need.
 */

/** Datasets that open shot by shot when picked; any other one with shots opens day by day. */
export const SHOTS_BY_DEFAULT: ReadonlySet<string> = new Set(['iuvs-2025', 'iuvs-color-2025', 'exi-2025']);
/**
 * Datasets for which a link that leaves `m` out means shot by shot. Hope EXI is not one: its links were made while it
 * opened day by day, so shot by shot is always written as m=shot and no `m` still means days.
 */
export const LINK_SHOTS_BY_DEFAULT: ReadonlySet<string> = new Set(['iuvs-2025', 'iuvs-color-2025']);

export const dayOf = (iso: string): string => iso.slice(0, 10);
/** A date with a time of day (a shot's date or id), not a day alone. */
export const hasTime = (iso: string): boolean => iso.length > 10;
/** ISO date or date-time without a zone, as in the frame ids and links: UTC. */
export const utcMs = (iso: string): number => Date.parse(hasTime(iso) && !iso.endsWith('Z') ? iso + 'Z' : iso);

/**
 * The frame of `day` nearest to the instant `at` (noon UTC where none is given); where that day has none, of the
 * nearest day that has one.
 */
export function shotIndex(frames: FrameInfo[], day: string, at?: number | null): number {
  const t = at ?? Date.parse(day + 'T12:00:00Z');
  const d = Date.parse(day);
  let best = 0;
  let bestDays = Infinity;
  let bestGap = Infinity;
  frames.forEach((f, i) => {
    const days = Math.abs(Date.parse(dayOf(f.date)) - d);
    const gap = Math.abs(Date.parse(f.date) - t);
    if (days < bestDays || (days === bestDays && gap < bestGap)) {
      best = i;
      bestDays = days;
      bestGap = gap;
    }
  });
  return best;
}

/** First frame of the neighbouring day in `dir` at about the same time of day; -1 when there is none. */
export function neighbourDay(frames: FrameInfo[], index: number, dir: -1 | 1): number {
  const from = frames[index];
  if (!from) return -1;
  for (let i = index + dir; i >= 0 && i < frames.length; i += dir) {
    const day = dayOf(frames[i].date);
    if (day === dayOf(from.date)) continue;
    return shotIndex(frames, day, Date.parse(day + from.date.slice(10)));
  }
  return -1;
}

/** 0..1 by real time for every frame, so a day with many shots takes no more room than a day with one. */
export function timePositions(frames: FrameInfo[]): number[] {
  const t = frames.map(f => Date.parse(f.date));
  const span = Math.max(1, t[t.length - 1] - t[0]);
  return t.map(v => (v - t[0]) / span);
}
