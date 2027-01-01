/**
 * Text of the introduction's subpages ("How we made it"), in both languages. What is also said elsewhere is taken
 * from science.ts, so an edit there flows through. The method is the one of the scripts named on each page:
 * change a threshold there and change it here. Citation tokens as in science.ts.
 */
import { HowId } from './how-pages';
import { TW_EXAMPLE } from './how-pages-figures';
import {
  GAP_MODES,
  INSTRUMENT_NOTES,
  InstrumentId,
  InstrumentNote,
  LAYERS,
  PIPELINE,
  PRODUCT_NOTES,
  QUALITY,
  T
} from './science';

const t = (en: string, pl: string): T => ({ en, pl });

export interface HowStep {
  title?: T;
  text?: T;
  figure?: HowFigure;
}

export type HowFigure = 'geometry' | 'tw-cut' | 'tw-glow' | 'tw-outline' | 'tw-profile' | 'orbit';

export type HowBlock =
  | { kind: 'h'; text: T }
  | { kind: 'p'; text: T }
  | { kind: 'steps'; steps: HowStep[] }
  | { kind: 'figure'; figure: HowFigure }
  | { kind: 'table'; caption?: T; head: T[]; rows: T[][] }
  | { kind: 'defs'; items: { name: T; text: T }[] }
  | { kind: 'instruments'; notes: InstrumentNote[] }
  | { kind: 'products'; notes: { name: T; steps: T[]; limitation: T }[] }
  | { kind: 'layers'; layers: typeof LAYERS }
  | { kind: 'gapModes'; modes: typeof GAP_MODES };

export interface HowPage {
  /** The short answer under the title. */
  answer: T;
  method: HowBlock[];
  /** "Numbers used": [what, value]. */
  numbers?: { caption: T; rows: [T, T][] };
  /** What it cannot tell. */
  limits: T[];
  /** Links to the map, in the app's link format (without '#'). */
  map: { label: T; hash: string }[];
  /** Paths in the repository. */
  code: string[];
}

/** Chrome of a subpage. */
export const HOW_UI = {
  back: t('Introduction', 'Wstęp'),
  method: t('How it is done', 'Jak to powstaje'),
  numbers: t('Numbers used', 'Użyte liczby'),
  quantity: t('What', 'Co'),
  value: t('Value', 'Wartość'),
  limits: t('What it cannot tell', 'Czego z tego nie wiadomo'),
  map: t('See it on the map', 'Zobacz na mapie'),
  sources: t('Sources cited on this page', 'Źródła cytowane na tej stronie'),
  sourcesNote: t('The numbers are those of the full reference list.', 'Numery są takie jak na pełnej liście źródeł.'),
  code: t('The code', 'Kod'),
  previous: t('Previous', 'Poprzednia'),
  next: t('Next', 'Następna'),
  pages: t('Pages on how we made it', 'Strony o tym, jak to zrobiliśmy'),
  loading: t('Loading the page…', 'Wczytywanie strony…'),
  figure: t('Figure', 'Rysunek'),
  steps: t('Processing steps', 'Kroki przetwarzania'),
  measures: t('Measures', 'Co mierzy'),
  limitation: t('Main limitation', 'Główne ograniczenie'),
  references: t('References', 'Źródła'),
  archive: t('Data archive', 'Archiwum danych'),
  layer: t('Layer', 'Warstwa'),
  shownAs: t('Shown as', 'Pokazana jako'),
  from: t('From', 'Z danych'),
  reading: t('How to read it', 'Jak ją czytać'),
  mode: t('Mode', 'Tryb'),
  fills: t('Empty cells take', 'Puste komórki dostają'),
  effect: t('Effect', 'Skutek'),
  layers: t('Layers', 'Warstwy'),
  marked: t('Marking', 'Oznaczenie')
};

/** Link settings a map opens with today (mars-state DEFAULT_START), so a link does not fall back to old defaults. */
const look = 'v=globe&c=ice&b=contrast';
const note = (id: InstrumentId): InstrumentNote => INSTRUMENT_NOTES.find(n => n.id === id)!;
const product = (en: string) => PRODUCT_NOTES.find(p => p.name.en.startsWith(en))!;
const shapes = product('Cloud shapes');
/** The steps of the shapes note that are about the twilight list (the others are about disks and waves). */
const isTwilight = (s: T) => /^(Twilight|Their height)/.test(s.en);

