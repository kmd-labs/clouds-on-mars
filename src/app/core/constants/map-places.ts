/**
 * Places on the maps: landmark labels on the 2D map and the areas the "Focus" buttons frame.
 * Coordinates are planetocentric latitude and east longitude in -180..180 (USGS / IAU).
 */
export interface Feature {
  name: string;
  lat: number;
  lon: number;
  /** Bigger landmarks get a larger label and are the only ones shown when zoomed out. */
  major?: boolean;
}

/** [lonMin, lonMax, latMin, latMax] */
export type MapBox = [number, number, number, number];

/** The whole planet. */
export const WORLD: MapBox = [-180, 180, -90, 90];

export type FocusKey = 'tharsis' | 'north' | 'south';
export const FOCUS_KEYS: FocusKey[] = ['tharsis', 'north', 'south'];

/** `box` is framed on the 2D map; the globe camera flies over (lat, lon). */
export const FOCUS: Record<FocusKey, { box: MapBox; lat: number; lon: number }> = {
  tharsis: { box: [-150, -70, -30, 50], lat: 10, lon: -110 },
  north: { box: [-180, 180, 62, 90], lat: 90, lon: 0 },
  south: { box: [-180, 180, -90, -62], lat: -90, lon: 0 }
};

/** Regional views of earlier versions: a shared link with one of these opens the 2D map framed on its box. */
export const LEGACY_VIEWS: Record<string, MapBox> = {
  arsia: [-136, -104, -22, 6],
  alba: [-134, -86, 24, 56],
  olympus: [-150, -117, 6, 32],
  thaumasia: [-112, -58, -46, -12],
  tharsis: FOCUS.tharsis.box,
  'north-polar': FOCUS.north.box,
  'south-polar': FOCUS.south.box
};

export const FEATURES: Feature[] = [
  { name: 'Olympus Mons', lat: 18.65, lon: -133.8, major: true },
  { name: 'Ascraeus Mons', lat: 11.92, lon: -104.08, major: true },
  { name: 'Pavonis Mons', lat: 1.48, lon: -112.96, major: true },
  { name: 'Arsia Mons', lat: -8.26, lon: -120.09, major: true },
  { name: 'Alba Mons', lat: 40.47, lon: -109.6, major: true },
  { name: 'Valles Marineris', lat: -14.0, lon: -65.0, major: true },
  { name: 'Hellas Planitia', lat: -42.4, lon: 70.5, major: true },
  { name: 'Argyre Planitia', lat: -49.7, lon: -44.0, major: true },
  { name: 'Elysium Mons', lat: 25.0, lon: 147.2, major: true },
  { name: 'Syrtis Major', lat: 8.4, lon: 69.5, major: true },
  { name: 'Planum Boreum', lat: 86.0, lon: 0.0, major: true },
  { name: 'Planum Australe', lat: -86.0, lon: 0.0, major: true },
  { name: 'Ceraunius Tholus', lat: 24.0, lon: -97.4 },
  { name: 'Tharsis Tholus', lat: 13.4, lon: -90.8 },
  { name: 'Noctis Labyrinthus', lat: -7.0, lon: -102.0 },
  { name: 'Syria Planum', lat: -12.0, lon: -104.0 },
  { name: 'Solis Planum', lat: -26.0, lon: -89.0 },
  { name: 'Thaumasia Planum', lat: -21.6, lon: -64.7 },
  { name: 'Claritas Fossae', lat: -30.0, lon: -106.0 },
  { name: 'Tempe Terra', lat: 40.0, lon: -71.0 },
  { name: 'Amazonis Planitia', lat: 24.0, lon: -164.0 },
  { name: 'Lycus Sulci', lat: 25.0, lon: -141.0 },
  { name: 'Daedalia Planum', lat: -20.0, lon: -128.0 },
  { name: 'Korolev crater', lat: 73.3, lon: 165.0 },
  { name: 'Promethei Planum', lat: -80.0, lon: 110.0 }
];
