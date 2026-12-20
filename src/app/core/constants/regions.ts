/**
 * Regional map views: flat maps of cloud-rich areas, framed so the cloud features fill the screen.
 * Coordinates are planetocentric latitude and east longitude in -180..180 (USGS / IAU).
 * `highlight` is the strength named for each area; `detail` adds what to look for and when.
 */
export type RegionId = 'arsia' | 'alba' | 'olympus' | 'thaumasia' | 'tharsis' | 'north-polar' | 'south-polar';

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
  /** Translated name for the presets that are not a proper name (otherwise `name` is used). */
  title?: { en: string; pl: string };
  lat: number;
  lon: number;
  /** Large presets (Tharsis, the poles): no outline, label or click target on the globe, so they do not cover the smaller boxes. */
  noGlobeBox?: boolean;
  /** Framed box: [lonMin, lonMax, latMin, latMax]. */
  box: [number, number, number, number];
  /** Polar preset: the flat map frames a strip around the pole. */
  polar?: boolean;
  highlight: { en: string; pl: string };
  detail: { en: string; pl: string };
  /** Solar-longitude ranges when the clouds are typically strongest. */
  bestLs: [number, number][];
}

/** Display name of a region in the given language. */
export function regionName(r: Region, lang: 'en' | 'pl'): string {
  return r.title ? r.title[lang] : r.name;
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
  },
  {
    id: 'tharsis',
    name: 'Tharsis',
    title: { en: 'Tharsis', pl: 'Tharsis' },
    lat: 10,
    lon: -110,
    noGlobeBox: true,
    box: [-150, -70, -30, 50],
    highlight: { en: 'The aphelion cloud belt over the great volcanoes', pl: 'Pas chmur afelium nad wielkimi wulkanami' },
    detail: {
      en: 'The Tharsis rise holds Olympus, Ascraeus, Pavonis and Arsia Mons. Around aphelion (roughly Ls 40–140°) water-ice clouds are thought to form over and downwind of these volcanoes as air is lifted up their slopes, the orographic clouds of the equatorial aphelion cloud belt. Their strength and timing vary from year to year.',
      pl: 'Wyżyna Tharsis to Olympus, Ascraeus, Pavonis i Arsia Mons. W okolicach afelium (z grubsza Ls 40–140°) nad tymi wulkanami i za nimi tworzą się, jak się uważa, chmury lodu wodnego, gdy powietrze jest unoszone po ich zboczach: chmury orograficzne równikowego pasa chmur afelium. Ich siła i czas pojawiania się zmieniają się z roku na rok.'
    },
    bestLs: [[40, 140]]
  },
  {
    id: 'north-polar',
    name: 'North polar region',
    title: { en: 'North polar region', pl: 'Region podbiegunowy północny' },
    lat: 76,
    lon: 0,
    polar: true,
    noGlobeBox: true,
    box: [-180, 180, 62, 90],
    highlight: { en: 'Polar hood and the seasonal cap', pl: 'Kaptur polarny i sezonowa czapa' },
    detail: {
      en: 'Poleward of about 62°N. From northern autumn into winter (roughly Ls 180–360°) a hood of water-ice cloud generally covers the region while a seasonal carbon-dioxide frost cap grows; in spring the cap retreats and the hood thins. The cloud data are sparse here: the polar night and low sun leave gaps. The flat map is equirectangular, so the pole is stretched into a strip.',
      pl: 'Obszar na północ od ok. 62°N. Od jesieni do zimy na północy (z grubsza Ls 180–360°) region zwykle przykrywa kaptur chmur lodu wodnego, a rośnie sezonowa czapa szronu z dwutlenku węgla; wiosną czapa się cofa, a kaptur rzednie. Dane o chmurach są tu skąpe: noc polarna i niskie Słońce zostawiają luki. Mapa płaska jest równoodległościowa, więc biegun jest rozciągnięty w pas.'
    },
    bestLs: [[180, 360]]
  },
  {
    id: 'south-polar',
    name: 'South polar region',
    title: { en: 'South polar region', pl: 'Region podbiegunowy południowy' },
    lat: -76,
    lon: 0,
    polar: true,
    noGlobeBox: true,
    box: [-180, 180, -90, -62],
    highlight: { en: 'Polar hood and the seasonal cap', pl: 'Kaptur polarny i sezonowa czapa' },
    detail: {
      en: 'Poleward of about 62°S. In southern autumn and winter (roughly Ls 0–180°) a water-ice cloud hood is generally seen over the region while the seasonal carbon-dioxide frost cap grows; in southern spring the cap retreats. Observations are limited by the polar night, so many cells are empty. The flat map is equirectangular, so the pole is stretched into a strip.',
      pl: 'Obszar na południe od ok. 62°S. Jesienią i zimą na południu (z grubsza Ls 0–180°) nad regionem zwykle widać kaptur chmur lodu wodnego, a rośnie sezonowa czapa szronu z dwutlenku węgla; wiosną na południu czapa się cofa. Obserwacje ogranicza noc polarna, więc wiele komórek jest pustych. Mapa płaska jest równoodległościowa, więc biegun jest rozciągnięty w pas.'
    },
    bestLs: [[0, 180]]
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
  { name: 'Daedalia Planum', lat: -20.0, lon: -128.0 },
  { name: 'Planum Boreum', lat: 86.0, lon: 0.0, major: true },
  { name: 'Korolev crater', lat: 73.3, lon: 165.0 },
  { name: 'Planum Australe', lat: -86.0, lon: 0.0, major: true },
  { name: 'Promethei Planum', lat: -80.0, lon: 110.0 }
];
