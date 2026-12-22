/**
 * Scientific content of the landing page (hero, instruments, layers, method, gap handling, sources).
 * Bilingual catalogue content, verified against the pipeline in scripts/ and the shipped data files:
 * dataset periods and counts are NOT written here — the landing computes them from the files at runtime.
 */
type T = { en: string; pl: string };
type TL = { en: string[]; pl: string[] };

export const HERO = {
  title: { en: 'Clouds on Mars', pl: 'Chmury na Marsie' } as T,
  subtitle: {
    en: 'Exploring clouds, dust and ice in the Martian atmosphere.',
    pl: 'Odkrywamy chmury, pył i lód w atmosferze Marsa.'
  } as T,
  /** The hook: one punchy line and one short supporting sentence, the only text above the fold. */
  lead: {
    en: 'Right now, hundreds of millions of kilometres away, thin clouds of ice are drifting over Mars.',
    pl: 'W tej chwili, setki milionów kilometrów stąd, nad Marsem płyną cienkie chmury z lodu.'
  } as T,
  support: {
    en: 'Watch the weather of another world change on one globe you can spin, day after day and season after season.',
    pl: 'Patrz, jak zmienia się pogoda innego świata, na jednym globie, którym możesz obracać: dzień po dniu i pora roku po porze.'
  } as T,
  /** The rest of the story, as short cards right after the hero. */
  cards: [
    {
      icon: 'mountain',
      title: { en: 'A cloud born at dawn over a giant volcano', pl: 'Chmura rodząca się o świcie nad olbrzymim wulkanem' } as T,
      text: {
        en: 'Over Arsia Mons, about twice the height of Everest, one cloud forms before dawn in southern spring, stretches up to ~1,800 km and is gone by mid-morning.',
        pl: 'Nad Arsia Mons, mniej więcej dwa razy wyższą od Everestu, wiosną na południu przed świtem powstaje chmura, która rozciąga się do ok. 1800 km i znika przed południem.'
      } as T
    },
    {
      icon: 'wind',
      title: { en: 'Dust storms that can wrap the planet', pl: 'Burze pyłowe, które mogą okryć planetę' } as T,
      text: {
        en: 'Dust storms can grow until they wrap the whole of Mars.',
        pl: 'Burze pyłowe potrafią urosnąć tak, że okrywają cały Mars.'
      } as T
    },
    {
      icon: 'snowflake',
      title: { en: 'Air that freezes into polar frost', pl: 'Powietrze, które zamarza w polarny szron' } as T,
      text: {
        en: 'In the polar winter it gets so cold that part of the air itself freezes into frost and snow.',
        pl: 'Zimą nad biegunami robi się tak zimno, że zamarza część samego powietrza, w szron i śnieg.'
      } as T
    },
    {
      icon: 'clock',
      title: { en: 'A day is a sol, a year lasts 687 days', pl: 'Doba to sol, a rok trwa 687 dni' } as T,
      text: {
        en: 'A sol lasts 24 h 39 min, so a Mars clock slips about 40 minutes behind ours every day. A Martian year is almost two of ours, and its seasons are unequal: northern spring lasts about 194 sols, northern autumn about 142.',
        pl: 'Sol trwa 24 h 39 min, więc zegar ustawiony na czas Marsa co dzień spóźnia się wobec naszego o około 40 minut. Rok marsjański to prawie dwa nasze, a pory roku są nierówne: północna wiosna trwa ok. 194 soli, jesień ok. 142.'
      } as T
    }
  ] as { icon: 'mountain' | 'wind' | 'snowflake' | 'clock'; title: T; text: T }[],
  /** Lead-in to the mission chips. */
  watch: {
    en: "No one has ever stood beneath that sky. But spacecraft have been watching it for us: NASA's Mars Reconnaissance Orbiter, the Emirates Mars Mission Hope and NASA's MAVEN.",
    pl: 'Nikt nigdy nie stał pod tym niebem. Ale sondy patrzą na nie za nas: Mars Reconnaissance Orbiter NASA, emiracka sonda Hope i MAVEN NASA.'
  } as T
};


export interface Instrument {
  id: 'mcs' | 'marci' | 'exi' | 'iuvs';
  name: string;
  full: string;
  spacecraft: string;
  agency: string;
  /** App datasets built from it (their periods are read from the files). */
  datasets: string[];
  band: T;
  what: T;
  purpose: T;
  inApp: T;
  limits: T;
  archive: string;
  mission: string;
}

export const MISSIONS: { id: string; name: string; agency: string; instruments: Instrument['id'][]; status: T }[] = [
  { id: 'mro', name: 'Mars Reconnaissance Orbiter (MRO)', agency: 'NASA · JPL', instruments: ['mcs', 'marci'], status: { en: 'In orbit since 2006', pl: 'Na orbicie od 2006 r.' } },
  { id: 'hope', name: 'Emirates Mars Mission (Hope)', agency: 'UAE Space Agency · MBRSC', instruments: ['exi'], status: { en: 'In orbit since 2021', pl: 'Na orbicie od 2021 r.' } },
  { id: 'maven', name: 'MAVEN', agency: 'NASA · LASP', instruments: ['iuvs'], status: { en: 'Contact lost 6 Dec 2025', pl: 'Utrata łączności 6 gru 2025' } }
];