// ---------------------------------------------------------------- maps
const maps: HowPage = {
  answer: t(
    'Each instrument’s files are turned into one value per cell of a common grid, one map per day. What that value measures depends on the instrument, so compare patterns between datasets, not values.',
    'Pliki każdego instrumentu są przeliczane na jedną wartość w każdej komórce wspólnej siatki, jedną mapę na dzień. Co ta wartość mierzy, zależy od instrumentu, więc między zbiorami należy porównywać wzorce, a nie wartości.'
  ),
  method: [
    // The seasonal-mean line was written for the introduction: "the view behind this page" is not true here
    { kind: 'steps', steps: [PIPELINE[0], PIPELINE[1], PIPELINE[2], PIPELINE[4]].map(({ en, pl }) => ({ text: { en: en.replace(' (the view behind this page)', ''), pl: pl.replace(' (widok w tle tej strony)', '') } })) },
    { kind: 'h', text: t('A relative index, by example', 'Wskaźnik względny na przykładzie') },
    {
      kind: 'p',
      text: t(
        'EXI and IUVS do not give an amount of ice here. A pixel is divided by what the surface would typically look like under the same lighting and viewing angles. A pixel 1.3 times as bright as that gets the value 1.3; one like the typical surface gets 1. The map shows how far the value stands above 1.',
        'EXI i IUVS nie dają tu ilości lodu. Jasność piksela dzieli się przez to, jak zwykle wyglądałaby powierzchnia przy tych samych kątach oświetlenia i patrzenia. Piksel 1,3 razy jaśniejszy dostaje wartość 1,3; taki jak typowa powierzchnia dostaje 1. Mapa pokazuje, o ile wartość przekracza 1.'
      )
    },
    { kind: 'h', text: t('Instrument by instrument', 'Instrument po instrumencie') },
    { kind: 'instruments', notes: [note('marci'), note('exi'), note('iuvs'), { ...note('mcs'), steps: note('mcs').steps.slice(0, 3) }, note('tes'), note('moc')] },
    { kind: 'h', text: t('Combined products and pictures', 'Produkty łączone i obrazy') },
    { kind: 'products', notes: [product('IUVS UV colour'), product('Mix UV'), product('Merged')] },
    { kind: 'h', text: t('Layers', 'Warstwy') },
    { kind: 'layers', layers: LAYERS.filter(l => l.id !== 'daynight') }
  ],
  numbers: {
    caption: t('Settings of the processing, chosen by us. They are not measurements and carry no uncertainty.', 'Ustawienia przetwarzania, wybrane przez nas. To nie pomiary i nie mają niepewności.'),
    rows: [
      [t('Grid of numeric maps', 'Siatka map liczbowych'), t('720 × 360 cells of 0.5°', '720 × 360 komórek po 0,5°')],
      [t('MARCI', 'MARCI'), t('4 × 4 source pixels per cell; at least a quarter of them valid', '4 × 4 piksele źródłowe na komórkę; co najmniej ćwierć z danymi')],
      [t('EXI pixels used', 'Używane piksele EXI'), t('incidence < 75°, emission < 68°; median in 10 × 10 bins of the two angles', 'kąt padania < 75°, emisji < 68°; mediana w 10 × 10 przedziałach obu kątów')],
      [t('IUVS pixels used', 'Używane piksele IUVS'), t('280–315 nm; solar zenith angle < 72°, emission < 66°', '280–315 nm; kąt zenitalny Słońca < 72°, emisji < 66°')],
      [t('MCS footprint', 'Ślad MCS'), t('Gaussian of 1.6°; daytime is 09:00–19:00 local time', 'jądro Gaussa 1,6°; dzień to 09:00–19:00 czasu lokalnego')],
      [t('TES footprint', 'Ślad TES'), t('retrievals within 1.5°, uncertainty at most 0.1', 'obserwacje w promieniu 1,5°, niepewność najwyżej 0,1')],
      [t('CO₂ condition index', 'Wskaźnik warunków CO₂'), t('(3 K − smallest T − T_frost) / 6 K, clipped to 0–1; T_frost = 3182.48 / (23.3494 − ln(p / 100 Pa)) K [@james1992]', '(3 K − najmniejsze T − T_szronu) / 6 K, obcięte do 0–1; T_szronu = 3182,48 / (23,3494 − ln(p / 100 Pa)) K [@james1992]')],
      [t('Mix UV weights', 'Wagi w Mix UV'), t('EXI 0.65, IUVS 0.35', 'EXI 0,65, IUVS 0,35')]
    ]
  },
  limits: [
    t('A UV index is not an optical depth. Zero is the typical brightness of that image or day, so a thin haze over the whole disk does not show.', 'Wskaźnik UV to nie grubość optyczna. Zero to typowa jasność danego zdjęcia lub dnia, więc cienkiej mgły na całej tarczy nie widać.'),
    t('Frost and polar caps are bright in the ultraviolet and can look like cloud.', 'Szron i czapy polarne są jasne w ultrafiolecie i mogą wyglądać jak chmury.'),
    t('A daily map mixes observations made at different times of day.', 'Mapa dzienna łączy obserwacje z różnych pór doby.'),
    t('The UV indices have not been calibrated against a retrieval of ice optical depth, and no uncertainty is given for them.', 'Wskaźników UV nie skalibrowano względem wyznaczanej grubości optycznej lodu i nie podajemy dla nich niepewności.')
  ],
  map: [
    { label: t('13 November 2025, EXI and IUVS, nothing filled', '13 listopada 2025, EXI i IUVS, bez wypełniania'), hash: `d=mix-uv-2025&t=2025-11-13&s=h2o&g=raw&${look}` },
    { label: t('The same day from MCS', 'Ten sam dzień z MCS'), hash: `d=mcs-2025&t=2025-11-13&s=h2o&g=raw&${look}` },
    { label: t('5 July 2021 from MARCI', '5 lipca 2021 z MARCI'), hash: `d=marci-my36&t=2021-07-05&s=h2o&g=raw&${look}` }
  ],
  code: ['scripts/fetch-marci-clouds.mjs', 'scripts/fetch-exi.mjs', 'scripts/fetch-iuvs.mjs', 'scripts/fetch-mcs.mjs', 'scripts/fetch-tes.mjs', 'scripts/fetch-iuvs-color.mjs', 'scripts/fetch-moc.mjs', 'scripts/build-datasets.mjs']
};

