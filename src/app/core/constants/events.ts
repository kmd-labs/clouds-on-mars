/**
 * Events and seasons shown on the timelines and on the planet. Every entry names its sources (`refs`, ids of
 * references.ts, checked by `npm run check:refs`). Dates are UTC days; add nothing that is not in a source.
 */
export type EventKind = 'storm' | 'cloud' | 'sky' | 'ground' | 'mission';

export interface Bi {
  en: string;
  pl: string;
}

export interface EventPlace {
  /** Planetocentric latitude and east longitude (-180..180), degrees. */
  lat: number;
  lon: number;
  /** False: a rough or disputed position, drawn with a dashed ring. */
  exact: boolean;
  /** A rover stands there: a ring round its marker, drawn under it. */
  around?: true;
  /** How far to trust the point. */
  note: Bi;
}

export interface MarsEvent {
  id: string;
  kind: EventKind;
  /** First and last day. For a global storm the day only places the mark (see `when`). */
  start: string;
  end?: string;
  /** Of several days, the one the timeline goes to and the mark stands on (else the first). */
  day?: string;
  /** A season that comes back every Mars year, between two solar longitudes; `start` is unused. */
  season?: [number, number];
  /** A planet-encircling dust storm before our periods: on the introduction's chart only. */
  global?: true;
  title: Bi;
  /** A few letters for the label on the planet. */
  short: Bi;
  text: Bi;
  /** Said instead of the dates where they are only approximate. */
  when?: Bi;
  place?: EventPlace;
  refs: string[];
}