export const INSTRUMENTS: Instrument[] = [
  {
    id: 'mcs',
    name: 'MCS',
    full: 'Mars Climate Sounder',
    spacecraft: 'MRO',
    agency: 'NASA · JPL',
    datasets: ['mcs-2025', 'mix-2025'],
    band: { en: 'Thermal infrared limb sounder', pl: 'Sonda podczerwieni termicznej patrząca na horyzont' },
    what: {
      en: 'Looks at the limb (the horizon) of Mars and measures thermal emission in infrared channels. The science team retrieves vertical profiles of temperature, dust and water ice up to about 80 km, with column totals for each profile.',
      pl: 'Patrzy na krawędź (horyzont) Marsa i mierzy emisję termiczną w kanałach podczerwieni. Zespół naukowy wyznacza z tego pionowe profile temperatury, pyłu i lodu wodnego do ok. 80 km oraz sumy kolumnowe dla każdego profilu.'
    },
    purpose: {
      en: 'The atmosphere in three dimensions: where dust and ice sit in height, day and night, and how cold the air gets.',
      pl: 'Atmosfera w trzech wymiarach: na jakiej wysokości są pył i lód, w dzień i w nocy, i jak zimne jest powietrze.'
    },
    inApp: {
      en: 'Daytime profiles (09–19 local time) give the water-ice and dust column opacities, spread onto the grid with a Gaussian kernel of 1.6°. The CO₂ layer comes from all profiles: the coldest margin between temperature and the CO₂ frost point. The “Cloud heights (MCS)” view shows the profiles themselves: daily zonal means in 3° latitude × 2 km height bins (day and night), with a hatched overlay where the air is cold enough for CO₂ to freeze.',
      pl: 'Profile dzienne (09–19 czasu lokalnego) dają grubość optyczną kolumny lodu wodnego i pyłu, rozkładaną na siatkę jądrem Gaussa o szerokości 1,6°. Warstwa CO₂ pochodzi ze wszystkich profili: najmniejszy zapas temperatury nad punktem szronu CO₂. Widok „Wysokość chmur (MCS)” pokazuje same profile: dzienne średnie strefowe w przedziałach 3° szerokości × 2 km wysokości (dzień i noc), z kreskowaniem tam, gdzie powietrze jest dość zimne, by CO₂ zamarzało.'
    },
    limits: {
      en: 'Measures along narrow orbit tracks: each day covers only a small share of the planet. Column values are infrared opacities, not the same quantity as the UV optical depth from MARCI.',
      pl: 'Mierzy wzdłuż wąskich śladów orbit: każdego dnia pokrywa tylko niewielką część planety. Wartości kolumnowe to grubość optyczna w podczerwieni, nie ta sama wielkość co grubość optyczna w UV z MARCI.'
    },
    archive: 'https://atmos.nmsu.edu/data_and_services/atmospheres_data/MARS/mcs.html',
    mission: 'https://science.nasa.gov/mission/mars-reconnaissance-orbiter/'
  },
  {
    id: 'marci',
    name: 'MARCI',
    full: 'Mars Color Imager',
    spacecraft: 'MRO',
    agency: 'NASA · MSSS',
    datasets: ['marci-my36'],
    band: { en: 'Wide-angle camera, visible and ultraviolet', pl: 'Kamera szerokokątna, światło widzialne i ultrafiolet' },
    what: {
      en: 'Images the whole planet every day in strips from pole to pole, mostly around 3 pm local time. From its 320 nm ultraviolet band, Wolff et al. (2019) retrieved the optical depth of water-ice clouds and a polar-cap mask, as daily global maps.',
      pl: 'Codziennie fotografuje całą planetę pasami od bieguna do bieguna, głównie ok. 15:00 czasu lokalnego. Z jej kanału ultrafioletu 320 nm Wolff i in. (2019) wyznaczyli grubość optyczną chmur z lodu wodnego i maskę czap polarnych, jako dzienne mapy globalne.'
    },
    purpose: {
      en: 'The daily weather of the whole planet over many Mars years: seasonal cloud belts, polar hoods and storms.',
      pl: 'Codzienna pogoda całej planety przez wiele lat marsjańskich: sezonowe pasy chmur, kaptury polarne i burze.'
    },
    inApp: {
      en: 'The daily maps (0.125°) are averaged to the 0.5° grid. Mars Year 36 is shown as a dataset; Mars Years 34–36 together form the seasonal climatology used for gap modes D and E and for the polar caps.',
      pl: 'Mapy dzienne (0,125°) są uśredniane do siatki 0,5°. Rok marsjański 36 jest pokazany jako zbiór danych; lata 34–36 razem tworzą klimatologię sezonową używaną w trybach luk D i E oraz dla czap polarnych.'
    },
    limits: {
      en: 'The published ice-cloud archive ends on 26 December 2022; the camera still works, but newer maps are not public. These are historical observations, not 2025 data.',
      pl: 'Opublikowane archiwum map chmur kończy się 26 grudnia 2022 r.; kamera nadal działa, ale nowszych map nie udostępniono. To obserwacje historyczne, nie dane z 2025 r.'
    },
    archive: 'https://asimov.msss.com/mro_marci_iceclouds/',
    mission: 'https://science.nasa.gov/mission/mars-reconnaissance-orbiter/'
  },
  {
    id: 'exi',
    name: 'EXI',
    full: 'Emirates eXploration Imager',
    spacecraft: 'Hope',
    agency: 'UAE · MBRSC',
    datasets: ['exi-2025', 'mix-uv-2025', 'mix-2025'],
    band: { en: 'Multispectral imager: ultraviolet and visible filters', pl: 'Kamera wielospektralna: filtry ultrafioletu i światła widzialnego' },
    what: {
      en: 'Takes images of the whole disk of Mars through ultraviolet and visible filters, several times a day and at many local times, from Hope’s high, wide orbit.',
      pl: 'Wykonuje zdjęcia całej tarczy Marsa przez filtry ultrafioletu i światła widzialnego, kilka razy dziennie i o wielu porach lokalnych, z wysokiej, szerokiej orbity Hope.'
    },
    purpose: {
      en: 'Clouds, ozone and dust across the day-side disk, and how they change through the day.',
      pl: 'Chmury, ozon i pył na całej dziennej tarczy oraz ich zmiany w ciągu doby.'
    },
    inApp: {
      en: 'The F320 (320 nm) images are projected pixel by pixel using their latitude/longitude backplanes. Each pixel is divided by the image’s median brightness for the same viewing geometry (bins of incidence × emission angle, |lat| < 50°). Ice clouds are bright over the UV-dark surface, so the result is a relative cloud index.',
      pl: 'Zdjęcia F320 (320 nm) są rzutowane piksel po pikselu według dołączonych map szerokości i długości. Każdy piksel jest dzielony przez medianę jasności zdjęcia dla tej samej geometrii obserwacji (przedziały kąta padania × kąta emisji, |szer.| < 50°). Chmury lodowe są jasne na ciemnej w UV powierzchni, więc wynik to względny wskaźnik zachmurzenia.'
    },
    limits: {
      en: 'A relative, dimensionless brightness index — not a calibrated optical depth. Frost and the polar caps are also bright in the ultraviolet.',
      pl: 'Względny, bezwymiarowy wskaźnik jasności — nie skalibrowana grubość optyczna. Szron i czapy polarne też są jasne w ultrafiolecie.'
    },
    archive: 'https://sdc.emiratesmarsmission.ae/',
    mission: 'https://www.emiratesmarsmission.ae/'
  },
  {
    id: 'iuvs',
    name: 'IUVS',
    full: 'Imaging Ultraviolet Spectrograph',
    spacecraft: 'MAVEN',
    agency: 'NASA · LASP',
    datasets: ['iuvs-2025', 'iuvs-color-2025', 'mix-uv-2025'],
    band: { en: 'Ultraviolet imaging spectrograph (110–340 nm)', pl: 'Spektrograf obrazujący w ultrafiolecie (110–340 nm)' },
    what: {
      en: 'A scanning spectrograph: near the top of each orbit it sweeps its slit across the disk and records a spectrum for every pixel, building images of the planet in many ultraviolet wavelengths at once.',
      pl: 'Spektrograf skanujący: w najwyższym punkcie każdej orbity przesuwa szczelinę po tarczy i zapisuje widmo dla każdego piksela, tworząc obrazy planety w wielu długościach fal ultrafioletu naraz.'
    },
    purpose: {
      en: 'The upper atmosphere, ozone, dust and ice clouds seen in the ultraviolet; the source of the Cloudspotting on Mars: Shapes images.',
      pl: 'Wyższa atmosfera, ozon, pył i chmury lodowe widziane w ultrafiolecie; źródło zdjęć Cloudspotting on Mars: Shapes.'
    },
    inApp: {
      en: 'Mid-UV radiance averaged over 280–315 nm, where ice is bright and ozone absorbs only weakly at low latitudes. Each orbit is normalised by a fitted Minnaert-type surface model, log I = a + k·log cos(SZA) + m·log cos(EMA) plus quadratic terms, refitted without bright (cloudy) pixels; each pixel fills the grid cells inside its corner coordinates. The edges of each scan and the rim of the disk (SZA > 72°, EMA > 66°) are dropped, because they came out too bright and looked like clouds. Seams 1–2 cells wide between scans are filled with the mean of the observed neighbours and shown as observed. Two orbits a day are used, and each day is divided by its own median over 50°S–50°N. A per-orbit flat field across the 50 slit pixels (the median ratio to the surface model at each pixel, about 10% peak-to-peak) is divided out to remove stripes along the scans; it can also remove a little of any smooth haze gradient across a scan.',
      pl: 'Radiancja w średnim UV uśredniona dla 280–315 nm, gdzie lód jest jasny, a ozon pochłania tylko słabo na niskich szerokościach. Każda orbita jest normalizowana dopasowanym modelem powierzchni typu Minnaerta, log I = a + k·log cos(SZA) + m·log cos(EMA) z wyrazami kwadratowymi, dopasowywanym ponownie bez jasnych (pochmurnych) pikseli; każdy piksel wypełnia komórki siatki wewnątrz swoich narożników. Krawędzie każdego skanu i obrzeże tarczy (SZA > 72°, EMA > 66°) są odrzucane, bo wychodziły za jasne i udawały chmury. Szwy o szerokości 1–2 komórek między skanami są wypełniane średnią z obserwowanych sąsiadów i pokazywane jako zaobserwowane. Używane są dwie orbity dziennie, a każdy dzień jest dzielony przez własną medianę z pasa 50°S–50°N. Dzielone jest płaskie pole wzdłuż 50 pikseli szczeliny, wyznaczane dla każdej orbity (mediana stosunku do modelu powierzchni w każdym pikselu, ok. 10% międzyszczytowo), które usuwa pasy wzdłuż skanów; może też usunąć część łagodnego gradientu mgły w poprzek skanu.'
    },
    limits: {
      en: 'A relative index, coarser than EXI; faint darker seams can remain between scans. 1 means this orbit’s typical surface between 50°S and 50°N (also re-centred on the day’s median), so disk-wide hazes and clouds near the terminator are partly removed; at high latitudes ozone absorption in the 280–315 nm band can dim clouds. A preview of the last two months of the mission only (1 Oct – 5 Dec 2025, no data 5–6 Nov).',
      pl: 'Względny wskaźnik, grubszy niż EXI; między skanami mogą zostać delikatne, ciemniejsze szwy. Wartość 1 oznacza typową powierzchnię tej orbity między 50°S a 50°N (dodatkowo wycentrowaną na medianie dnia), więc mgły obejmujące całą tarczę i chmury przy terminatorze są częściowo usuwane; na wysokich szerokościach pochłanianie przez ozon w paśmie 280–315 nm może przyciemniać chmury. Podgląd tylko ostatnich dwóch miesięcy misji (1 paź – 5 gru 2025, brak danych 5–6 lis).'
    },
    archive: 'https://atmos.nmsu.edu/data_and_services/atmospheres_data/MAVEN/maven_iuvs.html',
    mission: 'https://science.nasa.gov/mission/maven/'
  }
];