// ---------------------------------------------------------------- twilight
const ex = TW_EXAMPLE;
const twilight: HowPage = {
  answer: t(
    'We do not take these clouds from a published cloud product. We compute them from MAVEN/IUVS radiances: sunlight scattered back from beyond the day–night line, where the ground is already dark, that stands apart from the ordinary twilight glow.',
    'Nie bierzemy tych chmur z żadnego opublikowanego produktu chmurowego. Wyznaczamy je sami z radiancji MAVEN/IUVS: to światło słoneczne rozproszone zza granicy dnia i nocy, gdzie grunt jest już ciemny, które odcina się od zwykłej poświaty zmierzchowej.'
  ),
  method: [
    { kind: 'h', text: t('Why a cloud can shine over dark ground', 'Dlaczego chmura może świecić nad ciemnym gruntem') },
    {
      kind: 'p',
      text: t(
        'Past the day–night line the Sun is below the horizon for someone on the ground, but not yet for something high above. At solar zenith angle z (90° is sunrise or sunset) the planet’s shadow reaches up to h = R (1 / cos(z − 90°) − 1), with R = 3389.5 km the radius of Mars. That is 19 km at z = 96°, 52 km at 100° and 104 km at 104°. Only what lies above the shadow is lit. During the Mars Year 34 dust storm IUVS saw long bands lit in this way past the evening terminator [@connour2020].',
        'Za granicą dnia i nocy Słońce jest pod horyzontem dla kogoś na gruncie, ale jeszcze nie dla czegoś wysoko nad nim. Przy kącie zenitalnym Słońca z (90° to wschód lub zachód) cień planety sięga do h = R (1 / cos(z − 90°) − 1), gdzie R = 3389,5 km to promień Marsa. To 19 km przy z = 96°, 52 km przy 100° i 104 km przy 104°. Oświetlone jest tylko to, co wystaje ponad cień. Podczas burzy pyłowej w 34. roku marsjańskim IUVS widział tak oświetlone długie pasy za wieczornym terminatorem [@connour2020].'
      )
    },
    { kind: 'figure', figure: 'geometry' },
    { kind: 'h', text: t('Where the data come from', 'Skąd pochodzą dane') },
    {
      kind: 'p',
      text: t(
        'The Imaging Ultraviolet Spectrograph on MAVEN scans the disk from near the top of the orbit (apoapse) [@jakosky2015,@mcclintock2015]. We use the calibrated level 1B mid-ultraviolet scans from the NASA Planetary Data System [@iuvs-l1b]: radiance in kilorayleighs (kR) for every pixel, with its latitude, longitude, solar zenith angle and viewing angle. The catalogue covers 1 October – 5 December 2025, without 5–6 November, for which the archive has no such scans. We downloaded two orbits a day for the daily maps and searched only those: 126 orbits. The spacecraft flew six or seven a day.',
        'Spektrograf ultrafioletowy IUVS na sondzie MAVEN skanuje tarczę z okolic najwyższego punktu orbity (apocentrum) [@jakosky2015,@mcclintock2015]. Używamy skalibrowanych skanów w średnim ultrafiolecie, poziom 1B, z NASA Planetary Data System [@iuvs-l1b]: radiancji w kilorayleighach (kR) w każdym pikselu, z jego szerokością, długością, kątem zenitalnym Słońca i kątem patrzenia. Katalog obejmuje 1 października – 5 grudnia 2025 r., bez 5–6 listopada, dla których archiwum takich skanów nie ma. Na potrzeby map dziennych pobraliśmy po dwie orbity na dzień i tylko je przeszukaliśmy: 126 orbit. Sonda wykonywała sześć do siedmiu orbit dziennie.'
      )
    },
    { kind: 'h', text: t('Step by step, with one example: orbit 24917, 1 December 2025', 'Krok po kroku, na przykładzie orbity 24917 z 1 grudnia 2025') },
    {
      kind: 'steps',
      steps: [
        {
          title: t('Keep the terminator', 'Zostawiamy okolice terminatora'),
          text: t(
            'Every pixel on the disk with a solar zenith angle above 78° is kept. Its brightness is the mean radiance from 295 to 312 nm, where scattered sunlight is brightest and neither the nightglow nor the auroral bands reach.',
            'Zostają wszystkie piksele tarczy o kącie zenitalnym Słońca powyżej 78°. Ich jasność to średnia radiancja od 295 do 312 nm, gdzie rozproszone światło słoneczne jest najjaśniejsze i nie sięgają ani poświata nocna, ani pasma zorzowe.'
          )
        },
        {
          title: t('Lay them along the day–night line', 'Układamy je wzdłuż granicy dnia i nocy'),
          text: t(
            'The pixels of one orbit go onto a grid of solar zenith angle (80–120°) against direction around the subsolar point, in cells of 0.4° (about 24 km at the surface). Gaps of a cell or two are closed and the grid is smoothed with a 5 × 3 median. Below: the scan as measured, with the day on the left and the night to the right.',
            'Piksele jednej orbity trafiają na siatkę: kąt zenitalny Słońca (80–120°) i kierunek wokół punktu podsłonecznego, w komórkach po 0,4° (około 24 km na powierzchni). Przerwy na jedną lub dwie komórki są zamykane, a siatka wygładzana medianą 5 × 3. Niżej: skan taki, jak zmierzony; po lewej dzień, w prawo noc.'
          ),
          figure: 'tw-cut'
        },
        {
          title: t('Estimate the twilight glow and take it away', 'Szacujemy poświatę zmierzchową i ją odejmujemy'),
          text: t(
            'The clear atmosphere’s glow should only get fainter away from the day. So in each row the glow at angle z is taken to be the darkest smoothed value between 90.8° and z. What is left is only brightness that rises again towards the night. Under a cloud the estimate stays flat at the value of the darker gap before it.',
            'Poświata czystej atmosfery powinna tylko słabnąć w miarę oddalania się od dnia. Dlatego w każdym wierszu za poświatę przy kącie z przyjmujemy najciemniejszą wygładzoną wartość między 90,8° a z. Zostaje tylko jasność, która znów rośnie w stronę nocy. Pod chmurą oszacowanie pozostaje płaskie, na poziomie ciemniejszej przerwy przed nią.'
          ),
          figure: 'tw-glow'
        },
        {
          title: t('Outline what stands out', 'Obrysowujemy to, co się wyróżnia'),
          text: t(
            'A cell is a candidate if it lies at 96° or further, is brighter than 25 kR, at least 1.35 times the glow, and more than 4σ above it. σ combines 1.5 kR of scatter with 8% of the glow. Touching cells form a candidate if there are at least 20 of them, spanning at least three in each direction.',
            'Komórka jest kandydatem, gdy leży przy kącie 96° lub dalej, jest jaśniejsza niż 25 kR, co najmniej 1,35 razy jaśniejsza od poświaty i o więcej niż 4σ ponad nią. σ łączy 1,5 kR rozrzutu z 8% poświaty. Stykające się komórki tworzą kandydata, gdy jest ich co najmniej 20 i obejmują co najmniej trzy w każdym kierunku.'
          ),
          figure: 'tw-outline'
        },
        {
          title: t('Find the lowest height that could be lit', 'Wyznaczamy najmniejszą oświetloną wysokość'),
          text: t(
            'For each pixel we walk up the line of sight, from where it meets the ground towards the spacecraft, to the first altitude that is outside the shadow. The cloud can be no lower. In this example the ground under the centre of the cloud has the Sun 10.6° below its horizon: straight above it, light would reach down only to 58 km. The instrument looked at 68° from the vertical, towards the day side, and where that line passes 42 km it is already 1.7° closer to the day, enough to be lit. The median over the cloud’s pixels, 42 km, is its lower limit.',
            'Dla każdego piksela idziemy w górę linii widzenia, od miejsca, gdzie trafia w grunt, w stronę sondy, do pierwszej wysokości poza cieniem. Niżej chmura być nie może. W tym przykładzie na gruncie pod środkiem chmury Słońce jest 10,6° pod horyzontem: pionowo nad tym miejscem światło sięgałoby tylko do 58 km. Instrument patrzył pod kątem 68° od pionu, w stronę dnia, i tam, gdzie ta linia przechodzi przez 42 km, jest już o 1,7° bliżej dnia, co wystarcza, by była oświetlona. Mediana po pikselach chmury, 42 km, to jej dolna granica.'
          )
        },
        {
          title: t('Look at every candidate', 'Oglądamy każdego kandydata'),
          text: t(
            'An AI, the same assistant that wrote the detector, looked at every candidate and kept those that look like a discrete cloud separated from the day side by darker sky. Of 16 candidates 7 were accepted; noise streaks, ragged limb and broad variations of the glow were rejected. The list shows 6: one from 16 October is left out as the least distinct. The check was not blind, and no scientist has checked these clouds.',
            'AI, ten sam asystent, który napisał detektor, obejrzała każdego kandydata i zostawiła te, które wyglądają jak odrębna chmura oddzielona od strony dziennej ciemniejszym niebem. Z 16 kandydatów przyjęto 7; smugi szumu, postrzępiony brzeg tarczy i szerokie wahania poświaty odrzucono. Lista pokazuje 6: jedną chmurę z 16 października pominięto jako najmniej wyraźną. Kontrola nie była ślepa i żaden naukowiec tych chmur nie sprawdził.'
          )
        }
      ]
    },
    { kind: 'h', text: t('One line through the cloud', 'Jedna linia przez chmurę') },
    {
      kind: 'p',
      text: t(
        'The row of the grid through the brightest part of the example. The glow was falling, stopped falling, and the measured brightness rose again far above it.',
        'Wiersz siatki przez najjaśniejszą część przykładu. Poświata słabła, przestała słabnąć, a zmierzona jasność znów wzrosła daleko ponad nią.'
      )
    },
    { kind: 'figure', figure: 'tw-profile' },
    {
      kind: 'table',
      caption: t('The example cloud, as listed in the app. No uncertainty is given for any of these values.', 'Przykładowa chmura, tak jak na liście w aplikacji. Dla żadnej z tych wartości nie podajemy niepewności.'),
      head: [t('What', 'Co'), t('Value', 'Wartość')],
      rows: [
        [t('Time of the scan', 'Czas skanu'), t('1 December 2025, 17:11 UTC; about 05:00 local time, before sunrise', '1 grudnia 2025, 17:11 UTC; około 05:00 czasu lokalnego, przed wschodem Słońca')],
        [t('Place on the ground along the line of sight', 'Miejsce na gruncie wzdłuż linii widzenia'), t('44.4° S, 137.4° W', '44,4° S, 137,4° W')],
        [t('Solar zenith angle of its cells', 'Kąt zenitalny Słońca w jej komórkach'), t('96.6–103.8°', '96,6–103,8°')],
        [t('Box around it, along × across the day–night line', 'Prostokąt wokół niej, wzdłuż × w poprzek granicy'), t('791 × 450 km; area of the cells 209,000 km²', '791 × 450 km; pole komórek 209 tys. km²')],
        [t('Median radiance, 295–312 nm', 'Mediana radiancji, 295–312 nm'), t('384 kR', '384 kR')],
        [t('Median ratio to the glow (contrast)', 'Mediana stosunku do poświaty (kontrast)'), t('2.51', '2,51')],
        [t('Share of the radiance taken away as glow', 'Część radiancji odjęta jako poświata'), t('28%', '28%')],
        [t('Lower limit of height, shadow of the solid planet', 'Dolna granica wysokości, cień samej planety'), t('42 km (the limit at the brightest pixel: 43 km; for 90% of pixels it is 56 km or less)', '42 km (granica dla najjaśniejszego piksela: 43 km; dla 90% pikseli wynosi najwyżej 56 km)')],
        [t('Lower limit if the lowest 20 km also block the ultraviolet', 'Dolna granica, gdy najniższe 20 km też zasłania ultrafiolet'), t('57 km', '57 km')],
        [t('Ratio of 205–270 nm to 295–312 nm', 'Stosunek 205–270 nm do 295–312 nm'), t('0.104, as in the sunlit atmosphere (about 0.08–0.12): scattered sunlight', '0,104, jak w oświetlonej atmosferze (około 0,08–0,12): rozproszone światło słoneczne')]
      ]
    },
    { kind: 'h', text: t('What the app shows', 'Co pokazuje aplikacja') },
    { kind: 'steps', steps: shapes.steps.filter(isTwilight).map(text => ({ text })) }
  ],
  numbers: {
    caption: t('Thresholds and formulas of the search, chosen by us. The two of the height are geometry; the screening height of 20 km is an assumption, not measured.', 'Progi i wzory wyszukiwania, wybrane przez nas. Wysokość to geometria; 20 km przesłaniania to założenie, nie pomiar.'),
    rows: [
      [t('Wavelengths', 'Długości fali'), t('295–312 nm', '295–312 nm')],
      [t('Grid cell', 'Komórka siatki'), t('0.4° of solar zenith angle × 0.4° around the subsolar point', '0,4° kąta zenitalnego × 0,4° wokół punktu podsłonecznego')],
      [t('Glow', 'Poświata'), t('b(z) = lowest smoothed radiance from 90.8° to z, per row', 'b(z) = najniższa wygładzona radiancja od 90,8° do z, w wierszu')],
      [t('Candidate cell', 'Komórka kandydująca'), t('z ≥ 96°, r > 25 kR, r ≥ 1.35 b, r − b > 4σ', 'z ≥ 96°, r > 25 kR, r ≥ 1,35 b, r − b > 4σ')],
      [t('σ', 'σ'), t('√((1.5 kR)² + (0.08 b)²)', '√((1,5 kR)² + (0,08 b)²)')],
      [t('Candidate', 'Kandydat'), t('≥ 20 touching cells, ≥ 3 in each direction', '≥ 20 stykających się komórek, ≥ 3 w każdym kierunku')],
      [t('Shadow', 'Cień'), t('of a sphere of 3389.5 km (geometric) or 3409.5 km (screened)', 'kuli o promieniu 3389,5 km (geometryczny) lub 3409,5 km (z przesłanianiem)')],
      [t('Outline in the app', 'Obrys w aplikacji'), t('ellipse from the box of the cells, 15% wider', 'elipsa z prostokąta komórek, o 15% szersza')]
    ]
  },
  limits: [
    t('Water ice, CO₂ ice and dust cannot be told apart with these wavelengths. A listed “cloud” could be a detached layer of dust.', 'Lodu wodnego, lodu CO₂ i pyłu nie da się w tych długościach fali rozróżnić. „Chmura” z listy może być oddzieloną warstwą pyłu.'),
    t('The heights are lower limits from geometry, not measured heights. The true height can be much greater.', 'Wysokości to dolne granice z geometrii, a nie pomiary. Prawdziwa wysokość może być znacznie większa.'),
    t('Positions and outlines are where the line of sight meets the ground. A cloud at height h really lies about h × tan(viewing angle) away, towards the spacecraft: here roughly 100 km.', 'Położenia i obrysy to miejsca, gdzie linia widzenia trafia w grunt. Chmura na wysokości h leży w rzeczywistości około h × tg(kąta patrzenia) dalej w stronę sondy: tu mniej więcej 100 km.'),
    t('Only detached features are found. A cloud that joins the bright day side without a darker gap is missed, and coverage beyond 105° is ragged and noisy.', 'Znajdujemy tylko oddzielone struktury. Chmura łącząca się z jasną stroną dzienną bez ciemniejszej przerwy umyka, a pokrycie za 105° jest postrzępione i zaszumione.'),
    t('The list is far from complete. No frequency, season or local-time statistics can be drawn from it.', 'Lista jest daleka od kompletnej. Nie da się z niej wyprowadzić częstości ani statystyk sezonu czy pory dnia.'),
    t('There is no independent list to compare with, so how many clouds are missed and how many listed ones are wrong is not known.', 'Nie ma niezależnej listy do porównania, więc nie wiadomo, ile chmur pominięto ani ile pozycji na liście jest błędnych.')
  ],
  map: [
    { label: t('1 December 2025: the example', '1 grudnia 2025: przykład'), hash: `d=iuvs-2025&t=2025-12-01&s=h2o&g=raw&sh=1&${look}` },
    { label: t('2 December 2025: four patches', '2 grudnia 2025: cztery płaty'), hash: `d=iuvs-2025&t=2025-12-02&s=h2o&g=raw&sh=1&${look}` },
    { label: t('3 December 2025: a long band', '3 grudnia 2025: długi pas'), hash: `d=iuvs-2025&t=2025-12-03&s=h2o&g=raw&sh=1&${look}` }
  ],
  code: ['scripts/build-twilight.mjs', 'scripts/build-how-figures.mjs', 'scripts/fetch-iuvs.mjs']
};

