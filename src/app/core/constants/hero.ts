/**
 * The landing page's picture: a capture of the app's own globe (scripts/capture-hero.mjs, `npm run build:hero`).
 * MRO MARCI MY36, 30-day seasonal mean around 8 August 2021 (Ls 83°), Natural colours, Briefing Mars planet, no polar caps,
 * camera over 10°N 105°W, no markers. The southern edge of the data, near the polar night, is trimmed to a smooth
 * curve and feathered, and the "no data" tint is off (the live map shows both as they are). The contour
 * lines and the glow at the edge are stronger than on the map. Change these values together with the script and re-run it.
 */
export const HERO_IMAGE = {
  date: '2021-08-08',
  marsYear: 36,
  ls: 83,
  src: 'assets/figures/hero-1600.jpg',
  srcset: 'assets/figures/hero-900.jpg 900w, assets/figures/hero-1600.jpg 1600w',
  size: 1600
} as const;