export type Quality = 'measured' | 'derived' | 'estimated';

export const LAYERS: {
  id: 'h2o' | 'co2' | 'dust';
  name: T;
  what: T;
  indicator: T;
  sources: T;
  status: T;
  more: T;
  /** Which data-status badges apply (the others are shown as not applicable). */
  badges: Quality[];
  /** Shown as a prominent warning on the card. */
  notCloud?: boolean;
}[] = [
  {
    id: 'h2o',
    name: { en: 'Water ice (H₂O)', pl: 'Lód wodny (H₂O)' },
    what: {
      en: 'The common Martian clouds: crystals a few micrometres across, frozen onto dust. They are thin (optical depth ~0.1–0.5) and follow the seasons — the aphelion belt around the equator, hoods over the poles, plumes on the volcanoes.',
      pl: 'Typowe chmury Marsa: kryształki o średnicy kilku mikrometrów, zamarznięte na pyle. Są cienkie (grubość optyczna ~0,1–0,5) i podążają za porami roku — pas afelium wokół równika, kaptury nad biegunami, pióropusze nad wulkanami.'
    },
    indicator: {
      en: 'Optical depth at 320 nm (MARCI), infrared column opacity (MCS), or a relative UV brightness index (EXI, IUVS and the merged datasets).',
      pl: 'Grubość optyczna przy 320 nm (MARCI), grubość optyczna kolumny w podczerwieni (MCS) albo względny wskaźnik jasności UV (EXI, IUVS i zbiory łączone).'
    },
    badges: ['derived', 'estimated'],
    sources: { en: 'MARCI · EXI · IUVS · MCS', pl: 'MARCI · EXI · IUVS · MCS' },
    status: {
      en: 'Derived from observations on the day shown; values filled by a gap mode are estimates and drawn fainter or stippled.',
      pl: 'Wyznaczone z obserwacji z danego dnia; wartości wypełnione trybem luk to szacunki, rysowane bledziej lub w kropki.'
    },
    more: {
      en: 'Different instruments measure different quantities at different times of day. The merged datasets put them on one relative scale by quantile matching — useful for patterns, not for comparing absolute amounts.',
      pl: 'Różne instrumenty mierzą różne wielkości o różnych porach dnia. Zbiory łączone sprowadzają je do jednej skali względnej przez dopasowanie kwantyli — dobre do wzorców, nie do porównywania ilości bezwzględnych.'
    }
  },
  {
    id: 'co2',
    name: { en: 'Carbon dioxide ice (CO₂)', pl: 'Lód z dwutlenku węgla (CO₂)' },
    what: {
      en: 'Where the air becomes cold enough for CO₂ itself to freeze: high in the mesosphere and over the winter poles, where dry-ice clouds and snow can form.',
      pl: 'Tam, gdzie powietrze robi się tak zimne, że zamarza sam CO₂: wysoko w mezosferze i nad zimowymi biegunami, gdzie mogą powstawać chmury i śnieg z suchego lodu.'
    },
    indicator: {
      en: 'A dimensionless index of favourable conditions from MCS temperature profiles: (3 K − coldest margin above the CO₂ frost point) / 6 K, clipped to 0–1. The frost point follows James et al. (1992).',
      pl: 'Bezwymiarowy wskaźnik sprzyjających warunków z profili temperatury MCS: (3 K − najmniejszy zapas nad punktem szronu CO₂) / 6 K, obcięty do 0–1. Punkt szronu według James i in. (1992).'
    },
    badges: ['derived', 'estimated'],
    notCloud: true,
    sources: { en: 'MCS (also in the merged EXI + MCS dataset)', pl: 'MCS (także w zbiorze łączonym EXI + MCS)' },
    status: {
      en: 'Favourable formation conditions, not detected clouds: MCS published no CO₂-ice retrievals for this period.',
      pl: 'Sprzyjające warunki powstawania, nie wykryte chmury: MCS nie opublikował pomiarów lodu CO₂ dla tego okresu.'
    },
    more: {
      en: 'A high value means the measured temperature is at or below the frost point somewhere in the profile. Whether a cloud actually formed also depends on nucleation and supersaturation, which this index does not capture.',
      pl: 'Wysoka wartość oznacza, że zmierzona temperatura gdzieś w profilu jest na poziomie punktu szronu lub poniżej. Czy chmura rzeczywiście powstała, zależy też od zarodkowania i przesycenia, których wskaźnik nie uwzględnia.'
    }
  },
  {
    id: 'dust',
    name: { en: 'Atmospheric dust', pl: 'Pył w atmosferze' },
    what: {
      en: 'Fine mineral dust lifted by winds and dust devils. It warms the air by absorbing sunlight; in some years regional storms merge into a global one.',
      pl: 'Drobny pył mineralny podnoszony przez wiatr i diabły pyłowe. Ogrzewa powietrze, pochłaniając światło; w niektórych latach burze regionalne łączą się w globalną.'
    },
    indicator: {
      en: 'Infrared dust column opacity from daytime MCS profiles (dimensionless).',
      pl: 'Grubość optyczna kolumny pyłu w podczerwieni z dziennych profili MCS (bezwymiarowa).'
    },
    badges: ['derived', 'estimated'],
    sources: { en: 'MCS (also in the merged EXI + MCS dataset)', pl: 'MCS (także w zbiorze łączonym EXI + MCS)' },
    status: {
      en: 'Derived from the day’s observations along the orbit tracks; between tracks it is unknown unless a gap mode fills it.',
      pl: 'Wyznaczony z obserwacji danego dnia wzdłuż śladów orbit; między śladami jest nieznany, chyba że wypełni go tryb luk.'
    },
    more: {
      en: 'Infrared dust opacity is lower than the visible optical depth often quoted for Mars dust; compare its patterns, not its numbers, with other sources.',
      pl: 'Grubość optyczna pyłu w podczerwieni jest mniejsza niż często podawana grubość w świetle widzialnym; porównuj z innymi źródłami wzorce, nie liczby.'
    }
  }
];