// ---------------------------------------------------------------- Mars Express photos
const vmc = product('Mars Express VMC');
const photos: HowPage = {
  answer: t(
    'Colour photographs from the Visual Monitoring Camera on Mars Express [@vmc-psa], laid onto the map so they can be compared with the cloud maps of the same days. They are pictures: nothing is measured from them.',
    'Kolorowe zdjęcia z kamery Visual Monitoring Camera na Mars Express [@vmc-psa], nałożone na mapę, by można je porównać z mapami chmur z tych samych dni. To obrazy: niczego z nich nie mierzymy.'
  ),
  method: [
    { kind: 'steps', steps: vmc.steps.map(text => ({ text })) },
    {
      kind: 'p',
      text: t(
        'The labels of the archive give no pointing. Before we used the SPICE kernels, we worked out where each picture lies from the planet’s edge and from surface markings in the picture itself.',
        'Etykiety archiwum nie podają kierunku patrzenia kamery. Zanim użyliśmy jąder SPICE, położenie każdego zdjęcia wyznaczaliśmy z krawędzi planety i ze szczegółów powierzchni na samym zdjęciu.'
      )
    }
  ],
  numbers: {
    caption: t('Settings of the processing, and the offsets we measured on the placed pictures.', 'Ustawienia przetwarzania oraz przesunięcia zmierzone na ułożonych zdjęciach.'),
    rows: [
      [t('Pictures used', 'Użyte zdjęcia'), t('24 on 19 days, 6 November – 5 December 2025', '24 z 19 dni, 6 listopada – 5 grudnia 2025')],
      [t('Mounting correction', 'Poprawka mocowania kamery'), t('about 1°, one value for all pictures', 'około 1°, jedna wartość dla wszystkich zdjęć')],
      [t('Time of the picture', 'Czas zdjęcia'), t('10 s before the label time', '10 s przed czasem z etykiety')],
      [t('Map grid', 'Siatka mapy'), t('8 cells per degree, one interpolation', '8 komórek na stopień, jedna interpolacja')],
      [t('One camera pixel', 'Jeden piksel kamery'), t('about 11 km at the centre of the disc; 6.6 km on 29 November', 'około 11 km w środku tarczy; 6,6 km 29 listopada')],
      [t('Median offset from surface markings', 'Mediana przesunięcia względem szczegółów powierzchni'), t('about 13 km over 22 pictures; 61 km on 26 November', 'około 13 km dla 22 zdjęć; 61 km 26 listopada')],
      [t('Two thin crescents', 'Dwa wąskie sierpy'), t('checked only against the planet’s edge', 'sprawdzone tylko względem krawędzi planety')]
    ]
  },
  limits: [vmc.limitation],
  map: [
    { label: t('The photos as a dataset, 13 November 2025', 'Zdjęcia jako zbiór, 13 listopada 2025'), hash: `d=vmc-2025&t=2025-11-13&s=h2o&g=raw&${look}` },
    { label: t('A photo over the cloud map of that day', 'Zdjęcie na mapie chmur z tego dnia'), hash: `d=mix-uv-2025&t=2025-11-13&s=h2o&g=raw&ph=1&${look}` }
  ],
  code: ['scripts/fetch-vmc.mjs', 'scripts/lib/vmc-spice.py', 'scripts/lib/vmc-calibrate.mjs', 'scripts/lib/vmc-check.mjs', 'scripts/build-vmc-imagery.mjs']
};

