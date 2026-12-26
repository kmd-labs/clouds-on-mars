/**
 * Regional map views: flat maps of cloud-rich areas, framed so the cloud features fill the screen.
 * Coordinates are planetocentric latitude and east longitude in -180..180 (USGS / IAU).
 * `highlight` says what the area is known for (plain text); `detail` may carry citation tokens (see references.ts).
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
    highlight: { en: 'The elongated cloud of southern summer', pl: 'Wydłużona chmura południowego lata' },
    detail: {
      en: 'The southernmost of the three Tharsis Montes. In Ls 220–320°, around the southern summer solstice, an elongated water-ice cloud forms here every day: it starts before sunrise on the western slope, grows westward for about 2.5 hours, up to 1,800 km long, then detaches and evaporates before the afternoon [@hernandez2021]. Afternoon maps such as MARCI’s mostly miss it. In northern spring and summer, this app’s MARCI average (MY34–36) shows more cloud over the volcano than elsewhere at its latitude [@wolff2019].',
      pl: 'Najbardziej południowy z trzech wulkanów Tharsis Montes. Przy Ls 220–320°, w okolicy przesilenia letniego na południu, codziennie powstaje tu wydłużona chmura lodu wodnego: zaczyna się przed wschodem Słońca na zachodnim stoku, przez około 2,5 godziny rośnie na zachód, do 1800 km długości, po czym odrywa się i wyparowuje przed popołudniem [@hernandez2021]. Mapy popołudniowe, takie jak z MARCI, na ogół jej nie widzą. Wiosną i latem na północy uśrednione dane MARCI w tej aplikacji (MY34–36) pokazują nad wulkanem więcej chmur niż gdzie indziej na tej szerokości [@wolff2019].'
    },
    bestLs: [
      [40, 140],
      [220, 320]
    ]
  },
  {
    id: 'alba',
    name: 'Alba Mons',
    lat: 40.47,
    lon: -109.6,
    box: [-134, -86, 24, 56],
    highlight: { en: 'Summer clouds over a very broad, low volcano', pl: 'Letnie chmury nad bardzo rozległym, niskim wulkanem' },
    detail: {
      en: 'Alba Mons (formerly Alba Patera) is a very broad, low volcano on the northern edge of Tharsis. In this app’s MARCI average (MY34–36, afternoon), the air over its centre is cloudier than the rest of its latitude band through northern spring and summer, with peaks near Ls 60° and 135° [@wolff2019].',
      pl: 'Alba Mons (dawniej Alba Patera) to bardzo rozległy, niski wulkan na północnym skraju Tharsis. W uśrednionych danych MARCI w tej aplikacji (MY34–36, popołudnie) nad jego środkiem przez północną wiosnę i lato jest więcej chmur niż w pozostałej części tego pasa szerokości, z maksimami w pobliżu Ls 60° i 135° [@wolff2019].'
    },
    bestLs: [
      [45, 80],
      [110, 150]
    ]
  },
  {
    id: 'olympus',
    name: 'Olympus Mons',
    lat: 18.65,
    lon: -133.8,
    box: [-150, -117, 6, 32],
    highlight: { en: 'Afternoon clouds around the summit', pl: 'Popołudniowe chmury wokół szczytu' },
    detail: {
      en: 'The tallest volcano known in the Solar System, about 22 km above the Mars reference level. Air forced up its flanks cools and forms orographic water-ice cloud, seen over the great volcanoes in daily orbital maps [@wang2002]. In this app’s MARCI average (MY34–36, afternoon), the summit area has about twice the cloud optical depth of its latitude band between Ls 45° and 135° [@wolff2019].',
      pl: 'Najwyższy znany wulkan w Układzie Słonecznym, około 22 km ponad marsjański poziom odniesienia. Powietrze wypychane w górę po jego zboczach ochładza się i tworzy orograficzne chmury lodu wodnego, widoczne nad wielkimi wulkanami na dziennych mapach z orbity [@wang2002]. W uśrednionych danych MARCI w tej aplikacji (MY34–36, popołudnie) rejon szczytu ma między Ls 45° a 135° około dwa razy większą grubość optyczną chmur niż jego pas szerokości [@wolff2019].'
    },
    bestLs: [[40, 150]]
  },
  {
    id: 'thaumasia',
    name: 'Thaumasia Highlands',
    lat: -30,
    lon: -88,
    box: [-112, -58, -46, -12],
    highlight: { en: 'A southern highland with comparatively little cloud', pl: 'Południowa wyżyna ze stosunkowo małą ilością chmur' },
    detail: {
      en: 'The highlands around Thaumasia Planum, south of Valles Marineris. In this app’s MARCI average (MY34–36), the framed area is about as cloudy as the rest of its latitude band, much less than the summits of the large volcanoes; what cloud there is comes mainly between Ls 45° and 160° [@wolff2019].',
      pl: 'Wyżyny wokół Thaumasia Planum, na południe od Valles Marineris. W uśrednionych danych MARCI w tej aplikacji (MY34–36) ujęty ramką obszar jest mniej więcej tak samo zachmurzony jak reszta jego pasa szerokości, znacznie mniej niż szczyty wielkich wulkanów; chmury pojawiają się tu głównie między Ls 45° a 160° [@wolff2019].'
    },
    bestLs: [[45, 160]]
  },
  {
    id: 'tharsis',
    name: 'Tharsis',
    title: { en: 'Tharsis', pl: 'Tharsis' },
    lat: 10,
    lon: -110,
    noGlobeBox: true,
    box: [-150, -70, -30, 50],
    highlight: { en: 'Volcano clouds within the aphelion cloud belt', pl: 'Chmury nad wulkanami w pasie chmur aphelium' },
    detail: {
      en: 'The Tharsis rise carries Ascraeus, Pavonis and Arsia Mons, with Olympus Mons on its western edge. Around aphelion (roughly Ls 40–140°) a belt of water-ice cloud circles Mars at low latitudes [@clancy1996,@wang2002], and orographic clouds over these volcanoes stand out within it [@wang2002,@wolff2019]. The belt’s optical depth changes with local time and from year to year [@wolff2019].',
      pl: 'Na wyżynie Tharsis leżą Ascraeus, Pavonis i Arsia Mons, a na jej zachodnim skraju Olympus Mons. W okolicach aphelium (z grubsza Ls 40–140°) Marsa opasuje na małych szerokościach pas chmur lodu wodnego [@clancy1996,@wang2002], a wyróżniają się w nim chmury orograficzne nad tymi wulkanami [@wang2002,@wolff2019]. Grubość optyczna pasa zmienia się z porą dnia i z roku na rok [@wolff2019].'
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
    highlight: { en: 'The north polar hood and the seasonal CO₂ cap', pl: 'Północny kaptur polarny i sezonowa czapa CO₂' },
    detail: {
      en: 'Poleward of about 62°N. The Mars Climate Sounder sees a hood of water-ice cloud here from Ls 150° to 30° (late northern summer to early spring), reaching the pole, in a layer 10–40 km above the surface [@benson2011]. A seasonal carbon-dioxide frost cap grows and retreats below it. Coverage is sparse in the polar night and under a low Sun. The flat map is equirectangular, so the pole is stretched into a strip.',
      pl: 'Obszar na północ od ok. 62°N. Mars Climate Sounder widzi tu od Ls 150° do 30° (od końca północnego lata do początku wiosny) kaptur polarny z chmur lodu wodnego, sięgający bieguna, w warstwie 10–40 km nad powierzchnią [@benson2011]. Pod nim rośnie i cofa się sezonowa czapa szronu z dwutlenku węgla. W nocy polarnej i przy niskim Słońcu pokrycie danymi jest skąpe. Mapa płaska jest równoodległościowa, więc biegun jest rozciągnięty w pas.'
    },
    bestLs: [
      [150, 360],
      [0, 30]
    ]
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
    highlight: { en: 'The south polar hood and the seasonal CO₂ cap', pl: 'Południowy kaptur polarny i sezonowa czapa CO₂' },
    detail: {
      en: 'Poleward of about 62°S. The Mars Climate Sounder sees the south polar hood in two phases, Ls 10–70° and 100–200°, as a belt of water-ice cloud (in the first phase between about 30°S and 75°S) rather than a cover centred on the pole [@benson2010]. In polar winter it has also found carbon-dioxide clouds over the south polar region [@hayne2012]. Imaging data are limited by the polar night, so many cells are empty. The flat map is equirectangular, so the pole is stretched into a strip.',
      pl: 'Obszar na południe od ok. 62°S. Mars Climate Sounder obserwuje południowy kaptur polarny w dwóch fazach, Ls 10–70° i 100–200°, jako pas chmur lodu wodnego (w pierwszej fazie między około 30°S a 75°S), a nie pokrywę nad samym biegunem [@benson2010]. Zimą wykrył też nad rejonem południowego bieguna chmury z dwutlenku węgla [@hayne2012]. Obrazowanie ogranicza noc polarna, więc wiele komórek jest pustych. Mapa płaska jest równoodległościowa, więc biegun jest rozciągnięty w pas.'
    },
    bestLs: [
      [10, 70],
      [100, 200]
    ]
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