export const METHOD_STEPS: { no: string; title: T; text: T }[] = [
  {
    no: '01',
    title: { en: 'Data acquisition', pl: 'Pozyskanie danych' },
    text: {
      en: 'Public archives are downloaded: MCS profiles and IUVS scans from NASA’s Planetary Data System, MARCI cloud maps from MSSS, EXI images from the Emirates Mars Mission Science Data Center.',
      pl: 'Pobierane są publiczne archiwa: profile MCS i skany IUVS z Planetary Data System NASA, mapy chmur MARCI z MSSS, zdjęcia EXI z centrum danych Emirates Mars Mission.'
    }
  },
  {
    no: '02',
    title: { en: 'Data processing', pl: 'Przetwarzanie' },
    text: {
      en: 'Each instrument is processed on its own terms: optical depth (MARCI), infrared opacities and a frost-point margin (MCS), geometry-normalised UV brightness (EXI, IUVS).',
      pl: 'Każdy instrument jest przetwarzany na własnych zasadach: grubość optyczna (MARCI), grubości optyczne w podczerwieni i zapas nad punktem szronu (MCS), jasność UV znormalizowana względem geometrii (EXI, IUVS).'
    }
  },
  {
    no: '03',
    title: { en: 'Geographic projection', pl: 'Rzutowanie geograficzne' },
    text: {
      en: 'Everything is resampled to one 720 × 360 grid of 0.5° cells: averaging (MARCI), Gaussian splatting (MCS), per-pixel projection with lat/lon backplanes (EXI) or pixel corners (IUVS).',
      pl: 'Wszystko jest przeliczane na jedną siatkę 720 × 360 komórek po 0,5°: uśrednianie (MARCI), rozkład jądrem Gaussa (MCS), rzutowanie pikseli według map szerokości/długości (EXI) albo narożników pikseli (IUVS).'
    }
  },
  {
    no: '04',
    title: { en: 'Data integration', pl: 'Łączenie danych' },
    text: {
      en: 'Compatible products are merged: EXI with IUVS (same UV physics), and EXI with MCS where EXI saw nothing, after quantile matching onto the EXI scale. The source of each day is reported.',
      pl: 'Zgodne produkty są łączone: EXI z IUVS (ta sama fizyka UV) oraz EXI z MCS tam, gdzie EXI nic nie widział, po dopasowaniu kwantyli do skali EXI. Udział każdego źródła danego dnia jest podawany.'
    }
  },
  {
    no: '05',
    title: { en: 'Gap handling', pl: 'Obsługa luk' },
    text: {
      en: 'No spacecraft sees the whole planet every day. Gaps can be left visible or filled from recent days, by interpolation, or from the season; every value filled this way is marked as an estimate (the exceptions are the 1–2 cell seams between IUVS scan swaths and, in the UV colour pictures, gaps of up to ~3.5° between scans, all mended during processing and shown as observed).',
      pl: 'Żadna sonda nie widzi całej planety każdego dnia. Luki można zostawić widoczne albo wypełnić: z ostatnich dni, interpolacją lub sezonowo; każda tak wypełniona wartość jest oznaczona jako szacunek (wyjątki to szwy o szerokości 1–2 komórek między pasami skanów IUVS oraz, w obrazach w barwach UV, luki do ok. 3,5° między skanami, wszystkie naprawiane przy przetwarzaniu i pokazywane jako zaobserwowane).'
    }
  },
  {
    no: '06',
    title: { en: 'Interactive visualization', pl: 'Interaktywna wizualizacja' },
    text: {
      en: 'Days are packed into compressed chunks, loaded on demand and drawn by a WebGL shader on the 3D globe and the regional maps, with the polar caps, rovers and landers.',
      pl: 'Dni są pakowane w skompresowane fragmenty, wczytywane na żądanie i rysowane shaderem WebGL na globie 3D i mapach regionalnych, razem z czapami polarnymi, łazikami i lądownikami.'
    }
  }
];