// ---------------------------------------------------------------- shapes
const shapesPage: HowPage = {
  answer: t(
    'Code of ours looks for two forms of Cloudspotting on Mars: Shapes [@cloudspotting-shapes]: disk clouds and fields of gravity waves. These are automatic detections, not the volunteers’ marks. Twilight clouds are searched for separately.',
    'Nasz kod szuka dwóch form z projektu Cloudspotting on Mars: Shapes [@cloudspotting-shapes]: chmur dyskowych i pól fal grawitacyjnych. To wykrycia automatyczne, nie oznaczenia wolontariuszy. Chmury zmierzchowe wyszukujemy osobno.'
  ),
  method: [
    { kind: 'steps', steps: shapes.steps.filter(s => !isTwilight(s)).map(text => ({ text })) },
    { kind: 'h', text: t('What counts as a shape', 'Co uznajemy za kształt') },
    {
      kind: 'defs',
      items: [
        {
          name: t('Disk cloud (MARCI)', 'Chmura dyskowa (MARCI)'),
          text: t(
            'A connected patch of raised optical depth, measured as an ellipse: 150–900 km across, no more than twice as long as wide, brighter than the ring around it, with no side of the ring nearly as bright. A patch cut by a gap in the swaths is dropped. Fixed features of the surface are first removed with a template made in a season with few clouds.',
            'Spójny obszar podwyższonej grubości optycznej, mierzony jako elipsa: 150–900 km średnicy, najwyżej dwa razy dłuższy niż szerszy, jaśniejszy od otaczającego pierścienia, bez strony pierścienia niemal równie jasnej. Obszar przecięty luką między pasami jest odrzucany. Stałe cechy powierzchni usuwa najpierw szablon z pory roku, w której chmur jest mało.'
          )
        },
        {
          name: t('Gravity waves (MARCI only)', 'Fale grawitacyjne (tylko MARCI)'),
          text: t(
            'Windows of 240 km, every 80 km, are Fourier transformed. One wavelength (18–48 km) and one direction must dominate, and at least three neighbouring windows must agree.',
            'Okna 240 km co 80 km poddaje się transformacji Fouriera. Musi dominować jedna długość fali (18–48 km) i jeden kierunek, a co najmniej trzy sąsiednie okna muszą się zgadzać.'
          )
        },
        {
          name: t('Disk cloud (UV maps)', 'Chmura dyskowa (mapy UV)'),
          text: t(
            'The same rules on the 0.5° IUVS and EXI cloud index, without a surface template: one season is too short to make one.',
            'Te same reguły na wskaźniku zachmurzenia IUVS i EXI w siatce 0,5°, bez szablonu powierzchni: jedna pora roku to za mało, by go zbudować.'
          )
        }
      ]
    }
  ],
  numbers: {
    caption: t('Settings of the detector, chosen by us while looking at its results.', 'Ustawienia detektora, dobrane przez nas przy oglądaniu wyników.'),
    rows: [
      [t('Disk: size', 'Dysk: rozmiar'), t('150–900 km, axis ratio ≤ 2', '150–900 km, stosunek osi ≤ 2')],
      [t('Disk: contrast with the ring (MARCI)', 'Dysk: kontrast z pierścieniem (MARCI)'), t('optical depth ≥ 0.07 and ≥ 35% of the cloud’s own value; ring ≥ 85% observed', 'grubość optyczna ≥ 0,07 i ≥ 35% wartości chmury; pierścień obserwowany w ≥ 85%')],
      [t('Disk: score to keep', 'Dysk: próg oceny'), t('≥ 0.7 (0–1)', '≥ 0,7 (0–1)')],
      [t('Waves', 'Fale'), t('18–48 km wavelength, 240 km windows every 80 km, latitudes 30–62°', 'długość fali 18–48 km, okna 240 km co 80 km, szerokości 30–62°')],
      [t('Occurrence maps', 'Mapy częstości'), t('2° cells, MARCI 2017–2022, at least 10 analysable days', 'komórki 2°, MARCI 2017–2022, co najmniej 10 dni do analizy')]
    ]
  },
  limits: [
    shapes.limitation,
    t('Recall is low: on 20 random MARCI days about as many obvious rounded clouds were missed as were found, by an informal count.', 'Czułość jest niska: na 20 losowych dniach MARCI, według nieformalnego liczenia, pominięto mniej więcej tyle wyraźnych okrągłych chmur, ile znaleziono.'),
    t('The shares of correct detections above have no uncertainty attached and rest on AI judgements.', 'Podane wyżej udziały trafnych wykryć nie mają niepewności i opierają się na ocenach AI.')
  ],
  map: [
    { label: t('Outlines on 5 July 2021 (MARCI)', 'Obrysy 5 lipca 2021 (MARCI)'), hash: `d=marci-my36&t=2021-07-05&s=h2o&g=raw&sh=1&${look}` },
    { label: t('Where disk clouds occur', 'Gdzie występują chmury dyskowe'), hash: `d=marci-my36&t=2021-07-05&s=h2o&g=raw&oc=disk&${look}` }
  ],
  code: ['scripts/build-shapes.mjs', 'scripts/lib/shapes-detect.mjs', 'scripts/lib/shapes-waves.mjs', 'scripts/lib/shapes-uv.mjs']
};