export const EVENTS: readonly MarsEvent[] = [
  // ---- planet-encircling dust storms
  {
    id: 'gds-2001', kind: 'storm', start: '2001-06-26', global: true,
    title: { en: 'Global dust storm of 2001', pl: 'Globalna burza pyłowa 2001' },
    short: { en: '2001 storm', pl: 'Burza 2001' },
    when: { en: 'about June to July 2001 (Mars Year 25, Ls 180)', pl: 'około czerwca i lipca 2001 (rok marsjański 25, Ls 180)' },
    text: {
      en: 'Dust spread all around the planet. Such storms come in about one Mars year in three.',
      pl: 'Pył otoczył całą planetę. Takie burze zdarzają się mniej więcej w co trzecim roku marsjańskim.'
    },
    refs: ['wang2015', 'zurek1993', 'he2024']
  },
  {
    id: 'gds-2007', kind: 'storm', start: '2007-06-26', global: true,
    title: { en: 'Global dust storm of 2007', pl: 'Globalna burza pyłowa 2007' },
    short: { en: '2007 storm', pl: 'Burza 2007' },
    when: { en: 'began about June to July 2007 (Mars Year 28, Ls 260 to 270)', pl: 'początek około czerwca i lipca 2007 (rok marsjański 28, Ls 260 do 270)' },
    text: {
      en: 'Dust spread all around the planet.',
      pl: 'Pył otoczył całą planetę.'
    },
    refs: ['wang2015', 'he2024']
  },
  {
    id: 'gds-2018', kind: 'storm', start: '2018-06-15', global: true,
    title: { en: 'Global dust storm of 2018', pl: 'Globalna burza pyłowa 2018' },
    short: { en: '2018 storm', pl: 'Burza 2018' },
    when: { en: '2018 (Mars Year 34)', pl: '2018 (rok marsjański 34)' },
    text: {
      en: 'Dust spread all around the planet. Curiosity measured it from the ground.',
      pl: 'Pył otoczył całą planetę. Łazik Curiosity mierzył tę burzę z powierzchni.'
    },
    refs: ['he2024', 'guzewich2019']
  },
  // ---- our periods
  {
    id: 'hope-orbit', kind: 'mission', start: '2021-02-09',
    title: { en: 'Hope reaches Mars orbit', pl: 'Sonda Hope na orbicie Marsa' },
    short: { en: 'Hope arrives', pl: 'Przylot Hope' },
    text: {
      en: 'The orbiter of the Emirates Mars Mission entered orbit around Mars.',
      pl: 'Orbiter misji Emirates Mars Mission wszedł na orbitę wokół Marsa.'
    },
    refs: ['planetary-mars2021']
  },
  {
    id: 'curiosity-clouds', kind: 'cloud', start: '2021-03-05', end: '2021-03-31', day: '2021-03-19',
    title: { en: 'Curiosity photographs shining clouds', pl: 'Curiosity fotografuje lśniące chmury' },
    short: { en: 'Shining clouds', pl: 'Lśniące chmury' },
    text: {
      en: 'Just after sunset on 5, 19, 28 and 31 March the rover saw shining clouds. They came earlier in the year and higher than usual, and are probably made of CO₂ ice.',
      pl: 'Tuż po zachodzie Słońca 5, 19, 28 i 31 marca łazik widział lśniące chmury. Pojawiły się wcześniej w roku i wyżej niż zwykle, a tworzy je prawdopodobnie lód CO₂.'
    },
    place: { lat: -4.59, lon: 137.44, exact: true, around: true, note: { en: 'Where Curiosity took the pictures, in Gale crater. The clouds were high above.', pl: 'Miejsce, z którego Curiosity robił zdjęcia, w kraterze Gale. Chmury były wysoko nad nim.' } },
    refs: ['jpl-shining2021']
  },
  {
    id: 'proton-aurora', kind: 'sky', start: '2021-08-11',
    title: { en: 'Patchy proton aurora', pl: 'Plamista zorza protonowa' },
    short: { en: 'Aurora', pl: 'Zorza' },
    text: {
      en: 'On 11 and 30 August the Hope orbiter saw a patchy kind of proton aurora on the day side of Mars.',
      pl: '11 i 30 sierpnia sonda Hope zaobserwowała plamistą odmianę zorzy protonowej po dziennej stronie Marsa.'
    },
    refs: ['chaffin2022', 'nasa-svs14204']
  },
  {
    id: 'proton-aurora-2', kind: 'sky', start: '2021-08-30',
    title: { en: 'Patchy proton aurora again', pl: 'Znów plamista zorza protonowa' },
    short: { en: 'Aurora', pl: 'Zorza' },
    text: {
      en: 'The Hope orbiter saw the patchy proton aurora a second time, after 11 August.',
      pl: 'Sonda Hope po raz drugi, po 11 sierpnia, zaobserwowała plamistą zorzę protonową.'
    },
    refs: ['chaffin2022', 'nasa-svs14204']
  },
  {
    id: 'impact', kind: 'ground', start: '2021-12-24',
    title: { en: 'A large meteoroid hits Mars', pl: 'Duży meteoroid uderza w Marsa' },
    short: { en: 'Impact', pl: 'Uderzenie' },
    text: {
      en: 'The impact in Amazonis Planitia left a crater about 150 m across. The InSight lander felt it as a magnitude 4 quake.',
      pl: 'Uderzenie na równinie Amazonis Planitia zostawiło krater o średnicy około 150 m. Lądownik InSight odczuł je jako wstrząs o magnitudzie 4.'
    },
    place: { lat: 34.8, lon: -170.1, exact: true, note: { en: 'The crater, found in orbital pictures.', pl: 'Krater odnaleziony na zdjęciach z orbity.' } },
    refs: ['posiolova2022']
  },
  {
    id: 'storm-hellas', kind: 'storm', start: '2021-12-27', end: '2022-01-23',
    title: { en: 'Large regional dust storm', pl: 'Duża regionalna burza pyłowa' },
    short: { en: 'Dust storm', pl: 'Burza pyłowa' },
    text: {
      en: 'It began at the edge of the Hellas basin, crossed the equator to Isidis and Syrtis Major, then reached Elysium. It grounded the Ingenuity helicopter.',
      pl: 'Zaczęła się na skraju basenu Hellas, przeszła przez równik do Isidis i Syrtis Major, a potem dotarła do Elysium. Uziemiła śmigłowiec Ingenuity.'
    },
    place: { lat: -45, lon: 100, exact: false, note: { en: 'Where the storm began (Promethei Terra, at the Hellas rim). Approximate: the storm covered a far larger area.', pl: 'Miejsce, w którym burza się zaczęła (Promethei Terra, na skraju Hellas). Położenie przybliżone: burza objęła znacznie większy obszar.' } },
    refs: ['msss-20220105', 'msss-20220112', 'msss-20220126', 'nasa-marsreport2022']
  },
  {
    id: 'storm-north', kind: 'storm', start: '2022-01-24', end: '2022-02-06',
    title: { en: 'Dust storm in the far north', pl: 'Burza pyłowa na dalekiej północy' },
    short: { en: 'Northern storm', pl: 'Burza na północy' },
    text: {
      en: 'A regional dust storm in the north polar region. It continued across the northern plains to Acidalia and Deuteronilus.',
      pl: 'Regionalna burza pyłowa w okolicach północnego bieguna. Przeszła przez północne równiny aż po Acidalia i Deuteronilus.'
    },
    refs: ['msss-20220202', 'msss-20220209']
  },
  {
    id: 'marsquake', kind: 'ground', start: '2022-05-04',
    title: { en: 'Largest marsquake recorded', pl: 'Największy zarejestrowany wstrząs na Marsie' },
    short: { en: 'Marsquake', pl: 'Wstrząs' },
    text: {
      en: 'InSight recorded a quake of magnitude 4.7, named S1222a.',
      pl: 'InSight zarejestrował wstrząs o magnitudzie 4,7, oznaczony S1222a.'
    },
    place: { lat: -3, lon: 171.9, exact: false, note: { en: 'Approximate and disputed: another study puts the source farther south.', pl: 'Położenie przybliżone i sporne: według innego badania źródło leży dalej na południe.' } },
    refs: ['kawamura2023', 'maguire2023']
  },
  {
    id: 'atlas', kind: 'sky', start: '2025-10-03',
    title: { en: 'Comet 3I/ATLAS passes Mars', pl: 'Kometa 3I/ATLAS mija Marsa' },
    short: { en: 'Comet', pl: 'Kometa' },
    text: {
      en: 'A comet from outside the Solar System passed Mars at about 29 million km.',
      pl: 'Kometa spoza Układu Słonecznego przeleciała około 29 milionów km od Marsa.'
    },
    refs: ['esa-atlas2025']
  },
  {
    id: 'equinox-2025', kind: 'sky', start: '2025-11-29',
    title: { en: 'Equinox on Mars', pl: 'Równonoc na Marsie' },
    short: { en: 'Equinox', pl: 'Równonoc' },
    text: {
      en: 'Ls 180: autumn begins in the north and spring in the south.',
      pl: 'Ls 180: na północy zaczyna się jesień, a na południu wiosna.'
    },
    refs: ['allison2000']
  },
  {
    id: 'maven-lost', kind: 'mission', start: '2025-12-06',
    title: { en: 'Contact with MAVEN lost', pl: 'Utrata łączności z sondą MAVEN' },
    short: { en: 'MAVEN silent', pl: 'MAVEN milczy' },
    text: {
      en: 'NASA lost the signal of the MAVEN orbiter.',
      pl: 'NASA straciła sygnał orbitera MAVEN.'
    },
    refs: ['nasa-maven2025']
  },
  // ---- seasons
  {
    id: 'season-belt', kind: 'cloud', start: '', season: [40, 150],
    title: { en: 'Cloud belt season', pl: 'Pora pasa chmur' },
    short: { en: 'Cloud belt', pl: 'Pas chmur' },
    text: {
      en: 'Every Mars year a belt of water ice clouds forms near the equator, between 10° S and 30° N, from about Ls 40 to 150.',
      pl: 'Co roku marsjańskiego blisko równika, między 10° S a 30° N, powstaje pas chmur z lodu wodnego, mniej więcej od Ls 40 do 150.'
    },
    refs: ['khayat2023', 'wolff2019', 'marci-maps']
  },
  {
    id: 'season-arsia', kind: 'cloud', start: '', season: [220, 320],
    title: { en: 'Season of the long cloud at Arsia Mons', pl: 'Pora długiej chmury przy Arsia Mons' },
    short: { en: 'Long cloud season', pl: 'Pora długiej chmury' },
    text: {
      en: 'From about Ls 220 to 320 a very long cloud usually forms at this volcano in the mornings. This is the usual season, seen in Mars years 29 to 34, not a sighting on the day shown.',
      pl: 'Mniej więcej od Ls 220 do 320 rano przy tym wulkanie zwykle powstaje bardzo długa chmura. To typowa pora, znana z lat marsjańskich 29 do 34, a nie obserwacja z wyświetlanego dnia.'
    },
    place: { lat: -8.26, lon: -120.09, exact: true, note: { en: 'The volcano Arsia Mons. The cloud stretches far to the west of it.', pl: 'Wulkan Arsia Mons. Chmura ciągnie się daleko na zachód od niego.' } },
    refs: ['hernandez2021']
  }
];

export const eventById = (id: string): MarsEvent | undefined => EVENTS.find(e => e.id === id);
