import { CloudStyle, View } from '../services/mars-state.service';

/**
 * The introduction's story: one part per card. While a card crosses the screen, the live globe behind it
 * shows the card's scene (a day of the MARCI MY36 archive, a colour scale, a view).
 */
export interface StoryScene {
  date: string;
  view: View;
  style: CloudStyle;
}

export interface StoryPart {
  id: string;
  scene: StoryScene;
  kicker: { en: string; pl: string };
  title: { en: string; pl: string };
  text: { en: string[]; pl: string[] };
  /** Short facts shown as a list under the text. */
  points?: { en: [string, string][]; pl: [string, string][] };
  fact?: { value: string; label: { en: string; pl: string } };
}

const APHELION = '2021-07-05';

export const STORY: StoryPart[] = [
  {
    id: 'cover',
    scene: { date: APHELION, view: 'globe', style: 'natural' },
    kicker: { en: 'An atlas of Martian weather', pl: 'Atlas pogody na Marsie' },
    title: { en: 'Clouds on Mars', pl: 'Chmury na Marsie' },
    text: {
      en: [
        'Mars has weather: thin ice clouds that ring the equator every summer, hoods over the poles, plumes on its giant volcanoes and dust that can wrap the planet.',
        'This atlas puts what the spacecraft orbiting Mars see, day by day, onto one globe.'
      ],
      pl: [
        'Mars ma pogodę: cienkie chmury lodowe, które każdego lata opasują równik, kaptury nad biegunami, pióropusze nad gigantycznymi wulkanami i pył, który potrafi otulić całą planetę.',
        'Ten atlas zbiera na jednym globie to, co dzień po dniu widzą sondy krążące wokół Marsa.'
      ]
    }
  },
  {
    id: 'what',
    scene: { date: APHELION, view: 'globe', style: 'natural' },
    kicker: { en: 'What they are', pl: 'Czym są' },
    title: { en: 'Thin clouds of ice crystals', pl: 'Cienkie chmury z kryształków lodu' },
    text: {
      en: [
        'Most Martian clouds are water ice: crystals a few micrometres across, frozen onto specks of dust. They are thin — sunlight passes through almost freely — so they look more like a veil of cirrus than a thunderhead.',
        'On the globe: white is ice cloud, brighter where it is thicker.'
      ],
      pl: [
        'Większość chmur na Marsie to lód wodny: kryształki o średnicy kilku mikrometrów, zamarznięte na drobinach pyłu. Są cienkie — światło przechodzi przez nie prawie swobodnie — więc przypominają raczej welon cirrusów niż chmurę burzową.',
        'Na globie: biel to chmura lodowa, jaśniejsza tam, gdzie grubsza.'
      ]
    },
    fact: { value: 'τ ≈ 0.1–0.5', label: { en: 'typical optical depth of a Martian ice cloud (Earth clouds: τ > 10)', pl: 'typowa grubość optyczna marsjańskiej chmury lodowej (chmury na Ziemi: τ > 10)' } }
  },
  {
    id: 'kinds',
    scene: { date: '2021-08-20', view: 'globe', style: 'natural' },
    kicker: { en: 'Not only water', pl: 'Nie tylko woda' },
    title: { en: 'Dry ice and dust', pl: 'Suchy lód i pył' },
    text: {
      en: [
        'High up (60–100 km) and over the winter poles the air gets cold enough for carbon dioxide itself to freeze — clouds of dry ice, the "arches" found by Cloudspotting on Mars volunteers.',
        'Dust storms are not clouds but suspended rock dust; every few Mars years one grows to cover the whole planet.'
      ],
      pl: [
        'Wysoko (60–100 km) i nad zimowymi biegunami powietrze jest tak zimne, że zamarza sam dwutlenek węgla — chmury z suchego lodu, te „łuki”, które odnajdują wolontariusze Cloudspotting on Mars.',
        'Burze pyłowe to nie chmury, tylko unoszący się pył skalny; co kilka lat marsjańskich jedna rozrasta się na całą planetę.'
      ]
    },
    points: {
      en: [
        ['H₂O ice', 'the common clouds, from all instruments'],
        ['CO₂ ice', 'where the air reaches the frost point (MRO MCS)'],
        ['Dust', 'airborne dust column (MRO MCS)']
      ],
      pl: [
        ['Lód H₂O', 'typowe chmury, ze wszystkich instrumentów'],
        ['Lód CO₂', 'tam, gdzie powietrze osiąga punkt szronu (MRO MCS)'],
        ['Pył', 'kolumna pyłu w atmosferze (MRO MCS)']
      ]
    }
  },
  {
    id: 'seasons',
    scene: { date: '2021-09-25', view: 'globe', style: 'bands' },
    kicker: { en: 'Seasons', pl: 'Pory roku' },
    title: { en: 'A year twice as long', pl: 'Rok dwa razy dłuższy' },
    text: {
      en: [
        'A Mars year lasts 687 Earth days. Its seasons are counted by Ls, the solar longitude: 0° is northern spring, 90° summer, 180° autumn, 270° winter.',
        'Near Ls 70°, when Mars is farthest from the Sun, a belt of cloud rings the equator — the aphelion cloud belt, shown here as a weather map in five bands. The timeline below the map shows both calendars: Mars above the line, Earth below.'
      ],
      pl: [
        'Rok marsjański trwa 687 dni ziemskich. Pory roku liczy się w Ls, długości areocentrycznej Słońca: 0° to wiosna na północy, 90° lato, 180° jesień, 270° zima.',
        'Około Ls 70°, gdy Mars jest najdalej od Słońca, równik opasuje pas chmur — pas afelium, pokazany tu jak mapa pogody w pięciu klasach. Oś czasu pod mapą ma oba kalendarze: Mars nad linią, Ziemia pod nią.'
      ]
    }
  },
  {
    id: 'eyes',
    scene: { date: '2021-11-10', view: 'globe', style: 'viridis' },
    kicker: { en: 'Who is watching', pl: 'Kto patrzy' },
    title: { en: 'Spacecraft in orbit', pl: 'Sondy na orbicie' },
    text: {
      en: [
        'No single spacecraft sees all of Mars at once. Each one sweeps a strip or a disk at its own time of day, so the atlas stitches the days together — and lets you choose how to fill the gaps between orbits.'
      ],
      pl: [
        'Żadna sonda nie widzi całego Marsa naraz. Każda omiata pas lub tarczę o swojej porze dnia, więc atlas zszywa dni — i pozwala wybrać, jak wypełnić luki między orbitami.'
      ]
    },
    points: {
      en: [
        ['MRO MARCI', 'daily global ice-cloud maps, 2006–2022 (archive)'],
        ['Hope EXI', 'UV images of the whole disk, several a day'],
        ['MRO MCS', 'infrared limb sounding: ice, CO₂ conditions, dust'],
        ['MAVEN IUVS', 'UV scans, to the end of the mission in December 2025']
      ],
      pl: [
        ['MRO MARCI', 'dzienne globalne mapy chmur lodowych, 2006–2022 (archiwum)'],
        ['Hope EXI', 'zdjęcia UV całej tarczy, kilka dziennie'],
        ['MRO MCS', 'sondowanie krawędzi w podczerwieni: lód, warunki CO₂, pył'],
        ['MAVEN IUVS', 'skany UV, do końca misji w grudniu 2025']
      ]
    }
  },
  {
    id: 'places',
    scene: { date: APHELION, view: 'arsia', style: 'natural' },
    kicker: { en: 'Where to look', pl: 'Gdzie patrzeć' },
    title: { en: 'Clouds on the volcanoes', pl: 'Chmury nad wulkanami' },
    text: {
      en: [
        'Air forced up the Tharsis volcanoes cools and condenses into clouds almost every afternoon of the aphelion season. Four areas have their own map views — this is Arsia Mons, whose plume can stretch 1,800 km.'
      ],
      pl: [
        'Powietrze wypychane na wulkany Tharsis ochładza się i kondensuje w chmury niemal każdego popołudnia w sezonie afelium. Cztery obszary mają własne widoki mapy — to Arsia Mons, której pióropusz potrafi ciągnąć się na 1800 km.'
      ]
    },
    points: {
      en: [
        ['Arsia Mons', 'regularity and spectacular clouds'],
        ['Alba Patera', 'long, seasonal formations'],
        ['Olympus Mons', 'classic orographic clouds'],
        ['Thaumasia Highlands', 'very long clouds over the highlands']
      ],
      pl: [
        ['Arsia Mons', 'regularność i spektakularne chmury'],
        ['Alba Patera', 'długie, sezonowe formacje'],
        ['Olympus Mons', 'klasyczne chmury orograficzne'],
        ['Thaumasia Highlands', 'bardzo długie chmury nad wyżynami']
      ]
    }
  },
  {
    id: 'use',
    scene: { date: APHELION, view: 'globe', style: 'bands' },
    kicker: { en: 'Using the map', pl: 'Jak korzystać' },
    title: { en: 'Your turn', pl: 'Twoja kolej' },
    text: {
      en: [
        'Play the year with the timeline, switch datasets at the top right, and compare two of them side by side. Click a rover for its latest photos, or a region to open its map.'
      ],
      pl: [
        'Odtwórz rok osią czasu, zmieniaj zbiory danych w prawym górnym rogu i porównuj dwa z nich obok siebie. Kliknij łazik, by zobaczyć jego najnowsze zdjęcia, albo region, by otworzyć jego mapę.'
      ]
    },
    points: {
      en: [
        ['Space · ← →', 'play, and step a day (Shift: a week)'],
        ['G · 1–4', 'the globe and the four regional maps'],
        ['Gaps A · C · D · E', 'recent days, interpolation, typical season, model']
      ],
      pl: [
        ['Spacja · ← →', 'odtwarzanie i krok o dzień (Shift: tydzień)'],
        ['G · 1–4', 'glob i cztery mapy regionalne'],
        ['Luki A · C · D · E', 'ostatnie dni, interpolacja, typowa pora roku, model']
      ]
    }
  }
];