// ---------------------------------------------------------------- heights
const mcs = note('mcs');
const heights: HowPage = {
  answer: t(
    'Heights come from two infrared instruments that look through the atmosphere sideways: MCS, averaged around the planet, and ACS, at single points [@mccleese2007,@acs-data]. Twilight clouds get only a lower limit, from the geometry of sunlight.',
    'Wysokości pochodzą z dwóch instrumentów podczerwonych, które patrzą przez atmosferę z boku: MCS, uśrednianego wokół planety, i ACS, w pojedynczych punktach [@mccleese2007,@acs-data]. Chmury zmierzchowe mają tylko dolną granicę, z geometrii światła słonecznego.'
  ),
  method: [
    { kind: 'h', text: t('MCS: the Cloud heights view', 'MCS: widok „Wysokość chmur”') },
    {
      kind: 'steps',
      steps: [
        {
          text: t(
            'We start from the instrument team’s retrieved profiles: temperature, dust and water-ice opacity at each level, with their uncertainties [@mcs-ddr,@kleinbohl2009]. We retrieve nothing ourselves.',
            'Zaczynamy od profili wyznaczonych przez zespół instrumentu: temperatury oraz nieprzezroczystości pyłu i lodu wodnego na każdym poziomie, z niepewnościami [@mcs-ddr,@kleinbohl2009]. Sami niczego z widm nie wyznaczamy.'
          )
        },
        { text: mcs.steps[3] },
        {
          text: t(
            'A bin needs at least 3 values. Ice and dust are the mean of them (negative retrievals are kept, so the mean is not biased); temperature and the margin above the CO₂ frost point are the median.',
            'Przedział potrzebuje co najmniej 3 wartości. Lód i pył to ich średnia (ujemne wyniki zostają, by średnia nie była zawyżona); temperatura i zapas nad punktem szronu CO₂ to mediana.'
          )
        },
        {
          text: t(
            'The ± of a bin is the root mean square of the uncertainties of the values in it: the typical uncertainty of one retrieval. It is not divided by the square root of their number, because neighbouring retrievals share systematic errors.',
            '± przedziału to średnia kwadratowa niepewności wartości, które się w nim znalazły: typowa niepewność jednego wyznaczenia. Nie dzielimy jej przez pierwiastek z liczby wartości, bo sąsiednie wyznaczenia mają wspólne błędy systematyczne.'
          )
        }
      ]
    },
    { kind: 'h', text: t('ACS: single profiles', 'ACS: pojedyncze profile') },
    { kind: 'instruments', notes: [note('acs')] }
  ],
  numbers: {
    caption: t('Binning chosen by us; the wavelengths are the source’s.', 'Podział na przedziały jest nasz; długości fali pochodzą ze źródła.'),
    rows: [
      [t('MCS bins', 'Przedziały MCS'), t('3° of latitude × 2 km of height, 0–90 km above the local surface', '3° szerokości × 2 km wysokości, 0–90 km nad lokalną powierzchnią')],
      [t('Ice and dust opacity', 'Nieprzezroczystość lodu i pyłu'), t('per km, at 11.9 µm and 21.6 µm', 'na km, przy 11,9 µm i 21,6 µm')],
      [t('Day and night', 'Dzień i noc'), t('09:00–19:00 local time, and all other times', '09:00–19:00 czasu lokalnego i pozostałe pory')],
      [t('ACS extinction', 'Ekstynkcja ACS'), t('at 3.2 µm, with the uncertainties of the source', 'przy 3,2 µm, z niepewnościami źródła')]
    ]
  },
  limits: [
    t('An MCS profile averages a few hundred km along its line of sight, and the view averages all longitudes. It shows typical layering, not a single cloud.', 'Profil MCS uśrednia kilkaset km wzdłuż linii widzenia, a widok uśrednia wszystkie długości geograficzne. Pokazuje typowe uwarstwienie, a nie pojedynczą chmurę.'),
    t('Heights are above the ground below each profile, not above a common reference level.', 'Wysokości liczone są od gruntu pod każdym profilem, a nie od wspólnego poziomu odniesienia.'),
    note('acs').limitation
  ],
  map: [
    { label: t('Cloud heights, 13 November 2025', 'Wysokość chmur, 13 listopada 2025'), hash: 'd=mcs-2025&t=2025-11-13&v=heights&s=h2o&g=raw&c=ice&b=contrast' },
    { label: t('The ACS profiles', 'Profile ACS'), hash: `d=acs-2025&s=h2o&g=raw&ac=1&${look}` }
  ],
  code: ['scripts/fetch-mcs-profiles.mjs', 'scripts/fetch-mcs.mjs', 'scripts/fetch-acs.mjs']
};