export const QUALITY: Record<Quality, { name: T; text: T }> = {
  measured: {
    name: { en: 'Direct measurement', pl: 'Pomiar bezpośredni' },
    text: {
      en: 'What the instrument recorded: radiances and brightness in its channels.',
      pl: 'To, co zapisał instrument: radiancje i jasność w jego kanałach.'
    }
  },
  derived: {
    name: { en: 'Derived indicator', pl: 'Wskaźnik pochodny' },
    text: {
      en: 'Computed from the measurements of that day: optical depths, opacities, relative indices, the CO₂ condition index.',
      pl: 'Wyliczony z pomiarów danego dnia: grubości optyczne, indeksy względne, wskaźnik warunków CO₂.'
    }
  },
  estimated: {
    name: { en: 'Model-based estimate', pl: 'Szacunek modelowy' },
    text: {
      en: 'Filled where there was no observation: from other days, interpolation, climatology or a statistical model.',
      pl: 'Wypełnienie tam, gdzie nie było obserwacji: z innych dni, interpolacji, klimatologii lub modelu statystycznego.'
    }
  }
};

export const GAP_MODES: {
  id: 'raw' | 'A' | 'C' | 'D' | 'E';
  name: T;
  does: T;
  result: Quality | 'observed';
  pros: T;
  cons: T;
  layers: T;
  marked: T;
}[] = [
  {
    id: 'raw',
    name: { en: 'Raw', pl: 'Surowe' },
    does: { en: 'Missing cells stay empty, under a light grey veil.', pl: 'Brakujące komórki zostają puste, pod jasnoszarym welonem.' },
    result: 'observed',
    pros: { en: 'Only what was seen that day.', pl: 'Tylko to, co zobaczono danego dnia.' },
    cons: { en: 'Stripes between orbits; polar night is blank.', pl: 'Pasy między orbitami; noc polarna jest pusta.' },
    layers: { en: 'All layers', pl: 'Wszystkie warstwy' },
    marked: { en: 'Not needed', pl: 'Niepotrzebne' }
  },
  {
    id: 'A',
    name: { en: 'A · Last N days', pl: 'A · Ostatnie N dni' },
    does: {
      en: 'Each empty cell takes its newest observation from the previous 3, 5 or 7 calendar days (days without data count too).',
      pl: 'Każda pusta komórka bierze najnowszą obserwację z poprzednich 3, 5 lub 7 dni kalendarzowych (dni bez danych też się liczą).'
    },
    result: 'estimated',
    pros: { en: 'Still real observations; fills most stripes.', pl: 'Nadal prawdziwe obserwacje; wypełnia większość pasów.' },
    cons: { en: 'Clouds move and change within days.', pl: 'Chmury przesuwają się i zmieniają w ciągu dni.' },
    layers: { en: 'All layers', pl: 'Wszystkie warstwy' },
    marked: { en: 'Fainter the older the observation', pl: 'Tym bledsze, im starsza obserwacja' }
  },
  {
    id: 'C',
    name: { en: 'C · Interpolation', pl: 'C · Interpolacja' },
    does: {
      en: 'Push-pull interpolation: a pyramid of averages fills each gap from its surroundings, smoothly (bilinear) and wrapping around in longitude.',
      pl: 'Interpolacja push-pull: piramida średnich wypełnia każdą lukę z otoczenia, gładko (dwuliniowo) i z zawijaniem w długości.'
    },
    result: 'estimated',
    pros: { en: 'Complete, smooth maps from the day’s own data.', pl: 'Pełne, gładkie mapy z danych z tego samego dnia.' },
    cons: { en: 'Invents smooth values inside large gaps.', pl: 'Wymyśla gładkie wartości w dużych lukach.' },
    layers: { en: 'All layers', pl: 'Wszystkie warstwy' },
    marked: { en: 'Fainter the farther from observations', pl: 'Tym bledsze, im dalej od obserwacji' }
  },
  {
    id: 'D',
    name: { en: 'D · Typical season', pl: 'D · Typowa pora roku' },
    does: {
      en: 'Empty cells take the MARCI average for the same 5° of solar longitude in Mars Years 34–36, scaled to the dataset’s units. The average includes the 2018 global dust storm of Mars Year 34 (from about Ls 186), and for the MARCI MY36 dataset it includes MY36 itself.',
      pl: 'Puste komórki biorą średnią MARCI dla tych samych 5° długości areocentrycznej w latach marsjańskich 34–36, przeskalowaną do jednostek zbioru. Średnia obejmuje globalną burzę pyłową z 2018 r. (MY34, od ok. Ls 186), a dla zbioru MARCI MY36 także sam rok MY36.'
    },
    result: 'estimated',
    pros: { en: 'Shows what is usual for the season.', pl: 'Pokazuje, co typowe dla pory roku.' },
    cons: { en: 'Ignores this year’s weather.', pl: 'Pomija pogodę z bieżącego roku.' },
    layers: { en: 'Water ice only', pl: 'Tylko lód wodny' },
    marked: { en: 'Stippled', pl: 'Kropkowane' }
  },
  {
    id: 'E',
    name: { en: 'E · Statistical model', pl: 'E · Model statystyczny' },
    does: {
      en: 'Like D, but each latitude band is scaled by how the day’s observations compare with the climatology there (±4 rows), carrying today’s anomaly into the gaps.',
      pl: 'Jak D, ale każdy pas szerokości jest skalowany tym, jak obserwacje z danego dnia mają się tam do klimatologii (±4 wiersze), przenosząc dzisiejszą anomalię do luk.'
    },
    result: 'estimated',
    pros: { en: 'Seasonal pattern adjusted to the day.', pl: 'Wzorzec sezonowy dopasowany do dnia.' },
    cons: { en: 'A statistical model, not a climate simulation.', pl: 'Model statystyczny, nie symulacja klimatu.' },
    layers: { en: 'Water ice only', pl: 'Tylko lód wodny' },
    marked: { en: 'Stippled', pl: 'Kropkowane' }
  }
];

