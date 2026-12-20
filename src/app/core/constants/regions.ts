/**
 * Regional map views: flat maps of cloud-rich areas, framed so the cloud features fill the screen.
 * Coordinates are planetocentric latitude and east longitude in -180..180 (USGS / IAU).
 * `highlight` is the strength named for each area; `detail` adds what to look for and when.
 */
export type RegionId = 'arsia' | 'alba' | 'olympus' | 'thaumasia';

export interface Feature {
  name: string;
  lat: number;
  lon: number;
  /** Bigger landmarks get a larger label. */
  major?: boolean;
}

export interface Region {
  id: RegionId;
  name: string;
  lat: number;
  lon: number;
  /** Framed box: [lonMin, lonMax, latMin, latMax]. */
  box: [number, number, number, number];
  highlight: { en: string; pl: string };
  detail: { en: string; pl: string };
  /** Solar-longitude ranges when the clouds are typically strongest. */
  bestLs: [number, number][];
}

export const REGIONS: Region[] = [
  {
    id: 'arsia',
    name: 'Arsia Mons',
    lat: -8.26,
    lon: -120.09,
    box: [-136, -104, -22, 6],
    highlight: { en: 'Regularity and spectacular clouds', pl: 'Regularność i spektakularne chmury' },
    detail: {
      en: 'The southernmost Tharsis volcano (~17 km high). Every year around southern spring and summer a morning cloud streams west from its summit, the Arsia Mons Elongated Cloud, up to 1,800 km long. In the aphelion season it wears a cap of orographic cloud almost daily.',
      pl: 'Najbardziej wysunięty na południe wulkan Tharsis (ok. 17 km). Co roku wiosną i latem na południu rano z jego szczytu wyrasta na zachód Wydłużona Chmura Arsia Mons, długa do 1800 km. W sezonie afelium prawie codziennie nosi czapę chmury orograficznej.'
    },
    bestLs: [
      [40, 140],
      [220, 320]
    ]
  },
  {
    id: 'alba',
    name: 'Alba Patera',
    lat: 40.47,
    lon: -109.6,
    box: [-134, -86, 24, 56],
    highlight: { en: 'Long, seasonal formations', pl: 'Długie, sezonowe formacje' },
    detail: {
      en: 'A vast, very low shield volcano (Alba Mons) on the northern edge of Tharsis. Its gentle slopes lift air into long wave and streak clouds through northern spring and summer; from late autumn the polar hood spreads over it.',
      pl: 'Ogromny, bardzo płaski wulkan tarczowy (Alba Mons) na północnym skraju Tharsis. Łagodne stoki unoszą powietrze w długie chmury falowe i smugowe przez wiosnę i lato na północy; od późnej jesieni nasuwa się nad niego kaptur polarny.'
    },
    bestLs: [
      [20, 150],
      [200, 260]
    ]
  },
  {
    id: 'olympus',
    name: 'Olympus Mons',
    lat: 18.65,
    lon: -133.8,
    box: [-150, -117, 6, 32],
    highlight: { en: 'Classic orographic clouds', pl: 'Klasyczne chmury orograficzne' },
    detail: {
      en: 'The tallest volcano in the Solar System (~22 km). In the afternoons of the aphelion season, air forced up its flanks condenses into rings and plumes of ice cloud around the summit, the textbook orographic cloud.',
      pl: 'Najwyższy wulkan Układu Słonecznego (ok. 22 km). W popołudnia sezonu afelium powietrze wypychane po jego zboczach kondensuje w pierścienie i pióropusze chmur lodowych wokół szczytu: podręcznikowa chmura orograficzna.'
    },
    bestLs: [[40, 150]]
  },
  {
    id: 'thaumasia',
    name: 'Thaumasia Highlands',
    lat: -30,
    lon: -88,
    box: [-112, -58, -46, -12],
    highlight: { en: 'Very long clouds over the highlands', pl: 'Bardzo długie chmury nad wyżynami' },
    detail: {
      en: 'The arc of highlands south of Valles Marineris and around the Thaumasia plateau. Winds crossing the ridges raise lee-wave and streak clouds hundreds of kilometres long, best seen in southern winter and early spring.',
      pl: 'Łuk wyżyn na południe od Valles Marineris, wokół płaskowyżu Thaumasia. Wiatr przechodzący nad grzbietami tworzy chmury fal zawietrznych i smugi długie na setki kilometrów, najlepiej widoczne zimą i wczesną wiosną na południu.'
    },
    bestLs: [[60, 180]]
  }
];

/** Landmarks labelled on the regional maps. */
export const FEATURES: Feature[] = [
  { name: 'Olympus Mons', lat: 18.65, lon: -133.8, major: true },
  { name: 'Ascraeus Mons', lat: 11.92, lon: -104.08, major: true },
  { name: 'Pavonis Mons', lat: 1.48, lon: -112.96, major: true },
  { name: 'Arsia Mons', lat: -8.26, lon: -120.09, major: true },
  { name: 'Alba Mons', lat: 40.47, lon: -109.6, major: true },
  { name: 'Ceraunius Tholus', lat: 24.0, lon: -97.4 },
  { name: 'Tharsis Tholus', lat: 13.4, lon: -90.8 },
  { name: 'Noctis Labyrinthus', lat: -7.0, lon: -102.0 },
  { name: 'Syria Planum', lat: -12.0, lon: -104.0 },
  { name: 'Solis Planum', lat: -26.0, lon: -89.0 },
  { name: 'Thaumasia Planum', lat: -21.6, lon: -64.7 },
  { name: 'Claritas Fossae', lat: -30.0, lon: -106.0 },
  { name: 'Valles Marineris', lat: -14.0, lon: -65.0, major: true },
  { name: 'Tempe Terra', lat: 40.0, lon: -71.0 },
  { name: 'Amazonis Planitia', lat: 24.0, lon: -164.0 },
  { name: 'Lycus Sulci', lat: 25.0, lon: -141.0 },
  { name: 'Daedalia Planum', lat: -20.0, lon: -128.0 }
];