// ---------------------------------------------------------------- wind
const wind: HowPage = {
  answer: t(
    'The wind streaks are a model, not a measurement of the day on screen: OpenMARS winds for the same season in Mars Year 33, which is 2016 [@openmars,@openmars-data].',
    'Smugi wiatru to model, a nie pomiar z pokazywanego dnia: wiatry OpenMARS dla tej samej pory roku w 33. roku marsjańskim, czyli w 2016 r. [@openmars,@openmars-data].'
  ),
  method: [
    {
      kind: 'steps',
      steps: [
        ...PIPELINE.filter(p => p.wind).map(text => ({ text: text as T })),
        {
          text: t(
            'For each shown day the sol of Mars Year 33 closest in solar longitude is taken, and its twelve two-hourly outputs are averaged. No public reanalysis reaches 2025. Mars Year 33 has Mars Climate Sounder data throughout this season and no large dust storm in it.',
            'Dla każdego pokazywanego dnia bierzemy sol 33. roku marsjańskiego najbliższy pod względem długości Słońca i uśredniamy jego dwanaście wyników co dwie godziny. Żadna publiczna reanaliza nie sięga 2025 r. W 33. roku marsjańskim dane Mars Climate Sounder obejmują całą tę porę i nie było w niej dużej burzy pyłowej.'
          )
        },
        {
          text: t(
            'Two heights are kept: the lowest model level, about 5 m above the ground, and 25 km above the local ground, found from the model’s temperatures by the hypsometric equation.',
            'Zostają dwie wysokości: najniższy poziom modelu, około 5 m nad gruntem, oraz 25 km nad lokalnym gruntem, wyznaczone z temperatur modelu równaniem hipsometrycznym.'
          )
        },
        {
          text: t(
            'The model’s 5° grid is resampled to 3°. The streaks follow this field; their movement is sped up.',
            'Siatkę modelu 5° przeliczamy na 3°. Smugi płyną zgodnie z tym polem; ich ruch jest przyspieszony.'
          )
        }
      ]
    }
  ],
  numbers: {
    caption: t('How different another year is: the same sols of Mars Year 29 compared with Mars Year 33 (Ls 167–183, area weighted). This is not an error bar of the model; none is given.', 'Jak bardzo różni się inny rok: te same sole 29. roku marsjańskiego wobec 33. (Ls 167–183, z wagami powierzchni). To nie jest niepewność modelu; takiej nie podajemy.'),
    rows: [
      [t('Near the ground: median difference', 'Przy gruncie: mediana różnicy'), t('2.3 m/s (median speed 3.4 m/s); direction within 45° over 67% of the planet', '2,3 m/s (mediana prędkości 3,4 m/s); kierunek w granicach 45° na 67% planety')],
      [t('At 25 km: median difference', 'Na 25 km: mediana różnicy'), t('19.8 m/s (median speed 28.3 m/s); direction within 45° over 69% of the planet', '19,8 m/s (mediana prędkości 28,3 m/s); kierunek w granicach 45° na 69% planety')]
    ]
  },
  limits: [
    t('Weather differs between years. These streaks say nothing about the wind on the shown day.', 'Pogoda różni się między latami. Smugi nie mówią nic o wietrze w pokazywanym dniu.'),
    t('The value is a mean over a Martian day. At a given hour the wind can be much stronger and blow another way.', 'To średnia z doby marsjańskiej. O danej godzinie wiatr może być znacznie silniejszy i wiać w inną stronę.')
  ],
  map: [{ label: t('Wind at cloud level, 13 November 2025', 'Wiatr na poziomie chmur, 13 listopada 2025'), hash: `d=mix-uv-2025&t=2025-11-13&s=h2o&g=raw&wnd=cld&${look}` }],
  code: ['scripts/fetch-openmars-wind.mjs']
};

// ---------------------------------------------------------------- gaps and uncertainty
const gaps: HowPage = {
  answer: t(
    'On most days the orbiters see only part of the planet. The map can leave the rest empty or fill it with estimates, and marks which is which. It opens in the Model mode, so look for the stipple: stippled places were not observed that day.',
    'W większość dni sondy widzą tylko część planety. Mapa może zostawić resztę pustą albo wypełnić ją oszacowaniami i oznacza, co jest czym. Otwiera się w trybie „Model”, więc zwracaj uwagę na kropkowanie: miejsc kropkowanych tego dnia nie obserwowano.'
  ),
  method: [
    { kind: 'h', text: t('Measured, derived, estimated', 'Zmierzone, wyznaczone, oszacowane') },
    { kind: 'defs', items: QUALITY },
    { kind: 'h', text: t('Gap filling', 'Wypełnianie luk') },
    {
      kind: 'p',
      text: t(
        'Gaps between orbits can be left empty or filled in one of four ways. Filled values are marked as estimates. The exceptions are the 1–2 cell seams between IUVS scans and, in the UV colour pictures, gaps of up to about 3.5°: both are mended during processing and shown as observed.',
        'Luki między orbitami można zostawić puste albo wypełnić na jeden z czterech sposobów. Wypełnione wartości są oznaczone jako oszacowania. Wyjątkiem są szwy o szerokości 1–2 komórek między skanami IUVS oraz, w obrazach w barwach UV, luki do około 3,5°: jedne i drugie są uzupełniane przy przetwarzaniu i pokazywane jako zaobserwowane.'
      )
    },
    { kind: 'gapModes', modes: GAP_MODES },
    { kind: 'h', text: t('Uncertainty, source by source', 'Niepewność, źródło po źródle') },
    {
      kind: 'table',
      caption: t('What the app can say when you tap a place.', 'Co aplikacja może powiedzieć po dotknięciu miejsca.'),
      head: [t('Source', 'Źródło'), t('Uncertainty', 'Niepewność')],
      rows: [
        [t('MRO MCS columns and profiles', 'Kolumny i profile MRO MCS'), t('The typical uncertainty of one retrieval there, from the source’s own values; not reduced for averaging.', 'Typowa niepewność jednego wyznaczenia w tym miejscu, z wartości podanych przez źródło; nie zmniejszana z tytułu uśredniania.')],
        [t('MGS TES', 'MGS TES'), t('The same, from the archive’s estimate for each retrieval.', 'Tak samo, z oszacowania archiwum dla każdej obserwacji.')],
        [t('TGO ACS', 'TGO ACS'), t('The uncertainties of the source, point by point.', 'Niepewności podane przez źródło, punkt po punkcie.')],
        [t('MRO MARCI', 'MRO MARCI'), t('No value per pixel. The app quotes a typical ±0.03 for the method [@wolff2019].', 'Brak wartości dla pikseli. Aplikacja podaje typowe dla metody ±0,03 [@wolff2019].')],
        [t('EXI, IUVS and combined indices', 'EXI, IUVS i wskaźniki łączone'), t('None is given: a relative index.', 'Nie podajemy: to wskaźnik względny.')],
        [t('CO₂ condition index', 'Wskaźnik warunków CO₂'), t('None is given.', 'Nie podajemy.')],
        [t('Filled values, pictures, wind model', 'Wartości wypełnione, obrazy, model wiatru'), t('None is given.', 'Nie podajemy.')],
        [t('Twilight cloud heights', 'Wysokości chmur zmierzchowych'), t('Lower limits; no uncertainty is given.', 'Dolne granice; niepewności nie podajemy.')]
      ]
    }
  ],
  numbers: {
    caption: t('Settings of the gap filling, chosen by us.', 'Ustawienia wypełniania, wybrane przez nas.'),
    rows: [
      [t('Recent', 'Ostatnie'), t('window of 3, 5 or 7 calendar days', 'okno 3, 5 lub 7 dni kalendarzowych')],
      [t('Typical', 'Typowe'), t('MARCI MY34–36 in bins of 5° of Ls', 'MARCI MY34–36 w przedziałach po 5° Ls')],
      [t('Model', 'Model'), t('ratio of observed to typical over ±4 rows of 0.5°, used where at least 40 cells were seen, kept within 0.3–3', 'stosunek obserwacji do klimatologii z ±4 wierszy po 0,5°, gdy widziano co najmniej 40 komórek, ograniczony do 0,3–3')]
    ]
  },
  limits: [
    t('An estimate can be far from what the sky did that day. None of the four ways has been tested against data held back, and no error is given for filled values.', 'Oszacowanie może być dalekie od tego, co działo się tego dnia. Żadnego z czterech sposobów nie sprawdzono na odłożonych danych i dla wartości wypełnionych nie podajemy błędu.'),
    t('A quoted ± is about one retrieval of the instrument. It does not include how much the sky changed during the day.', 'Podane ± dotyczy jednego wyznaczenia instrumentu. Nie obejmuje tego, jak bardzo niebo zmieniło się w ciągu dnia.')
  ],
  map: [
    { label: t('13 November 2025, only what was observed', '13 listopada 2025, tylko to, co zaobserwowano'), hash: `d=mix-uv-2025&t=2025-11-13&s=h2o&g=raw&${look}` },
    { label: t('The same day in Model mode', 'Ten sam dzień w trybie „Model”'), hash: `d=mix-uv-2025&t=2025-11-13&s=h2o&g=E&${look}` }
  ],
  code: ['src/app/core/utils/compose.ts', 'src/app/core/utils/readout.ts', 'scripts/build-datasets.mjs']
};