/** Per dataset: what it is, how it is made and its known limitations (periods are computed from the files). */
export const DATASET_INFO: Record<string, { mission: string; instrument: string; processing: T; limits: T; archive: string }> = {
  'marci-my36': {
    mission: 'MRO',
    instrument: 'MARCI',
    processing: { en: 'MSSS/SSI 320 nm ice optical depth, averaged 4 × 4 to 0.5°.', pl: 'Grubość optyczna lodu przy 320 nm (MSSS/SSI), uśredniana 4 × 4 do 0,5°.' },
    limits: { en: 'Historical archive (Mars Year 36); not 2025 observations.', pl: 'Archiwum historyczne (rok marsjański 36); to nie obserwacje z 2025 r.' },
    archive: 'https://asimov.msss.com/mro_marci_iceclouds/'
  },
  'exi-2025': {
    mission: 'Hope',
    instrument: 'EXI',
    processing: { en: 'F320 images, geometry-normalised brightness → relative index.', pl: 'Zdjęcia F320, jasność znormalizowana geometrią → wskaźnik względny.' },
    limits: { en: 'Relative index; frost and caps also bright.', pl: 'Wskaźnik względny; szron i czapy też są jasne.' },
    archive: 'https://sdc.emiratesmarsmission.ae/'
  },
  'mcs-2025': {
    mission: 'MRO',
    instrument: 'MCS',
    processing: { en: 'DDR profiles; ice and dust columns (daytime), CO₂ frost-point index; Gaussian 1.6°.', pl: 'Profile DDR; kolumny lodu i pyłu (dzień), wskaźnik punktu szronu CO₂; Gauss 1,6°.' },
    limits: { en: 'Narrow orbit tracks; infrared opacities.', pl: 'Wąskie ślady orbit; grubości optyczne w podczerwieni.' },
    archive: 'https://atmos.nmsu.edu/data_and_services/atmospheres_data/MARS/mcs.html'
  },
  'iuvs-2025': {
    mission: 'MAVEN',
    instrument: 'IUVS',
    processing: {
      en: 'Apoapse MUV scans, 280–315 nm, Minnaert-normalised (quadratic) and divided by the day’s median over 50°S–50°N; scan edges and disk rim dropped; seams 1–2 cells wide filled with the mean of observed neighbours (shown as observed); 2 orbits a day. A per-orbit flat field across the 50 slit pixels (the median ratio to the surface model at each pixel, about 10% peak-to-peak) is divided out to remove stripes along the scans; it can also remove a little of any smooth haze gradient across a scan. 1 = this orbit’s typical surface, so disk-wide hazes and clouds near the terminator are partly removed; at high latitudes ozone absorption (280–315 nm) can dim clouds.',
      pl: 'Skany MUV z apocentrum, 280–315 nm, normalizacja Minnaerta (kwadratowa) i podział przez medianę dnia z pasa 50°S–50°N; bez krawędzi skanów i obrzeża tarczy; szwy o szerokości 1–2 komórek wypełnione średnią z obserwowanych sąsiadów (pokazane jako zaobserwowane); 2 orbity dziennie. Dzielone jest płaskie pole wzdłuż 50 pikseli szczeliny, wyznaczane dla każdej orbity (mediana stosunku do modelu powierzchni w każdym pikselu, ok. 10% międzyszczytowo), które usuwa pasy wzdłuż skanów; może też usunąć część łagodnego gradientu mgły w poprzek skanu. 1 = typowa powierzchnia tej orbity, więc mgły na całej tarczy i chmury przy terminatorze są częściowo usuwane; na wysokich szerokościach ozon (280–315 nm) może przyciemniać chmury.'
    },
    limits: { en: 'Preview of the mission’s last two months (1 Oct – 5 Dec 2025, no data 5–6 Nov); relative index.', pl: 'Podgląd ostatnich dwóch miesięcy misji (1 paź – 5 gru 2025, brak danych 5–6 lis); wskaźnik względny.' },
    archive: 'https://atmos.nmsu.edu/data_and_services/atmospheres_data/MAVEN/maven_iuvs.html'
  },
  'iuvs-color-2025': {
    mission: 'MAVEN',
    instrument: 'IUVS',
    processing: {
      en: 'Apoapse MUV scans of the same last two months, shown as daily false-colour pictures: three mid-UV bands (red 285–312 nm, green 250–280 nm, blue 205–245 nm) are projected onto the map and stretched separately for each orbit (log radiance, percentile clip, partly histogram-equalised). Colour weights, a fixed tan tint and a white limb tint are chosen for the look; colour fades to neutral at solar zenith angles of 55–75°; gaps of up to 14 cells (~3.5°) between scans are interpolated and shown as observed. Style inspired by Cloudspotting on Mars: Shapes (Zooniverse).',
      pl: 'Skany MUV z apocentrum z tych samych dwóch ostatnich miesięcy, pokazane jako dzienne obrazy w fałszywych barwach: trzy pasma średniego UV (czerwone 285–312 nm, zielone 250–280 nm, niebieskie 205–245 nm) są rzutowane na mapę i rozciągane osobno dla każdej orbity (logarytm radiancji, obcięcie percentyli, częściowe wyrównanie histogramu). Wagi barw, stały beżowy odcień i biały odcień brzegu tarczy dobrano dla wyglądu; barwa przechodzi w neutralną przy kątach zenitalnych Słońca 55–75°; luki do 14 komórek (ok. 3,5°) między skanami są interpolowane i pokazywane jako zaobserwowane. Styl inspirowany projektem Cloudspotting on Mars: Shapes (Zooniverse).'
    },
    limits: {
      en: 'Display imagery, not a measurement: the stretch differs from orbit to orbit, so colours are not comparable between days and there is no numeric scale. Colour weights, the tan tint and the white limb are chosen for the look. Bright, bluish-white patches are usually ice cloud or haze; the tan background is the surface. Colour fades to grey toward the terminator and poles, so purple tints (which can come from ozone absorption) are muted there. Gaps between scans up to ~3.5° wide are interpolated.',
      pl: 'Obraz poglądowy, nie pomiar: rozciągnięcie różni się między orbitami, więc barw nie da się porównywać między dniami i nie ma skali liczbowej. Wagi barw, beżowy odcień i biały brzeg tarczy dobrano dla wyglądu. Jasne, białoniebieskie plamy to zwykle chmury lodowe lub mgła; beżowe tło to powierzchnia. Ku terminatorowi i biegunom barwa przechodzi w szarość, więc fioletowe odcienie (mogą pochodzić z pochłaniania przez ozon) są tam stłumione. Luki między skanami do ok. 3,5° są interpolowane.'
    },
    archive: 'https://atmos.nmsu.edu/data_and_services/atmospheres_data/MAVEN/maven_iuvs.html'
  },
  'mix-uv-2025': {
    mission: 'Hope + MAVEN',
    instrument: 'EXI + IUVS',
    processing: { en: 'IUVS quantile-mapped to EXI; weighted mean (0.65 EXI / 0.35 IUVS) where both observed. The mapping is fitted on dates and cells seen by both.', pl: 'IUVS dopasowany kwantylowo do EXI; średnia ważona (0,65 EXI / 0,35 IUVS) tam, gdzie oba obserwowały. Dopasowanie opiera się na datach i komórkach widzianych przez oba instrumenty.' },
    limits: { en: 'Different local times are combined on one day. Before 6 Nov 2025 (EXI starts then) the map is IUVS only.', pl: 'Łączy różne pory lokalne tego samego dnia. Przed 6 lis 2025 (wtedy zaczyna EXI) mapa pochodzi tylko z IUVS.' },
    archive: 'https://sdc.emiratesmarsmission.ae/'
  },
  'mix-2025': {
    mission: 'Hope + MRO',
    instrument: 'EXI + MCS',
    processing: { en: 'EXI where observed, else MCS ice quantile-mapped to EXI; dust and CO₂ from MCS.', pl: 'EXI tam, gdzie obserwował, poza tym lód MCS dopasowany kwantylowo do EXI; pył i CO₂ z MCS.' },
    limits: { en: 'Mixes UV and infrared on a relative scale.', pl: 'Miesza UV i podczerwień na skali względnej.' },
    archive: 'https://atmos.nmsu.edu/data_and_services/atmospheres_data/MARS/mcs.html'
  }
};

