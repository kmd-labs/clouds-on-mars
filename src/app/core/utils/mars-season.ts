/**
 * Northern-hemisphere season for a solar longitude.
 * Ls 0 = northern spring equinox, 90 = summer solstice, 180 = autumn equinox, 270 = winter solstice.
 */
export type MarsSeason = 'spring' | 'summer' | 'autumn' | 'winter';

export function northernSeason(ls: number): MarsSeason {
  const l = ((ls % 360) + 360) % 360;
  if (l < 90) return 'spring';
  if (l < 180) return 'summer';
  if (l < 270) return 'autumn';
  return 'winter';
}

/** Aphelion cloud belt season (roughly Ls 40-140, strongest near aphelion at Ls 71). */
export function isAphelionCloudSeason(ls: number): boolean {
  return ls >= 40 && ls <= 140;
}