// ---------------------------------------------------------------- seasons, dates, day-night line
const daynight = LAYERS.find(l => l.id === 'daynight')!;
const time: HowPage = {
  answer: t(
    'Dates are Earth days in UTC. The season is the solar longitude Ls, computed from the date. The day–night line is computed for the moment a photo or a scan was taken.',
    'Daty to doby ziemskie w UTC. Pora roku to długość Słońca Ls, obliczana z daty. Linię dnia i nocy liczymy dla chwili, w której powstało zdjęcie lub skan.'
  ),
  method: [
    { kind: 'h', text: t('Mars dates', 'Daty marsjańskie') },
    {
      kind: 'p',
      text: t(
        'Ls is the angle of Mars along its orbit, counted from the northern spring equinox. It is computed with the Mars24 algorithm [@allison2000,@mars24]. Mars Years are numbered from 11 April 1955 [@piqueux2015].',
        'Ls to kąt położenia Marsa na orbicie, liczony od północnej równonocy wiosennej. Obliczamy go algorytmem Mars24 [@allison2000,@mars24]. Lata marsjańskie numeruje się od 11 kwietnia 1955 r. [@piqueux2015].'
      )
    },
    { kind: 'figure', figure: 'orbit' },
    { kind: 'h', text: t('Day and night', 'Dzień i noc') },
    {
      kind: 'defs',
      items: [
        { name: t('What is drawn', 'Co jest rysowane'), text: daynight.shown },
        { name: t('How to read it', 'Jak to czytać'), text: daynight.reading },
        {
          name: t('Where the times come from', 'Skąd pochodzą czasy'),
          text: t(
            'IUVS: the first and last time stamp of an orbit’s scan; the line is drawn for the middle. EXI: the time in each image’s header. VMC and ACS: the time of the photo or profile. No time is estimated: a day without the source file has none.',
            'IUVS: pierwszy i ostatni znacznik czasu skanu z orbity; linię rysujemy dla środka. EXI: czas z nagłówka każdego obrazu. VMC i ACS: czas zdjęcia lub profilu. Żadnego czasu nie szacujemy: dzień bez pliku źródłowego go nie ma.'
          )
        }
      ]
    },
    { kind: 'h', text: t('Seasonal baseline', 'Średnia sezonowa') },
    { kind: 'p', text: PIPELINE[3] }
  ],
  numbers: {
    caption: t('Constants of the computation. We give no uncertainty for the computed Ls or times.', 'Stałe obliczeń. Dla obliczonych Ls i czasów nie podajemy niepewności.'),
    rows: [
      [t('Martian solar day (sol)', 'Doba marsjańska (sol)'), t('88 775.244 s', '88 775,244 s')],
      [t('Martian year', 'Rok marsjański'), t('686.9726 Earth days', '686,9726 doby ziemskiej')],
      [t('Day–night line', 'Linia dnia i nocy'), t('solar zenith angle 90°', 'kąt zenitalny Słońca 90°')],
      [t('Seasonal baseline', 'Średnia sezonowa'), t('±15 days around the middle of a 5° Ls window', '±15 dni wokół środka okna 5° Ls')]
    ]
  },
  limits: [
    t('The line is where the centre of the Sun is on the horizon of a smooth sphere. Mountains, dust and the thin light of twilight make the real edge of night broader.', 'Linia to miejsca, gdzie środek Słońca jest na horyzoncie gładkiej kuli. Góry, pył i słabe światło zmierzchu sprawiają, że prawdziwa granica nocy jest szersza.'),
    t('A daily map has no single moment, so no line can be drawn for MARCI, MCS, TES or MOC.', 'Mapa dzienna nie ma jednej chwili, więc dla MARCI, MCS, TES i MOC nie da się narysować linii.')
  ],
  map: [{ label: t('The line during an IUVS scan, 13 November 2025', 'Linia w czasie skanu IUVS, 13 listopada 2025'), hash: `d=iuvs-2025&t=2025-11-13&s=h2o&g=raw&tn=1&${look}` }],
  code: ['src/app/core/utils/mars-clock.ts', 'src/app/core/utils/terminator.ts', 'scripts/build-moments.mjs']
};

export const HOW_PAGES: Record<HowId, HowPage> = { maps, twilight, photos, shapes: shapesPage, heights, wind, gaps, time };
