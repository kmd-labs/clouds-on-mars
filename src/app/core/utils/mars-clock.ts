/**
 * Mars time: solar longitude (Ls), Martian Year number and sol of the year, from a calendar date.
 * Pure functions, no dependencies.
 *
 * Ls: Allison & McEwen (2000), "A post-Pathfinder evaluation of areocentric solar coordinates with improved
 * timing recipes for Mars seasonal/diurnal climate studies" (the algorithm behind NASA GISS Mars24).
 * Martian Year: MY 1 begins at Ls 0 on 1955-04-11 (Clancy et al. 2000; Piqueux et al. 2015).
 */

/** Length of a Martian solar day, in seconds (24 h 39 min 35.244 s). */
export const SOL_SECONDS = 88775.244;
/** Length of a Martian (tropical) year, in Earth days. */
export const MARS_YEAR_DAYS = 686.9726;
/** Length of a Martian year, in sols. */
export const MARS_YEAR_SOLS = (MARS_YEAR_DAYS * 86400) / SOL_SECONDS;

/** Start of Martian Year 1 (Ls 0), UTC. */
const MY1_START_MS = Date.UTC(1955, 3, 11);
const TT_MINUS_UTC_S = 69.184;
const JD_UNIX_EPOCH = 2440587.5;
const JD_J2000 = 2451545.0;

// Planetary perturbers: amplitude (deg), period (Earth years), phase (deg)
const PERTURBERS: ReadonlyArray<readonly [number, number, number]> = [
  [0.0071, 2.2353, 49.409],
  [0.0057, 2.7543, 168.173],
  [0.0039, 1.1177, 191.837],
  [0.0037, 15.7866, 21.736],
  [0.0021, 2.1354, 15.704],
  [0.002, 2.4694, 95.528],
  [0.0018, 32.8493, 49.095]
];

const RAD = Math.PI / 180;

/** Areocentric solar longitude Ls in degrees [0, 360) at a UTC instant (ms since the Unix epoch). */
export function solarLongitude(utcMs: number): number {
  const jdTt = utcMs / 86400000 + JD_UNIX_EPOCH + TT_MINUS_UTC_S / 86400;
  const dt = jdTt - JD_J2000;
  const m = (19.3871 + 0.52402073 * dt) * RAD; // mean anomaly
  const alphaFms = 270.3871 + 0.524038496 * dt; // fictitious mean sun angle
  let pbs = 0;
  for (const [a, tau, phi] of PERTURBERS) pbs += a * Math.cos((0.985626 * dt) / tau * RAD + phi * RAD);
  const nuMinusM =
    (10.691 + 3.0e-7 * dt) * Math.sin(m) +
    0.623 * Math.sin(2 * m) +
    0.05 * Math.sin(3 * m) +
    0.005 * Math.sin(4 * m) +
    0.0005 * Math.sin(5 * m) +
    pbs;
  return (((alphaFms + nuMinusM) % 360) + 360) % 360;
}

/** Signed difference of two angles in degrees, in [-180, 180). */
function wrap180(deg: number): number {
  return ((((deg + 180) % 360) + 360) % 360) - 180;
}

/** Martian Year number (MY 1 began 1955-04-11, Ls 0), exact to the Ls 0 crossing. */
export function marsYear(utcMs: number): number {
  const years = (utcMs - MY1_START_MS) / 86400000 / MARS_YEAR_DAYS;
  // years ≈ (whole years since MY 1) + Ls/360, give or take a few percent: rounding removes the fraction
  return Math.round(years - solarLongitude(utcMs) / 360) + 1;
}

/** The instant (ms, UTC) at which Martian Year `my` begins (Ls 0). */
export function marsYearStart(my: number): number {
  let t = MY1_START_MS + (my - 1) * MARS_YEAR_DAYS * 86400000;
  for (let i = 0; i < 6; i++) {
    const err = wrap180(solarLongitude(t)); // degrees past Ls 0 (negative = before)
    t -= (err / 360) * MARS_YEAR_DAYS * 86400000;
  }
  return t;
}

export interface MarsClock {
  /** Martian Year number. */
  my: number;
  /** Solar longitude in degrees, [0, 360). */
  ls: number;
  /** Whole sols since the Martian Year began (0-based, so the first sol of the year is 1 once +1 is added). */
  solOfYear: number;
}

/** Martian Year, Ls and sol of the year at a UTC instant. */
export function marsClock(utcMs: number = Date.now()): MarsClock {
  const my = marsYear(utcMs);
  const sols = ((utcMs - marsYearStart(my)) / 1000) / SOL_SECONDS;
  return { my, ls: solarLongitude(utcMs), solOfYear: Math.floor(sols) + 1 };
}