export const REFERENCES: { text: string; url: string }[] = [
  { text: 'Wolff, M. J. et al. (2019). Mapping water ice clouds on Mars with MRO/MARCI. Icarus 332, 24–49.', url: 'https://doi.org/10.1016/j.icarus.2019.05.041' },
  { text: 'Kleinböhl, A. et al. (2009). Mars Climate Sounder limb profile retrieval of atmospheric temperature, pressure, and dust and water ice opacity. JGR 114, E10006.', url: 'https://doi.org/10.1029/2009JE003358' },
  { text: 'Amiri, H. E. S. et al. (2022). The Emirates Mars Mission. Space Science Reviews 218, 4.', url: 'https://doi.org/10.1007/s11214-021-00868-x' },
  { text: 'McClintock, W. E. et al. (2015). The Imaging Ultraviolet Spectrograph (IUVS) for the MAVEN mission. Space Science Reviews 195, 75–124.', url: 'https://doi.org/10.1007/s11214-014-0098-7' },
  { text: 'NASA Ames Mars Climate Modeling Center (2023). NASA Ames MCMC Beta Output Release 1 (FV3-based Mars GCM reference simulation; wind layer). NASA Advanced Supercomputing Division.', url: 'https://doi.org/10.25966/rjgg-r639' },
  { text: 'Haberle, R. M. et al. (2019). Documentation of the NASA/Ames Legacy Mars Global Climate Model: Simulations of the present seasonal water cycle. Icarus 333, 130–164 (the physics heritage of the FV3-based model above).', url: 'https://doi.org/10.1016/j.icarus.2019.03.026' },
  { text: 'James, P. B. et al. (1992). The seasonal cycle of carbon dioxide on Mars. In Mars (Univ. of Arizona Press), 934–968.', url: 'https://ui.adsabs.harvard.edu/abs/1992mars.book..934J' }
];
