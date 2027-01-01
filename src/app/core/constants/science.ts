/**
 * Scientific content of the landing page: the clouds, the data and method, and the limitations.
 * Bilingual catalogue content. Factual claims carry citation tokens into `references.ts` (rendered by
 * `<app-cited>`), placed in both languages. Processing notes follow the pipeline in scripts/; dataset periods
 * and counts are NOT written here: the landing computes them from the files at runtime.
 */
export type T = { en: string; pl: string };

export interface Topic {
  title: T;
  paragraphs: T[];
}

export const TOPICS: { composition: Topic; season: Topic; high: Topic; shapes: Topic; dust: Topic } = {
  composition: {
    title: { en: 'What they are made of', pl: 'Z czego są zbudowane' },
    paragraphs: [
      {
        en: 'Mars has clouds of water ice and clouds of carbon dioxide ice [@clancy2017]. Dust is mapped here as well, but it is mineral aerosol, not cloud.',
        pl: 'Na Marsie występują chmury z lodu wodnego i chmury z lodu dwutlenku węgla [@clancy2017]. Mapujemy tu także pył, ale to aerozol mineralny, a nie chmury.'
      },
      {
        en: 'Water-ice clouds form where the air reaches saturation, so their height follows the temperature profile [@benson2010,@benson2011]. In equatorial limb observations they lay at 20–45 km, with an effective particle radius of 1.5–2 µm and a visible optical depth of about 0.2 [@clancy2007]. The cloud belt of the south polar hood has visible column opacities of 0.075–0.25 [@benson2010].',
        pl: 'Chmury z lodu wodnego powstają tam, gdzie powietrze osiąga nasycenie, więc ich wysokość zależy od pionowego rozkładu temperatury [@benson2010,@benson2011]. W równikowych obserwacjach krawędzi tarczy leżały na wysokości 20–45 km, miały efektywny promień cząstek 1,5–2 µm i grubość optyczną w świetle widzialnym około 0,2 [@clancy2007]. Pas chmur południowego kaptura polarnego ma widzialną grubość optyczną kolumny 0,075–0,25 [@benson2010].'
      },
      {
        en: 'Clouds this thin leave the surface visible. The MARCI retrieval uses the contrast between bright ice and dark ground at 320 nm, with an estimated uncertainty of about 0.03 in optical depth, not counting particle size effects [@wolff2019].',
        pl: 'Przez tak cienkie chmury widać powierzchnię. Metoda wyznaczania z danych MARCI wykorzystuje kontrast między jasnym lodem a ciemnym gruntem przy 320 nm; niepewność grubości optycznej oszacowano na około 0,03, bez uwzględnienia wpływu wielkości cząstek [@wolff2019].'
      }
    ]
  },
  season: {
    title: { en: 'The seasonal cycle', pl: 'Cykl sezonowy' },
    paragraphs: [
      {
        en: 'Seasons are given as solar longitude, Ls: 0° is the northern spring equinox and 90° the northern summer solstice [@allison2000]. Mars is farthest from the Sun near Ls 71° [@clancy1996]. The season around aphelion is cool, cloudy and low in dust, and repeats closely from year to year; the perihelion season is warmer, dustier and more variable [@smith2004].',
        pl: 'Porę roku podaje się jako długość areocentryczną Słońca, Ls: 0° to północna równonoc wiosenna, 90° to północne przesilenie letnie [@allison2000]. Mars jest najdalej od Słońca w okolicy Ls 71° [@clancy1996]. Sezon wokół aphelium jest chłodny, pochmurny i ubogi w pył oraz powtarza się z roku na rok; sezon peryhelium jest cieplejszy, bardziej zapylony i bardziej zmienny [@smith2004].'
      },
      {
        en: 'Because the orbit is eccentric, the seasons differ in length: northern spring lasts about 193 sols and northern autumn about 143 [@allison2000].',
        pl: 'Orbita jest wydłużona, więc pory roku mają różną długość: północna wiosna trwa około 193 soli, a północna jesień około 143 [@allison2000].'
      },
      {
        en: 'In northern spring and summer a belt of water-ice cloud forms at low latitudes, in the rising branch of the Hadley circulation [@clancy1996]. MARCI places its centroid later in the season, near Ls 120°, than TES data, which are roughly symmetric about Ls 90° [@wolff2019]. MOC images show mostly fibrous clouds in the belt in northern spring and early summer, and convective clouds later in the summer [@wang2002]. EXI retrievals show a strong difference between morning and evening, with a minimum near midday [@wolff2022].',
        pl: 'Północną wiosną i latem na niskich szerokościach powstaje pas chmur z lodu wodnego, we wznoszącej gałęzi cyrkulacji Hadleya [@clancy1996]. Według MARCI środek tego pasa przypada później, w okolicy Ls 120°, niż w danych TES, w których jest on w przybliżeniu symetryczny względem Ls 90° [@wolff2019]. Na zdjęciach MOC północną wiosną i wczesnym latem dominują w pasie chmury włókniste, a później w lecie konwekcyjne [@wang2002]. Wartości wyznaczone z danych EXI pokazują dużą różnicę między porankiem a wieczorem, z minimum około południa [@wolff2022].'
      },
      {
        en: 'In the cold seasons the polar regions are covered by cloud hoods. MCS finds the north polar hood from Ls 150° to Ls 30°, at heights of 10–40 km [@benson2011]. In the south it sees a belt of cloud around the polar region in two phases, Ls 10–70° and Ls 100–200° [@benson2010].',
        pl: 'W chłodnych porach roku okolice biegunów zakrywają kaptury polarne. MCS widzi północny kaptur polarny od Ls 150° do Ls 30°, na wysokości 10–40 km [@benson2011]. Na południu obserwuje pas chmur wokół obszaru polarnego w dwóch fazach: Ls 10–70° i Ls 100–200° [@benson2010].'
      },
      {
        en: 'Around the southern summer solstice (about Ls 220–320°) a very elongated cloud forms daily at Arsia Mons and reaches up to 1,800 km westward. It starts before sunrise on the western slope and has evaporated before the afternoon [@hernandez2021].',
        pl: 'W okolicy południowego przesilenia letniego (mniej więcej Ls 220–320°) przy wulkanie Arsia Mons codziennie powstaje bardzo wydłużona chmura, sięgająca do 1800 km na zachód. Zaczyna tworzyć się przed wschodem Słońca na zachodnim stoku i wyparowuje przed popołudniem [@hernandez2021].'
      }
    ]
  },
  high: {
    title: { en: 'High clouds', pl: 'Chmury wysokie' },
    paragraphs: [
      {
        en: 'At 60–80 km thin, detached layers appear near the equator, seen most often near Ls 30° and 150°, at either end of the aphelion season [@clancy2007]. Some are CO₂ ice: the OMEGA spectrometer identified it in clouds above 80 km [@montmessin2007], and such clouds have since been mapped with Mars Express [@maattanen2010]. MCS limb spectra show mesospheric layers that can be CO₂ ice, water ice or dust [@seftonnash2013].',
        pl: 'Na wysokości 60–80 km w pobliżu równika pojawiają się cienkie, oddzielone warstwy, obserwowane najczęściej w pobliżu Ls 30° i 150°, na obu krańcach sezonu aphelium [@clancy2007]. Część z nich to lód CO₂: spektrometr OMEGA zidentyfikował go w chmurach powyżej 80 km [@montmessin2007], a później takie chmury mapowano z pokładu Mars Express [@maattanen2010]. Widma krawędzi tarczy z MCS pokazują w mezosferze warstwy, które mogą być lodem CO₂, lodem wodnym albo pyłem [@seftonnash2013].'
      },
      {
        en: 'IUVS limb observations in the early morning show ice clouds at 60–80 km whose longitudinal distribution follows a wave-3 temperature pattern set by thermal tides [@stevens2017]. MCS cloud identifications and temperatures indicate that tides and gravity waves together govern where and when the aphelion mesospheric CO₂ clouds occur [@slipski2022]. In the first Cloudspotting on Mars project, volunteers identified middle-atmosphere clouds in one Mars year of MCS limb data [@slipski2024].',
        pl: 'Poranne obserwacje krawędzi tarczy z IUVS pokazują chmury lodowe na wysokości 60–80 km, których rozkład w długości geograficznej odpowiada fali temperatury o liczbie falowej 3, związanej z pływami termicznymi [@stevens2017]. Identyfikacje chmur i pomiary temperatury z MCS wskazują, że pływy i fale grawitacyjne wspólnie decydują o tym, gdzie i kiedy występują mezosferyczne chmury CO₂ sezonu aphelium [@slipski2022]. W pierwszym projekcie Cloudspotting on Mars wolontariusze zidentyfikowali chmury środkowej atmosfery w danych MCS z jednego roku marsjańskiego [@slipski2024].'
      },
      {
        en: 'Ice needs nuclei to form on. IUVS found a persistent layer of meteoric Mg⁺ ions near 90 km, a sign of a steady supply of material from space [@crismani2017]. In climate model experiments, smoke particles formed from such material act as nuclei and produce high-altitude water-ice clouds [@hartwick2019].',
        pl: 'Lód potrzebuje jąder kondensacji. IUVS wykrył trwałą warstwę meteorowych jonów Mg⁺ w okolicy 90 km, świadczącą o stałym dopływie materii z kosmosu [@crismani2017]. W eksperymentach z modelem klimatu cząstki dymu meteorowego z takiej materii działają jako jądra i prowadzą do powstawania chmur z lodu wodnego na dużych wysokościach [@hartwick2019].'
      },
      {
        en: 'Low over the winter pole CO₂ also condenses into clouds, and some of it falls as snow [@hayne2012]. Water ice falls too: the Phoenix lidar recorded ice precipitating from night-time clouds [@whiteway2009], and simulations explain such snowfall by convection driven inside the clouds at night [@spiga2017].',
        pl: 'Nisko nad zimowym biegunem CO₂ również zamarza, tworząc chmury, a część opada jako śnieg [@hayne2012]. Opada też lód wodny: lidar sondy Phoenix zarejestrował opad lodu z nocnych chmur [@whiteway2009], a symulacje wyjaśniają go konwekcją rozwijającą się nocą wewnątrz chmur [@spiga2017].'
      }
    ]
  },
  shapes: {
    title: { en: 'Cloud shapes', pl: 'Kształty chmur' },
    paragraphs: [
      {
        en: 'Cloudspotting on Mars: Shapes, a Zooniverse project by M. Crismani, M. Slipski and A. Kleinböhl, asks volunteers to mark distinct cloud forms in ultraviolet images from MAVEN/IUVS [@cloudspotting-shapes]. The short descriptions below are ours, based on the project’s field guide. Imaging from Mars Global Surveyor had already catalogued lee waves and spiral clouds [@wang2002].',
        pl: 'Cloudspotting on Mars: Shapes, projekt na platformie Zooniverse prowadzony przez M. Crismaniego, M. Slipskiego i A. Kleinböhla, prosi wolontariuszy o zaznaczanie wyraźnych form chmur na ultrafioletowych zdjęciach z MAVEN/IUVS [@cloudspotting-shapes]. Poniższe krótkie opisy są nasze, na podstawie przewodnika projektu. Fale zawietrzne i chmury spiralne skatalogowano już wcześniej na zdjęciach z Mars Global Surveyor [@wang2002].'
      }
    ]
  },
  dust: {
    title: { en: 'Dust', pl: 'Pył' },
    paragraphs: [
      {
        en: 'Dust is raised in local and regional storms. Mars Orbiter Camera maps from 1999 show 783 of them, and half of the regional ones grew from the merging of local storms [@cantor2001]. In some years a storm encircles the planet. During the 2018 event, in Mars Year 34, the optical depth measured by Curiosity reached 8.5 [@guzewich2019].',
        pl: 'Pył unoszą burze lokalne i regionalne. Na mapach z kamery Mars Orbiter Camera z 1999 roku widać ich 783, a połowa regionalnych powstała z połączenia burz lokalnych [@cantor2001]. W niektórych latach burza obejmuje całą planetę. W 2018 roku, w 34. roku marsjańskim, grubość optyczna zmierzona przez łazik Curiosity sięgnęła 8,5 [@guzewich2019].'
      }
    ]
  }
};

/** The forms volunteers mark in Cloudspotting on Mars: Shapes (the project's own classes, described by us). */
export const SHAPES: { name: T; text: T }[] = [
  {
    name: { en: 'Disk (cap) clouds', pl: 'Chmury dyskowe (czapowe)' },
    text: { en: 'Compact bright patches, often over a volcano. A surface map helps to tell them from frost or craters.', pl: 'Zwarte jasne plamy, często nad wulkanem. Mapa powierzchni pomaga odróżnić je od szronu i kraterów.' }
  },
  {
    name: { en: 'Streak clouds', pl: 'Smugi' },
    text: { en: 'Long, narrow and nearly straight, of about the same width along their length.', pl: 'Długie, wąskie, niemal proste, o podobnej szerokości na całej długości.' }
  },
  {
    name: { en: 'Vortex clouds', pl: 'Chmury wirowe' },
    text: { en: 'Bands that curl inward into a spiral, unlike a single long bend.', pl: 'Pasma zwijające się do środka w spiralę, a nie tylko łagodnie wygięte.' }
  },
  {
    name: { en: 'Dotted clouds', pl: 'Chmury kropkowe' },
    text: { en: 'Fields of small patches without a preferred direction.', pl: 'Pola drobnych płatów bez wyróżnionego kierunku.' }
  },
  {
    name: { en: 'Gravity waves', pl: 'Fale grawitacyjne' },
    text: { en: 'Rows of roughly parallel bands, spaced along one direction.', pl: 'Rzędy w przybliżeniu równoległych pasm, ułożonych wzdłuż jednego kierunku.' }
  },
  {
    name: { en: 'Twilight clouds', pl: 'Chmury zmierzchowe' },
    text: {
      en: 'High clouds still lit beyond the day–night boundary. During the MY 34 dust storm IUVS saw such bands, more than 6,000 km long, past the evening terminator [@connour2020]. This app shows a few from 1–3 December 2025, before sunrise: a list checked by eye, not complete.',
      pl: 'Wysokie chmury wciąż oświetlone za granicą dnia i nocy. Podczas burzy pyłowej w MY 34 IUVS obserwował takie pasy, dłuższe niż 6000 km, za wieczornym terminatorem [@connour2020]. Aplikacja pokazuje kilka z 1–3 grudnia 2025 roku, sprzed wschodu Słońca: to lista sprawdzona wzrokowo, niekompletna.'
    }
  }
];

export type InstrumentId = 'marci' | 'exi' | 'mcs' | 'iuvs' | 'tes' | 'moc' | 'acs';

export interface InstrumentNote {
  id: InstrumentId;
  name: T;
  measures: T;
  /** Processing steps of this app, one short sentence or two each. */
  steps: T[];
  limitation: T;
  /** Count shown after the steps: a dataset and which of its statistics ({n} in `countText`). */
  count?: { dataset: string; key: 'images' | 'profiles'; text: T };
  archive: string;
  sources: T;
}

export const INSTRUMENT_NOTES: InstrumentNote[] = [
  {
    id: 'marci',
    name: { en: 'MARCI (Mars Color Imager), Mars Reconnaissance Orbiter', pl: 'MARCI (Mars Color Imager), Mars Reconnaissance Orbiter' },
    measures: {
      en: 'Wide-angle camera that images the planet daily in pole-to-pole swaths. Its 320 nm band is used to retrieve the column optical depth of water ice [@bell2009,@wolff2019].',
      pl: 'Szerokokątna kamera fotografująca codziennie planetę pasami od bieguna do bieguna. Z jej kanału 320 nm wyznacza się grubość optyczną kolumny lodu wodnego [@bell2009,@wolff2019].'
    },
    steps: [
      { en: 'The published daily maps (0.125°) are averaged 4 × 4 to the 0.5° grid.', pl: 'Opublikowane mapy dzienne (0,125°) są uśredniane 4 × 4 do siatki 0,5°.' },
      { en: 'Mars Year 36 is shown as a dataset. Mars Years 34–36 together form the seasonal climatology used by the Typical and Model gap modes and by the polar caps.', pl: 'Rok marsjański 36 jest pokazany jako zbiór danych. Lata 34–36 razem tworzą klimatologię sezonową używaną w trybach luk „Typowe” i „Model” oraz dla czap polarnych.' }
    ],
    limitation: {
      en: 'Historical data, not 2025 observations: the public ice-cloud archive ends on 26 December 2022 [@marci-maps]. From about Ls 79° to 133° of Mars Year 36 the published daily maps lack two longitude sectors, one of them over Tharsis, and there are none for Ls 133–142°.',
      pl: 'Dane historyczne, nie obserwacje z 2025 r.: publiczne archiwum map chmur kończy się 26 grudnia 2022 r. [@marci-maps]. Od ok. Ls 79° do 133° roku marsjańskiego 36 w publikowanych mapach dziennych brakuje dwóch sektorów długości, w tym jednego nad Tharsis, a dla Ls 133–142° map nie ma wcale.'
    },
    archive: 'https://asimov.msss.com/mro_marci_iceclouds/',
    sources: { en: 'Instrument, retrieval and data set [@bell2009,@wolff2019,@marci-maps].', pl: 'Instrument, metoda wyznaczania i zbiór danych [@bell2009,@wolff2019,@marci-maps].' }
  },
  {
    id: 'exi',
    name: { en: 'EXI (Emirates Exploration Imager), Emirates Mars Mission (Hope)', pl: 'EXI (Emirates Exploration Imager), Emirates Mars Mission (Hope)' },
    measures: {
      en: 'Images the whole disk of Mars through ultraviolet and visible filters at a range of local times [@jones2021,@amiri2022].',
      pl: 'Fotografuje całą tarczę Marsa przez filtry ultrafioletowe i widzialne o różnych porach lokalnych [@jones2021,@amiri2022].'
    },
    steps: [
      { en: 'F320 (320 nm) images are projected pixel by pixel using their latitude and longitude backplanes.', pl: 'Zdjęcia F320 (320 nm) są rzutowane piksel po pikselu na podstawie dołączonych map szerokości i długości.' },
      { en: 'Each pixel is divided by the image’s median brightness for the same viewing geometry (bins of incidence × emission angle, |lat| < 50°).', pl: 'Każdy piksel jest dzielony przez medianę jasności zdjęcia dla tej samej geometrii obserwacji (przedziały kąta padania × kąta emisji, |szer.| < 50°).' },
      { en: 'Ice clouds are bright over the UV-dark surface, so the result is a relative cloud index. It is not a calibrated optical depth. Zero is the typical brightness for that view, so thin haze over the whole disk does not show.', pl: 'Chmury lodowe są jasne na tle ciemnej w UV powierzchni, więc wynikiem jest względny wskaźnik zachmurzenia. Nie jest to skalibrowana grubość optyczna. Zero to typowa jasność dla danej geometrii, więc cienkiej mgły na całej tarczy nie widać.' }
    ],
    limitation: {
      en: 'A relative, dimensionless brightness index. Frost and the polar caps are also bright in the ultraviolet.',
      pl: 'Względny, bezwymiarowy wskaźnik jasności. Szron i czapy polarne również są jasne w ultrafiolecie.'
    },
    count: { dataset: 'exi-2025', key: 'images', text: { en: 'Images used in this period: {n}.', pl: 'Liczba zdjęć użytych w tym okresie: {n}.' } },
    archive: 'https://sdc.emiratesmarsmission.ae/',
    sources: { en: 'Instrument, mission and data archive [@jones2021,@amiri2022,@emm-sdc].', pl: 'Instrument, misja i archiwum danych [@jones2021,@amiri2022,@emm-sdc].' }
  },
  {
    id: 'mcs',
    name: { en: 'MCS (Mars Climate Sounder), Mars Reconnaissance Orbiter', pl: 'MCS (Mars Climate Sounder), Mars Reconnaissance Orbiter' },
    measures: {
      en: 'Infrared radiometer that views the limb. The instrument team retrieves vertical profiles of temperature, dust and water-ice opacity, to about 80–90 km for temperature [@mccleese2007,@kleinbohl2009].',
      pl: 'Radiometr podczerwieni patrzący na krawędź tarczy. Zespół instrumentu wyznacza pionowe profile temperatury oraz nieprzezroczystości pyłu i lodu wodnego, dla temperatury do ok. 80–90 km [@mccleese2007,@kleinbohl2009].'
    },
    steps: [
      { en: 'Daytime profiles (09–19 local time) give the water-ice and dust column opacities.', pl: 'Profile dzienne (09–19 czasu lokalnego) dają kolumnowe grubości optyczne lodu wodnego i pyłu.' },
      { en: 'The values are spread onto the grid with a Gaussian kernel of 1.6°.', pl: 'Wartości są rozkładane na siatkę jądrem Gaussa o szerokości 1,6°.' },
      { en: 'The CO₂ layer uses all profiles: the smallest margin between temperature and the CO₂ frost point [@james1992].', pl: 'Warstwa CO₂ korzysta ze wszystkich profili: liczy się najmniejszy zapas temperatury nad punktem szronu CO₂ [@james1992].' },
      { en: 'The Cloud heights view shows the profiles themselves: daily zonal means in bins of 3° latitude × 2 km height (day and night), hatched where the air is cold enough for CO₂ to freeze.', pl: 'Widok „Wysokość chmur” pokazuje same profile: dzienne średnie strefowe w przedziałach 3° szerokości × 2 km wysokości (dzień i noc), z kreskowaniem tam, gdzie powietrze jest dość zimne, by CO₂ zamarzał.' }
    ],
    limitation: {
      en: 'Measurements follow narrow orbit tracks, so each day covers a small part of the planet. Column values are infrared opacities, not the UV optical depth from MARCI.',
      pl: 'Pomiary biegną wąskimi śladami orbit, więc każdego dnia obejmują niewielką część planety. Wartości kolumnowe to grubości optyczne w podczerwieni, a nie grubość optyczna w UV z MARCI.'
    },
    count: { dataset: 'mcs-2025', key: 'profiles', text: { en: 'Daytime profiles used in this period: {n}.', pl: 'Liczba profili dziennych użytych w tym okresie: {n}.' } },
    archive: 'https://atmos.nmsu.edu/data_and_services/atmospheres_data/MARS/mcs.html',
    sources: { en: 'Instrument, retrieval and data set [@mccleese2007,@kleinbohl2009,@mcs-ddr].', pl: 'Instrument, metoda wyznaczania i zbiór danych [@mccleese2007,@kleinbohl2009,@mcs-ddr].' }
  },
  {
    id: 'iuvs',
    name: { en: 'IUVS (Imaging Ultraviolet Spectrograph), MAVEN', pl: 'IUVS (Imaging Ultraviolet Spectrograph), MAVEN' },
    measures: {
      en: 'Ultraviolet spectrograph that scans its slit across the disk near the top of each orbit and records a spectrum for every pixel [@jakosky2015,@mcclintock2015]. Optical depths of ice and dust can be retrieved from such data [@connour2024]; the index used here is simpler.',
      pl: 'Spektrograf ultrafioletowy, który w pobliżu apocentrum każdej orbity przesuwa szczelinę po tarczy i zapisuje widmo dla każdego piksela [@jakosky2015,@mcclintock2015]. Z takich danych można wyznaczać grubości optyczne lodu i pyłu [@connour2024]; użyty tu wskaźnik jest prostszy.'
    },
    steps: [
      { en: 'Apoapse mid-UV scans. Radiance is averaged over 280–315 nm, where ice is bright and ozone absorbs only weakly at low latitudes.', pl: 'Skany w średnim UV z apocentrum. Radiancja jest uśredniana w zakresie 280–315 nm, gdzie lód jest jasny, a ozon na niskich szerokościach pochłania słabo.' },
      { en: 'Each orbit is normalised by a fitted surface model of Minnaert type [@minnaert1941], log I = a + k·log cos(SZA) + m·log cos(EMA) plus quadratic terms, refitted without the bright (cloudy) pixels.', pl: 'Każda orbita jest normalizowana dopasowanym modelem powierzchni typu Minnaerta [@minnaert1941], log I = a + k·log cos(SZA) + m·log cos(EMA) z wyrazami kwadratowymi, dopasowywanym ponownie bez jasnych (pochmurnych) pikseli.' },
      { en: 'A per-orbit flat field across the 50 slit pixels (the median ratio to the surface model at each pixel, about 10% peak to peak) is divided out to remove stripes along the scans. It can also remove a little of any smooth haze gradient across a scan.', pl: 'Dla każdej orbity dzielimy przez płaskie pole wzdłuż 50 pikseli szczeliny (mediana stosunku do modelu powierzchni w każdym pikselu, ok. 10% międzyszczytowo), co usuwa pasy wzdłuż skanów. Może to też usunąć część łagodnego gradientu mgły w poprzek skanu.' },
      { en: 'Neighbouring swaths overlap. One gain per swath is fitted from the overlaps (at most ±10%) and divided out. A further per-swath correction for narrow slit stripes (at most ±8%) is applied only where both halves of a swath show them. Together these can also remove real brightness differences between swaths and thin features that run along a scan.', pl: 'Sąsiednie pasy częściowo się pokrywają. Z nakładek dopasowuje się po jednym wzmocnieniu na pas (najwyżej ±10%) i dzieli przez nie dane. Dodatkową poprawkę wąskich pasów szczeliny w obrębie pojedynczego skanu (najwyżej ±8%) stosuje się tylko tam, gdzie widać je w obu jego połowach. Zabiegi te mogą też usunąć rzeczywiste różnice jasności między skanami i cienkie struktury biegnące wzdłuż skanu.' },
      { en: 'Where swaths overlap, pixels near a swath edge (the outer 8 slit pixels, the first and last 6 scan steps) get less weight. This blends the overlap and can smooth small structure there.', pl: 'Tam, gdzie pasy się pokrywają, piksele przy brzegu pasa (8 skrajnych pikseli szczeliny, 6 pierwszych i ostatnich kroków skanu) mają mniejszą wagę. Wygładza to przejście i może rozmyć drobne struktury w tym miejscu.' },
      { en: 'The edges of each scan and the rim of the disk (SZA > 72°, EMA > 66°) are dropped, because they came out too bright and looked like clouds.', pl: 'Krawędzie każdego skanu i obrzeże tarczy (SZA > 72°, EMA > 66°) są odrzucane, bo wychodziły za jasne i wyglądały jak chmury.' },
      { en: 'Each pixel fills the grid cells inside its corner coordinates.', pl: 'Każdy piksel wypełnia komórki siatki leżące wewnątrz jego narożników.' },
      { en: 'Seams 1–2 cells wide between scans are filled with the mean of the observed neighbours and shown as observed.', pl: 'Szwy o szerokości 1–2 komórek między skanami wypełnia się średnią z obserwowanych sąsiadów i pokazuje jako zaobserwowane.' },
      { en: 'Two orbits a day are used, and each day is divided by its own median over 50°S–50°N.', pl: 'Używane są dwie orbity dziennie, a każdy dzień dzieli się przez jego własną medianę z pasa 50°S–50°N.' },
      { en: 'Shot by shot (the default view of this dataset) shows each scan on its own, without the other one of its day. A scan takes about an hour, so it is not a single instant, and it covers less than a day. The daily map merges the two scans, about 11 hours apart.', pl: 'Tryb „zdjęcie po zdjęciu” (domyślny dla tego zbioru) pokazuje każdy skan osobno, bez drugiego skanu z tego dnia. Skan trwa około godziny, więc nie jest jedną chwilą, i obejmuje mniej niż cały dzień. Mapa dzienna łączy dwa skany odległe o około 11 godzin.' }
    ],
    limitation: {
      en: 'A relative index, coarser than EXI; faint darker seams can remain between scans. The value 1 means this orbit’s typical surface between 50°S and 50°N, re-centred on the day’s median, so disk-wide hazes and clouds near the terminator are partly removed. At high latitudes ozone absorption at 280–315 nm can dim clouds. Only the last two months before contact with MAVEN was lost [@nasa-maven2025] are included: 1 October to 5 December 2025, with no data on 5–6 November.',
      pl: 'Wskaźnik względny, o mniejszej rozdzielczości niż EXI; między skanami mogą zostać słabe, ciemniejsze szwy. Wartość 1 oznacza typową powierzchnię danej orbity między 50°S a 50°N, wycentrowaną na medianie dnia, więc mgły obejmujące całą tarczę i chmury przy terminatorze są częściowo usuwane. Na wysokich szerokościach pochłanianie przez ozon w zakresie 280–315 nm może przyciemniać chmury. Uwzględniono tylko ostatnie dwa miesiące przed utratą łączności z MAVEN [@nasa-maven2025]: od 1 października do 5 grudnia 2025 r., bez danych z 5–6 listopada.'
    },
    count: { dataset: 'iuvs-2025', key: 'images', text: { en: 'Orbits used in this period: {n}.', pl: 'Liczba orbit użytych w tym okresie: {n}.' } },
    archive: 'https://atmos.nmsu.edu/data_and_services/atmospheres_data/MAVEN/maven_iuvs.html',
    sources: { en: 'Mission, instrument and data set [@jakosky2015,@mcclintock2015,@iuvs-l1b].', pl: 'Misja, instrument i zbiór danych [@jakosky2015,@mcclintock2015,@iuvs-l1b].' }
  }
  ,{
    id: 'tes',
    name: { en: 'TES (Thermal Emission Spectrometer), Mars Global Surveyor', pl: 'TES (Thermal Emission Spectrometer), Mars Global Surveyor' },
    measures: {
      en: 'Infrared spectrometer looking down at the surface; column optical depths of dust and water ice are retrieved from its spectra [@christensen2001,@smith2004,@tes-pds].',
      pl: 'Spektrometr podczerwieni patrzący w dół na powierzchnię; z jego widm wyznacza się kolumnowe grubości optyczne pyłu i lodu wodnego [@christensen2001,@smith2004,@tes-pds].'
    },
    steps: [
      { en: 'Single retrievals of 1–31 January 2001 (MY25, Ls 97–111) from the PDS bundle: water-ice absorption optical depth at 12.1 µm and dust absorption optical depth at 9.3 µm; scattering is not modelled. Daytime only, about 14:00.', pl: 'Pojedyncze obserwacje z 1–31 stycznia 2001 r. (MY25, Ls 97–111) z pakietu PDS: absorpcyjna grubość optyczna lodu wodnego przy 12,1 µm i pyłu przy 9,3 µm; bez modelowania rozpraszania. Tylko dzień, około 14:00.' },
      { en: 'Retrievals with an uncertainty above 0.1 are dropped (829 of this month).', pl: 'Obserwacje o niepewności powyżej 0,1 są odrzucane (829 w tym miesiącu).' },
      { en: 'Gridding: each 0.5° cell takes a weighted mean of the retrievals within 1.5° of its centre (weights from distance and uncertainty). A negative mean is stored as 0. Tracks are therefore drawn about 3° wide, although the instrument saw only a few km.', pl: 'Siatkowanie: każda komórka 0,5° dostaje średnią ważoną obserwacji oddalonych od jej środka o najwyżej 1,5° (wagi z odległości i niepewności). Ujemna średnia jest zapisywana jako 0. Ślady mają więc na mapie ok. 3° szerokości, choć instrument widział tylko kilka km.' },
      { en: 'No gap is filled in the data and no other day is borrowed. The polar caps drawn are the MARCI MY34–36 seasonal average, not a TES observation.', pl: 'W danych nie wypełnia się żadnej luki i nie pożycza się innych dni. Rysowane czapy polarne to sezonowa średnia MARCI z MY34–36, nie obserwacja TES.' }
    ],
    limitation: {
      en: 'About 11% of the map cells a day, in narrow daytime tracks. Absorption optical depth in the infrared is not comparable with the UV optical depth of MARCI or with the MCS column opacities. One month as a sample.',
      pl: 'Około 11% komórek mapy dziennie, w wąskich dziennych śladach. Absorpcyjnej grubości optycznej w podczerwieni nie można porównywać z grubością w UV z MARCI ani z kolumnową z MCS. Jeden miesiąc jako próbka.'
    },
    count: { dataset: 'tes-my25', key: 'profiles', text: { en: 'Retrievals used in this period: {n}.', pl: 'Liczba obserwacji użytych w tym okresie: {n}.' } },
    archive: 'https://atmos.nmsu.edu/PDS/data/PDS4/mgs_tes_atmos_dust-ice/',
    sources: { en: 'Instrument and data set [@christensen2001,@tes-pds].', pl: 'Instrument i zbiór danych [@christensen2001,@tes-pds].' }
  },
  {
    id: 'moc',
    name: { en: 'MOC (Mars Orbiter Camera), Mars Global Surveyor', pl: 'MOC (Mars Orbiter Camera), Mars Global Surveyor' },
    measures: {
      en: 'Wide-angle cameras imaging the planet daily through red and blue filters [@malin2001]; Wang and Ingersoll assembled daily global maps from them [@wang2002,@mgs-mdgm].',
      pl: 'Szerokokątne kamery fotografujące codziennie planetę przez filtry czerwony i niebieski [@malin2001]; Wang i Ingersoll złożyli z nich dzienne mapy globalne [@wang2002,@mgs-mdgm].'
    },
    steps: [
      { en: 'The published daily maps of January 2001 are used with the authors’ own colours: red (575–625 nm), blue (400–450 nm), green made from them.', pl: 'Używamy opublikowanych map dziennych ze stycznia 2001 r. z kolorami autorów: czerwony (575–625 nm), niebieski (400–450 nm), zielony z nich wyprowadzony.' },
      { en: 'Gridding: 0.25° cells; below 60° latitude an average of the equatorial map, poleward of it a resampling of the polar maps. Cells without data stay empty.', pl: 'Siatkowanie: komórki 0,25°; poniżej 60° szerokości średnia z mapy równikowej, bliżej biegunów przepróbkowanie map polarnych. Komórki bez danych zostają puste.' },
      { en: 'The maps give a solar longitude and no date: day N is shown as N January 2001 (agreement in Ls within 0.23°).', pl: 'Mapy podają długość Słońca, a nie datę: dzień N jest pokazany jako N stycznia 2001 (zgodność Ls z dokładnością do 0,23°).' }
    ],
    limitation: {
      en: 'Pictures, not a measurement. There is a brightness step at 60° latitude, gaps between orbits, no data in the southern polar night and no north polar part on 31 January. White can be frost or polar cap, not only cloud. One month as a sample.',
      pl: 'Obrazy, nie pomiar. Widać skok jasności na szerokości 60°, luki między orbitami, brak danych w nocy polarnej na południu i brak północnej części polarnej 31 stycznia. Biały może być szronem lub czapą polarną, nie tylko chmurą. Jeden miesiąc jako próbka.'
    },
    archive: 'https://doi.org/10.7910/DVN/WWRT1V',
    sources: { en: 'Camera, method and data set [@malin2001,@wang2002,@mgs-mdgm].', pl: 'Kamera, metoda i zbiór danych [@malin2001,@wang2002,@mgs-mdgm].' }
  },
  {
    id: 'acs',
    name: { en: 'ACS (Atmospheric Chemistry Suite), mid-infrared channel, ExoMars Trace Gas Orbiter', pl: 'ACS (Atmospheric Chemistry Suite), kanał średniej podczerwieni, ExoMars Trace Gas Orbiter' },
    measures: {
      en: 'Watches the Sun through the atmosphere at the terminator (solar occultation). From this come profiles of the extinction by particles and, where water ice is detected, the size of its particles [@stcherbinine2020,@stcherbinine2022].',
      pl: 'Obserwuje Słońce przez atmosferę na terminatorze (zakrycia Słońca). Daje to profile ekstynkcji cząstek, a tam, gdzie wykryto lód wodny, także wielkość jego cząstek [@stcherbinine2020,@stcherbinine2022].'
    },
    steps: [
      { en: 'The published profiles [@acs-data] are converted to JSON and cut to the dates of the sample: 9 profiles on 9 days, 24 November to 5 December 2025. Values are only rounded; nothing is smoothed, resampled or detected anew.', pl: 'Opublikowane profile [@acs-data] są konwertowane do JSON i przycinane do dat próbki: 9 profili z 9 dni, od 24 listopada do 5 grudnia 2025 r. Wartości są tylko zaokrąglane; niczego nie wygładzamy, nie przeliczamy na inne poziomy ani nie wykrywamy na nowo.' },
      { en: 'Each profile is a ring at its place and a chart of extinction at 3.2 µm against height above the surface, with the uncertainties of the source. No map is made from them. The converted file and the chart are CC BY-SA 4.0, like the data.', pl: 'Każdy profil to pierścień w swoim miejscu i wykres ekstynkcji przy 3,2 µm w funkcji wysokości nad powierzchnią, z niepewnościami źródła. Nie powstaje z nich mapa. Skonwertowany plik i wykres są na licencji CC BY-SA 4.0, tak jak dane.' }
    ],
    limitation: {
      en: 'Few points, often near the poles: 9 profiles, 5 of them poleward of 70°. A profile says nothing about its surroundings. The extinction is from dust and ice together. That heights are above the surface is stated in the 2022 paper [@stcherbinine2022], not in the data files.',
      pl: 'Niewiele punktów, często blisko biegunów: 9 profili, z czego 5 powyżej 70° szerokości. Profil nie mówi nic o okolicy. Ekstynkcja pochodzi od pyłu i lodu łącznie. O tym, że wysokości liczone są od powierzchni, mówi praca z 2022 r. [@stcherbinine2022], a nie pliki z danymi.'
    },
    archive: 'https://doi.org/10.5281/zenodo.24943834',
    sources: { en: 'A. Stcherbinine & G. Petzold (2026), TGO/ACS MIR data set, CC BY-SA 4.0 [@acs-data].', pl: 'A. Stcherbinine & G. Petzold (2026), zbiór danych TGO/ACS MIR, CC BY-SA 4.0 [@acs-data].' }
  }
];

/** Products derived from more than one source, or shown only as pictures. */
export const PRODUCT_NOTES: { name: T; steps: T[]; limitation: T }[] = [
  {
    name: { en: 'IUVS UV colour pictures', pl: 'Obrazy IUVS w barwach UV' },
    steps: [
      { en: 'The same apoapse scans are shown as daily false-colour pictures. Three mid-UV bands (red 285–312 nm, green 250–280 nm, blue 205–245 nm) are projected onto the map.', pl: 'Te same skany z apocentrum są pokazane jako dzienne obrazy w fałszywych barwach. Na mapę rzutowane są trzy pasma średniego UV (czerwone 285–312 nm, zielone 250–280 nm, niebieskie 205–245 nm).' },
      { en: 'Each orbit is stretched separately (log radiance, percentile clip, partial histogram equalisation). The colour weights, a fixed tan tint and a white limb tint were chosen for the look.', pl: 'Każda orbita jest rozciągana osobno (logarytm radiancji, obcięcie percentyli, częściowe wyrównanie histogramu). Wagi barw, stały beżowy odcień i biały odcień brzegu tarczy dobrano ze względu na wygląd.' },
      { en: 'Per orbit and colour channel, the median pattern along the slit is removed and one gain per swath is fitted from the overlaps (at most ±10%). Where swaths overlap, interior pixels are preferred to edge pixels. This can also remove real gradients along the slit and real differences between swaths.', pl: 'Dla każdej orbity i kanału barwnego usuwa się medianowy wzorzec wzdłuż szczeliny i dopasowuje z nakładek po jednym wzmocnieniu na pas (najwyżej ±10%). Tam, gdzie pasy się pokrywają, piksele ze środka pasa mają pierwszeństwo przed brzegowymi. Może to też usunąć rzeczywiste gradienty wzdłuż szczeliny i różnice między pasami.' },
      { en: 'Colour fades to neutral at solar zenith angles of 55–75°.', pl: 'Barwa przechodzi w neutralną przy kątach zenitalnych Słońca 55–75°.' },
      { en: 'Gaps of up to 14 cells (about 3.5°) between scans are interpolated and shown as observed.', pl: 'Luki do 14 komórek (około 3,5°) między skanami są interpolowane i pokazywane jako zaobserwowane.' },
      { en: 'The style follows the images of Cloudspotting on Mars: Shapes [@cloudspotting-shapes].', pl: 'Styl wzorowany jest na obrazach z projektu Cloudspotting on Mars: Shapes [@cloudspotting-shapes].' }
    ],
    limitation: {
      en: 'Display imagery, not a measurement. Colours are not comparable between days and there is no numeric scale. Bright, bluish-white patches are usually ice cloud or haze and the tan background is the surface. Purple tints, which can come from ozone absorption, are muted towards the terminator and poles.',
      pl: 'Obraz poglądowy, a nie pomiar. Barw nie można porównywać między dniami i nie ma skali liczbowej. Jasne, białoniebieskie plamy to zwykle chmury lodowe lub mgła, a beżowe tło to powierzchnia. Fioletowe odcienie, które mogą pochodzić z pochłaniania przez ozon, są stłumione w stronę terminatora i biegunów.'
    }
  },
  {
    name: { en: 'Cloud shapes: automatic detection', pl: 'Kształty chmur: automatyczne wykrywanie' },
    steps: [
      { en: 'KMD Labs detects disk clouds and gravity-wave fields automatically, using the shape definitions of Cloudspotting on Mars: Shapes [@cloudspotting-shapes]. These are not the labels of the project’s volunteers.', pl: 'KMD Labs automatycznie wykrywa chmury dyskowe i pola fal grawitacyjnych według definicji kształtów z projektu Cloudspotting on Mars: Shapes [@cloudspotting-shapes]. To nie są oznaczenia wolontariuszy tego projektu.' },
      { en: 'Disk clouds are sought in MRO MARCI, MAVEN IUVS and Hope EXI maps; gravity waves only in MARCI, at 30–62° latitude, because the UV maps are too coarse to resolve them.', pl: 'Chmur dyskowych szuka się na mapach MRO MARCI, MAVEN IUVS i Hope EXI, a fal grawitacyjnych tylko w danych MARCI, na szerokościach 30–62°, bo mapy UV są na to zbyt mało szczegółowe.' },
      { en: 'The occurrence maps give, for 2° cells, the share of analysable days in 2017–2022 with a detected shape covering the cell (MARCI, about 15:00 local time). Cells with fewer than 10 such days are marked as no data.', pl: 'Mapy częstości podają dla komórek 2° część dni z lat 2017–2022 nadających się do analizy, w których wykryty kształt obejmował komórkę (MARCI, około 15:00 czasu lokalnego). Komórki z mniej niż 10 takimi dniami są oznaczone jako brak danych.' },
      { en: 'In a blind test two AI judges accepted 65 of 66 disk detections and 23 of 26 wave detections. The figure is probably somewhat optimistic, and no scientist has checked the detections.', pl: 'W ślepym teście dwóch sędziów AI uznało 65 z 66 wykrytych dysków i 23 z 26 pól fal. To raczej nieco zawyżony wynik, a detekcji nie sprawdził żaden naukowiec.' },
      { en: 'Twilight clouds are listed separately, for the MAVEN datasets only. In IUVS apoapse mid-UV scans (295–312 nm) of 1 October – 5 December 2025, brightness rising again beyond the day–night boundary, behind darker sky, was picked out by code and then checked by eye by AI. Shown are 6 clouds on 1–3 December 2025, all before sunrise; one more, less distinct, was left out. Outlines and pictures lie where the line of sight meets the ground.', pl: 'Chmury zmierzchowe mają osobną listę, tylko dla zbiorów MAVEN. W skanach IUVS z apocentrum w średnim UV (295–312 nm) z okresu 1 października – 5 grudnia 2025 kod wyszukał jasność, która znów rośnie za granicą dnia i nocy, za ciemniejszym niebem, a potem AI sprawdziła ją wzrokowo. Pokazanych jest 6 chmur z 1–3 grudnia 2025, wszystkie przed wschodem Słońca; jedną, mniej wyraźną, pominięto. Obrysy i obrazy leżą tam, gdzie linia widzenia trafia w grunt.' },
      { en: 'Their height is a lower limit: the least altitude at which the line of sight is in sunlight, with only the solid planet casting the shadow. It was not measured, and these bands cannot tell water ice from dust or CO₂ ice.', pl: 'Ich wysokość to dolna granica: najmniejsza wysokość, na której linia widzenia jest w świetle Słońca, gdy cień rzuca tylko sama planeta. Nie jest to pomiar, a te pasma nie pozwalają odróżnić lodu wodnego od pyłu ani lodu CO₂.' }
    ],
    limitation: {
      en: 'Shapes are missed, mostly near gaps between scans and inside the summer cloud belt, so the occurrence shares are lower bounds. Streak, dotted and vortex clouds are not detected. The twilight list is far from complete: a cloud that joins the bright day side without a darker gap cannot be found this way, scans reach past the boundary only in places, and a day without a listed cloud is not a day without one. No frequency can be drawn from it.',
      pl: 'Część kształtów umyka, głównie przy lukach między skanami i w letnim pasie chmur, więc częstości są zaniżone. Smug ani chmur kropkowych i wirowych nie wykrywamy. Lista chmur zmierzchowych jest daleka od kompletnej: chmury łączącej się z jasną stroną dzienną bez ciemniejszej przerwy nie da się tak znaleźć, skany tylko miejscami sięgają za tę granicę, a dzień bez chmury na liście nie oznacza dnia bez chmur. Nie da się z niej wyznaczyć częstości.'
    }
  },
  {
    name: { en: 'Mars Express VMC photos', pl: 'Zdjęcia VMC z Mars Express' },
    steps: [
      { en: '24 calibrated colour pictures from 19 days, 6 November to 5 December 2025, from the ESA archive of the Visual Monitoring Camera [@vmc-psa].', pl: '24 skalibrowane kolorowe zdjęcia z 19 dni, od 6 listopada do 5 grudnia 2025 r., z archiwum ESA kamery Visual Monitoring Camera [@vmc-psa].' },
      { en: 'The pictures can be laid under the cloud maps, and are also a dataset of their own: one map per day at 8 cells per degree (7 km at the equator), where overlapping pictures give way to the one seen more from above. One camera pixel is about 11 km at the centre of the disc, 6.6 km on 29 November and 3 km in the close view of 18 November. The pictures cover mostly the northern hemisphere, about 6–16% of the cells a day.', pl: 'Zdjęcia można położyć pod mapami chmur, a osobno tworzą też własny zbiór: jedną mapę na dzień, 8 komórek na stopień (7 km na równiku), gdzie przy nakładaniu się zostaje to widziane bardziej z góry. Jeden piksel kamery to około 11 km w środku tarczy, 6,6 km 29 listopada i 3 km w zbliżeniu z 18 listopada. Zdjęcia obejmują głównie półkulę północną, około 6–16% komórek dziennie.' },
      { en: 'Where each picture lies comes from ESA’s SPICE kernels: the spacecraft’s orbit and attitude and the camera’s mounting [@mex-spice]. KMD Labs measured a further correction of about 1° to the mounting from surface markings, one value for all pictures, and takes each picture 10 seconds before its label time, as the camera’s calibration found [@hernandez-vmc2024]. Each picture is then projected onto the map with the MOLA relief, with a single interpolation.', pl: 'Położenie każdego zdjęcia wynika z plików SPICE agencji ESA: orbity i orientacji sondy oraz zamocowania kamery [@mex-spice]. KMD Labs wyznaczyło ze szczegółów powierzchni dodatkową poprawkę zamocowania, około 1°, jedną dla wszystkich zdjęć, i przyjmuje, że każde zrobiono 10 sekund przed czasem z etykiety, jak wykazała kalibracja kamery [@hernandez-vmc2024]. Potem każde zdjęcie jest rzutowane na mapę z uwzględnieniem rzeźby terenu MOLA, z jedną interpolacją.' },
      { en: 'Each picture is kept where the surface is seen at up to 65° from the vertical (77° for 13 November, which adds the cloud over Elysium Mons) and the Sun is less than 80° from it. Brightness is mildly evened for the Sun’s height, and a little of the haze brightness towards the edge is subtracted. Nothing is sharpened or added.', pl: 'Ze zdjęcia zostaje obszar widziany pod kątem do 65° od pionu (77° dla 13 listopada, co dodaje chmurę nad Elysium Mons), gdzie Słońce jest mniej niż 80° od pionu. Jasność jest lekko wyrównana względem wysokości Słońca, a przy brzegu odejmuje się część jasności mgły. Niczego nie wyostrzamy ani nie dodajemy.' },
      { en: 'Checked against surface markings, the median offset is about 13 km over 22 pictures; each of them is within 23 km except 26 November (61 km), where many patches do not match. Two thin crescents of 6 and 25 November have too little surface to check: only the planet’s edge, which agrees to within a camera pixel. At volcanoes and craters checked separately most offsets are a few tens of km; two matches near Olympus Mons come out about 140–240 km and are not trusted.', pl: 'Sprawdzona względem szczegółów powierzchni mediana przesunięcia to około 13 km dla 22 zdjęć; każde z nich mieści się w 23 km poza 26 listopada (61 km), gdzie wiele fragmentów nie daje się dopasować. Dwa wąskie sierpy z 6 i 25 listopada mają za mało powierzchni do sprawdzenia: tylko brzeg tarczy, zgodny w granicach piksela kamery. Przy osobno sprawdzanych wulkanach i kraterach większość przesunięć to kilkadziesiąt km; dwa dopasowania w okolicy Olympus Mons wychodzą około 140–240 km i nie są wiarygodne.' }
    ],
    limitation: {
      en: 'The placement holds for the surface; a cloud high above it may appear shifted by tens of km. The photos show visible light and a moment in time, the maps mostly ultraviolet and a whole day: the two do not always show the same clouds.',
      pl: 'Położenie dotyczy powierzchni; chmura wysoko nad nią może być przesunięta o dziesiątki km. Zdjęcia pokazują światło widzialne i jedną chwilę, a mapy głównie ultrafiolet i cały dzień: nie zawsze widać na nich te same chmury.'
    }
  },
  {
    name: { en: 'Mix UV: EXI + IUVS', pl: 'Mix UV: EXI + IUVS' },
    steps: [
      { en: 'IUVS is quantile-mapped onto the EXI scale, fitted only on dates and cells seen by both.', pl: 'IUVS dopasowuje się kwantylowo do skali EXI, wyłącznie na datach i komórkach widzianych przez oba instrumenty.' },
      { en: 'Where both observed, the value is a weighted mean (0.65 EXI, 0.35 IUVS). Before 6 November 2025 the map is IUVS only.', pl: 'Gdzie obserwowały oba, wartość jest średnią ważoną (0,65 EXI, 0,35 IUVS). Przed 6 listopada 2025 r. mapa pochodzi tylko z IUVS.' }
    ],
    limitation: { en: 'Different local times are combined into one day.', pl: 'Łączy w jednym dniu różne pory lokalne.' }
  },
  {
    name: { en: 'Merged: EXI + MCS', pl: 'Połączone: EXI + MCS' },
    steps: [
      { en: 'EXI is used where it observed; elsewhere, MCS water ice quantile-mapped onto the EXI scale. Dust and the CO₂ index come from MCS.', pl: 'Tam, gdzie obserwował EXI, używa się jego danych; gdzie indziej lodu wodnego z MCS dopasowanego kwantylowo do skali EXI. Pył i wskaźnik CO₂ pochodzą z MCS.' },
      { en: 'The share of each source on a given day is reported on the map.', pl: 'Na mapie podany jest udział każdego źródła w danym dniu.' }
    ],
    limitation: { en: 'Ultraviolet and infrared on one relative scale: compare patterns, not amounts.', pl: 'Ultrafiolet i podczerwień na jednej skali względnej: można porównywać wzorce, nie ilości.' }
  }
];

/** Rows of the dataset table, in reading order. */
export const DATASET_ROWS: { id: string; quantity: T }[] = [
  { id: 'tes-my25', quantity: { en: 'Water-ice (12.1 µm) and dust (9.3 µm) infrared absorption optical depth', pl: 'Absorpcyjna grubość optyczna w podczerwieni: lód wodny (12,1 µm) i pył (9,3 µm)' } },
  { id: 'moc-my25', quantity: { en: 'Colour picture, no numbers', pl: 'Obraz barwny, bez wartości' } },
  { id: 'marci-my36', quantity: { en: 'Water-ice column optical depth at 320 nm', pl: 'Kolumnowa grubość optyczna lodu wodnego przy 320 nm' } },
  { id: 'exi-2025', quantity: { en: 'Relative UV cloud index (320 nm)', pl: 'Względny wskaźnik zachmurzenia w UV (320 nm)' } },
  { id: 'mcs-2025', quantity: { en: 'Infrared water-ice and dust column opacity; CO₂ condition index', pl: 'Kolumnowa grubość optyczna lodu i pyłu w podczerwieni; wskaźnik warunków CO₂' } },
  { id: 'iuvs-2025', quantity: { en: 'Relative UV cloud index (280–315 nm)', pl: 'Względny wskaźnik zachmurzenia w UV (280–315 nm)' } },
  { id: 'iuvs-color-2025', quantity: { en: 'False-colour picture, no numbers', pl: 'Obraz w fałszywych barwach, bez wartości' } },
  { id: 'vmc-2025', quantity: { en: 'Visible-light photograph, no numbers', pl: 'Zdjęcie w świetle widzialnym, bez wartości' } },
  { id: 'acs-2025', quantity: { en: 'Vertical profiles of aerosol extinction at single places; no map', pl: 'Pionowe profile ekstynkcji aerozolu w pojedynczych miejscach; bez mapy' } },
  { id: 'mix-uv-2025', quantity: { en: 'Relative UV cloud index', pl: 'Względny wskaźnik zachmurzenia w UV' } },
  { id: 'mix-2025', quantity: { en: 'Relative cloud index; MCS dust and CO₂ index', pl: 'Względny wskaźnik zachmurzenia; pył i wskaźnik CO₂ z MCS' } }
];

export const LAYERS: { id: 'h2o' | 'co2' | 'dust' | 'daynight'; name: T; shown: T; sources: T; reading: T }[] = [
  {
    id: 'h2o',
    name: { en: 'Water ice', pl: 'Lód wodny' },
    shown: { en: 'Optical depth at 320 nm (MARCI), infrared column opacity (MCS), absorption optical depth at 12.1 µm (TES), or a relative UV index (EXI, IUVS, merged).', pl: 'Grubość optyczna przy 320 nm (MARCI), grubość optyczna kolumny w podczerwieni (MCS), absorpcyjna grubość optyczna przy 12,1 µm (TES) albo względny wskaźnik UV (EXI, IUVS, zbiory łączone).' },
    sources: { en: 'MARCI, EXI, IUVS, MCS, TES', pl: 'MARCI, EXI, IUVS, MCS, TES' },
    reading: { en: 'EXI and IUVS values are relative indices, not amounts of ice.', pl: 'Wartości EXI i IUVS to wskaźniki względne, a nie ilości lodu.' }
  },
  {
    id: 'co2',
    name: { en: 'CO₂ ice conditions', pl: 'Warunki dla lodu CO₂' },
    shown: { en: '(3 K − smallest margin above the CO₂ frost point) / 6 K, clipped to 0–1, from MCS temperature profiles [@james1992].', pl: '(3 K − najmniejszy zapas nad punktem szronu CO₂) / 6 K, obcięte do 0–1, z profili temperatury MCS [@james1992].' },
    sources: { en: 'MCS, also in Merged', pl: 'MCS, także w zbiorze łączonym' },
    reading: { en: 'This is not a cloud detection. It marks where CO₂ could condense; whether a cloud formed also depends on nucleation and supersaturation. No CO₂-ice retrievals are used.', pl: 'To nie jest wykrycie chmury. Wskaźnik pokazuje, gdzie CO₂ mógłby zamarzać; to, czy chmura powstała, zależy też od zarodkowania i przesycenia. Nie używamy pomiarów lodu CO₂.' }
  },
  {
    id: 'dust',
    name: { en: 'Dust', pl: 'Pył' },
    shown: { en: 'Infrared dust column opacity from daytime MCS profiles, or absorption optical depth at 9.3 µm from TES.', pl: 'Kolumnowa grubość optyczna pyłu w podczerwieni z dziennych profili MCS albo absorpcyjna grubość optyczna przy 9,3 µm z TES.' },
    sources: { en: 'MCS, also in Merged; TES', pl: 'MCS, także w zbiorze łączonym; TES' },
    reading: { en: 'An infrared quantity, not the visible optical depth often quoted for Mars dust [@kleinbohl2009]. MCS and TES measure at different wavelengths: do not compare their values.', pl: 'Wielkość w podczerwieni, inna niż często podawana dla marsjańskiego pyłu grubość optyczna w świetle widzialnym [@kleinbohl2009]. MCS i TES mierzą na różnych długościach fali: ich wartości nie należy porównywać.' }
  },
  {
    id: 'daynight',
    name: { en: 'Day and night', pl: 'Dzień i noc' },
    shown: { en: 'A line where the solar zenith angle is 90° and a dimmed night side, for the time of a VMC photo, the middle of an IUVS orbit’s scan, the time of an EXI image or of a profile in the ACS dataset.', pl: 'Linia tam, gdzie kąt zenitalny Słońca wynosi 90°, i przyciemniona strona nocna, dla czasu zdjęcia VMC, środka skanu orbity IUVS, czasu obrazu EXI albo profilu w zbiorze ACS.' },
    sources: { en: 'Computed from the time', pl: 'Obliczone z czasu' },
    reading: { en: 'The subsolar point follows the Mars24 algorithm [@mars24,@allison2000], on the maps’ planetocentric latitudes. Geometry only: it ignores the Sun’s disc, refraction, relief and the flattening of the planet. Daily maps from MARCI, MCS, TES and MOC have no single moment.', pl: 'Punkt podsłoneczny liczymy algorytmem Mars24 [@mars24,@allison2000], w szerokościach planetocentrycznych, jak na mapach. To sama geometria: bez tarczy Słońca, refrakcji, rzeźby i spłaszczenia planety. Mapy dzienne MARCI, MCS, TES i MOC nie mają jednej chwili.' }
  }
];

export const QUALITY: { name: T; text: T }[] = [
  {
    name: { en: 'Measured', pl: 'Zmierzone' },
    text: { en: 'Radiances and brightness recorded by the instruments. The map does not show these directly, apart from the picture datasets (IUVS UV colour, MOC, VMC), which are processed for display.', pl: 'Radiancje i jasność zapisane przez instrumenty. Mapa nie pokazuje ich bezpośrednio, poza zbiorami obrazów (IUVS w barwach UV, MOC, VMC), przetworzonymi na potrzeby wyświetlania.' }
  },
  {
    name: { en: 'Derived', pl: 'Wyznaczone' },
    text: { en: 'Computed from the observations of that day: optical depths, opacities, relative indices and the CO₂ condition index.', pl: 'Obliczone z obserwacji z danego dnia: grubości optyczne w ultrafiolecie i podczerwieni, wskaźniki względne i wskaźnik warunków CO₂.' }
  },
  {
    name: { en: 'Estimated', pl: 'Oszacowane' },
    text: { en: 'Filled where there was no observation: from other days, interpolation, climatology or a statistical model. Drawn fainter or stippled.', pl: 'Wypełnione tam, gdzie nie było obserwacji: z innych dni, z interpolacji, klimatologii lub modelu statystycznego. Rysowane bledziej lub kropkowane.' }
  }
];

/** `wind`: shown only while the wind layer is available (WIND_LAYER_READY). */
export const PIPELINE: (T & { wind?: boolean })[] = [
  { en: 'Public archives are downloaded: MCS profiles and IUVS scans from the NASA Planetary Data System, MARCI cloud maps from MSSS, EXI images from the Emirates Mars Mission Science Data Center, TES retrievals from the PDS, MOC daily maps from their authors, VMC pictures from the ESA archive and ACS profiles from Zenodo [@mcs-ddr,@iuvs-l1b,@marci-maps,@emm-sdc,@tes-pds,@mgs-mdgm,@vmc-psa,@acs-data].', pl: 'Pobieramy publiczne archiwa: profile MCS i skany IUVS z NASA Planetary Data System, mapy chmur MARCI z MSSS, zdjęcia EXI z Science Data Center misji Emirates Mars Mission, obserwacje TES z PDS, dzienne mapy MOC od ich autorów, zdjęcia VMC z archiwum ESA i profile ACS z Zenodo [@mcs-ddr,@iuvs-l1b,@marci-maps,@emm-sdc,@tes-pds,@mgs-mdgm,@vmc-psa,@acs-data].' },
  { en: 'Numeric data are resampled to one grid of 720 × 360 cells of 0.5°: by averaging (MARCI), Gaussian splatting (MCS), per-pixel projection (EXI), pixel corners (IUVS) or a weighted mean within 1.5° (TES). Pictures use 0.25° cells, Mars Express photos 0.125°.', pl: 'Dane liczbowe przeliczamy na jedną siatkę 720 × 360 komórek po 0,5°: przez uśrednianie (MARCI), rozkład jądrem Gaussa (MCS), rzutowanie piksel po pikselu (EXI), według narożników pikseli (IUVS) lub średnią ważoną w promieniu 1,5° (TES). Obrazy mają komórki 0,25°, a zdjęcia Mars Express 0,125°.' },
  { en: 'Where the source gives an uncertainty (MCS and TES), the value at a tapped place and in Cloud heights carries ±: the typical uncertainty of a single retrieval there. Averaging does not reduce it here, because neighbouring retrievals can share systematic errors. MARCI shows the published typical value of about 0.03 [@wolff2019]. The relative indices, gap-filled values and seasonal averages have none.', pl: 'Tam, gdzie źródło podaje niepewność (MCS i TES), wartość w dotkniętym miejscu i w widoku Wysokość chmur ma ±: typową niepewność pojedynczego pomiaru w tym miejscu. Nie zmniejszamy jej przez uśrednianie, bo sąsiednie pomiary mogą mieć wspólne błędy systematyczne. Dla MARCI pokazujemy opublikowaną typową wartość, około 0,03 [@wolff2019]. Wskaźniki względne, wartości uzupełnione i średnie sezonowe niepewności nie mają.' },
  { en: 'Polar caps are a seasonal estimate from MARCI Mars Years 34–36, smoothed over time. Where a dataset has recent observations of the cap edge, the edge follows them.', pl: 'Czapy polarne to sezonowe oszacowanie z danych MARCI z lat marsjańskich 34–36, wygładzone w czasie. Tam, gdzie zbiór ma niedawne obserwacje brzegu czapy, brzeg za nimi podąża.' },
  { en: 'The seasonal mean (the view behind this page) averages one dataset’s own observations within ±15 days of the centre date of a 5° Ls window, then smooths them with a Gaussian of about one cell and fills holes of up to 2 cells. A 10-day option averages the Ls window only. It is not a multi-year climatology.', pl: 'Średnia sezonowa (widok w tle tej strony) uśrednia własne obserwacje zbioru z ±15 dni wokół środka okna Ls o szerokości 5°, po czym wygładza je jądrem Gaussa o szerokości około jednej komórki i wypełnia dziury do 2 komórek. Opcja 10-dniowa uśrednia samo okno Ls. To nie jest klimatologia wieloletnia.' },
  { en: 'The “Briefing blue” and “Briefing Mars” planet styles draw their contour lines from the gridded MOLA topography (NASA PDS, 4 points per degree, heights above the areoid), smoothed between grid points. Briefing blue has lines every 1 km, stronger every 5 km, with 500 m lines added as you zoom in; Briefing Mars has faint lines every 5 km, with 1 km lines added as you zoom in [@smith2001].', pl: 'Style planety „Odprawa niebieska” i „Odprawa Mars” rysują poziomice z siatki wysokości MOLA (NASA PDS, 4 punkty na stopień, wysokości nad areoidą), wygładzonej między węzłami. Odprawa niebieska ma linie co 1 km, mocniejsze co 5 km, a po przybliżeniu także co 500 m; Odprawa Mars ma delikatne linie co 5 km, a po przybliżeniu także co 1 km [@smith2001].' },
  { wind: true, en: 'The optional wind streaks are not measured on the shown day. They are the OpenMARS reanalysis, a climate model fed with Mars Climate Sounder measurements, for the day at the same season (Ls) in Mars Year 33, averaged over that Martian day [@openmars,@openmars-data]. Another year differs: against Mars Year 29 at the same season, the median difference is about 2 m/s near the ground and 20 m/s at 25 km (median speeds about 3 and 28 m/s), and directions agree within 45° over about two thirds of the planet. The relief basemap is based on laser altimetry [@smith1999].', pl: 'Opcjonalne smugi wiatru nie są pomiarem z pokazywanego dnia. To reanaliza OpenMARS, model klimatu zasilany pomiarami Mars Climate Sounder, dla dnia o tej samej porze roku (Ls) w 33. roku marsjańskim, uśredniona po tej dobie marsjańskiej [@openmars,@openmars-data]. Inny rok się różni: wobec 29. roku marsjańskiego o tej samej porze mediana różnicy to ok. 2 m/s przy gruncie i 20 m/s na 25 km (mediany prędkości ok. 3 i 28 m/s), a kierunek zgadza się z dokładnością do 45° na ok. dwóch trzecich planety. Rzeźbę terenu w podkładzie mapy oparto na altimetrii laserowej [@smith1999].' }
];

export const GAP_MODES: { id: 'raw' | 'A' | 'C' | 'D' | 'E'; name: T; fills: T; note: T; layers: T; marked: T }[] = [
  {
    id: 'raw',
    name: { en: 'Raw', pl: 'Surowe' },
    fills: { en: 'Nothing. Missing cells stay empty under a light grey veil.', pl: 'Nic. Brakujące komórki zostają puste, pod jasnoszarą zasłoną.' },
    note: { en: 'Only what was seen that day. Stripes between orbits; the polar night is blank.', pl: 'Tylko to, co widziano danego dnia. Pasy między orbitami; noc polarna jest pusta.' },
    layers: { en: 'All', pl: 'Wszystkie' },
    marked: { en: 'Not needed', pl: 'Niepotrzebne' }
  },
  {
    id: 'A',
    name: { en: 'Recent', pl: 'Ostatnie' },
    fills: { en: 'The newest observation from the previous 3, 5 or 7 calendar days (days without data count too).', pl: 'Najnowsza obserwacja z poprzednich 3, 5 lub 7 dni kalendarzowych (dni bez danych też się liczą).' },
    note: { en: 'Real observations that fill most stripes, but clouds move and change within days.', pl: 'Prawdziwe obserwacje, wypełniają większość pasów, ale chmury zmieniają się i przemieszczają w ciągu dni.' },
    layers: { en: 'All', pl: 'Wszystkie' },
    marked: { en: 'Fainter the older the observation', pl: 'Tym bledsze, im starsza obserwacja' }
  },
  {
    id: 'C',
    name: { en: 'Interpolated', pl: 'Interpolacja' },
    fills: { en: 'Push-pull interpolation: a pyramid of averages fills each gap from its surroundings, bilinearly and wrapping in longitude [@gortler1996].', pl: 'Interpolacja push-pull: piramida średnich wypełnia każdą lukę z otoczenia, dwuliniowo i z zawijaniem w długości [@gortler1996].' },
    note: { en: 'Complete maps from the same day, with invented smooth values inside large gaps.', pl: 'Pełne mapy z danych z tego samego dnia, lecz w dużych lukach powstają sztucznie gładkie wartości.' },
    layers: { en: 'All', pl: 'Wszystkie' },
    marked: { en: 'Fainter the farther from observations', pl: 'Tym bledsze, im dalej od obserwacji' }
  },
  {
    id: 'D',
    name: { en: 'Typical', pl: 'Typowe' },
    fills: { en: 'The MARCI average for the same 5° of Ls in Mars Years 34–36, scaled to the dataset’s units. It includes the MY 34 global dust storm (from about Ls 185°), and for the MARCI MY36 dataset it includes MY36 itself.', pl: 'Średnia MARCI dla tych samych 5° Ls z lat marsjańskich 34–36, przeskalowana do jednostek zbioru. Obejmuje globalną burzę pyłową z MY 34 (od około Ls 185°), a dla zbioru MARCI MY36 także sam rok MY36.' },
    note: { en: 'Shows what is usual for the season and ignores this year’s weather.', pl: 'Pokazuje, co typowe dla pory roku, i pomija pogodę z danego roku.' },
    layers: { en: 'Water ice only', pl: 'Tylko lód wodny' },
    marked: { en: 'Stippled', pl: 'Kropkowane' }
  },
  {
    id: 'E',
    name: { en: 'Model', pl: 'Model' },
    fills: { en: 'As Typical, with each latitude band scaled by how the day’s observations compare with the climatology there (±4 rows).', pl: 'Jak „Typowe”, przy czym każdy pas szerokości jest skalowany stosunkiem obserwacji z danego dnia do klimatologii w tym pasie (±4 wiersze).' },
    note: { en: 'Carries today’s anomaly into the gaps. It is a statistical estimate, not a climate simulation.', pl: 'Przenosi bieżącą anomalię do luk. To oszacowanie statystyczne, nie symulacja klimatu.' },
    layers: { en: 'Water ice only', pl: 'Tylko lód wodny' },
    marked: { en: 'Stippled', pl: 'Kropkowane' }
  }
];

export const LIMITATIONS: T[] = [
  { en: 'None of these datasets covers the whole planet every day: there are gaps between orbits, and ultraviolet images need sunlight. The share of the map observed per day is given in the table above.', pl: 'Żaden z tych zbiorów nie obejmuje codziennie całej planety: między orbitami są luki, a zdjęcia w ultrafiolecie wymagają światła słonecznego. Udział mapy obserwowany w ciągu dnia podaje tabela powyżej.' },
  { en: 'The instruments measure different quantities at different local times. Compare patterns between datasets, not values.', pl: 'Instrumenty mierzą różne wielkości o różnych porach lokalnych. Między zbiorami danych należy porównywać wzorce, a nie wartości.' },
  { en: 'EXI and IUVS values are relative indices. Frost and polar caps are bright in the ultraviolet too and can resemble cloud.', pl: 'Wartości EXI i IUVS to wskaźniki względne. Szron i czapy polarne też są jasne w ultrafiolecie i mogą przypominać chmury.' },
  { en: 'The CO₂ layer marks conditions for condensation, not observed clouds.', pl: 'Warstwa CO₂ pokazuje warunki sprzyjające zamarzaniu CO₂, a nie zaobserwowane chmury.' },
  { en: 'The datasets cover separate periods: TES and MOC January 2001, MARCI 2021–2022, the others late 2025. Nothing on the map covers the time between them.', pl: 'Zbiory obejmują osobne okresy: TES i MOC styczeń 2001, MARCI lata 2021–2022, pozostałe koniec 2025 r. Niczego z czasu pomiędzy nimi na mapie nie ma.' },
  { en: 'The ACS profiles are few single points, often near the poles. They show no map and say nothing about the places between them.', pl: 'Profile ACS to nieliczne pojedyncze punkty, często blisko biegunów. Nie tworzą mapy i nie mówią nic o miejscach między nimi.' },
  { en: 'Estimated values (gap modes Recent, Interpolated, Typical and Model) are not observations. The narrow seams filled in IUVS processing are the exception to this marking.', pl: 'Wartości oszacowane (tryby „Ostatnie”, „Interpolacja”, „Typowe” i „Model”) nie są obserwacjami. Wąskie szwy wypełniane przy przetwarzaniu IUVS są wyjątkiem od tego oznaczania.' }
];

export const CREDITS: T[] = [
  { en: 'MCS and IUVS: data from the NASA Planetary Data System, where they are publicly available [@mcs-ddr,@iuvs-l1b].', pl: 'MCS i IUVS: dane z NASA Planetary Data System, gdzie są publicznie dostępne [@mcs-ddr,@iuvs-l1b].' },
  { en: 'MARCI: ice-cloud maps by Wolff et al., published by Malin Space Science Systems and the Space Science Institute [@wolff2019,@marci-maps]. This app shows resampled 0.5° derivatives, not the original products.', pl: 'MARCI: mapy chmur lodowych Wolffa i in., opublikowane przez Malin Space Science Systems i Space Science Institute [@wolff2019,@marci-maps]. Aplikacja pokazuje przeliczone do 0,5° produkty pochodne, a nie oryginały.' },
  { en: 'EXI: images from the Emirates Mars Mission Science Data Center, publicly released by the mission (download requires free registration) [@emm-sdc].', pl: 'EXI: zdjęcia z Science Data Center misji Emirates Mars Mission, udostępnione publicznie przez misję (pobranie wymaga bezpłatnej rejestracji) [@emm-sdc].' },
  { en: 'TES: column optical depths by Montabone, Smith, Wolff and Cantor, NASA Planetary Data System; the DOI record lists CC0 1.0 [@tes-pds].', pl: 'TES: kolumnowe grubości optyczne autorstwa Montabone, Smitha, Wolffa i Cantora, NASA Planetary Data System; rekord DOI podaje CC0 1.0 [@tes-pds].' },
  { en: 'MOC: daily global maps by H. Wang and A. P. Ingersoll, CC0 1.0 [@mgs-mdgm,@wang2002].', pl: 'MOC: dzienne mapy globalne H. Wang i A. P. Ingersolla, CC0 1.0 [@mgs-mdgm,@wang2002].' },
  { en: 'VMC: ESA, A. Sánchez-Lavega, CC BY-NC 3.0 IGO; pictures from Mars Express, shown here projected onto the map [@vmc-psa].', pl: 'VMC: ESA, A. Sánchez-Lavega, CC BY-NC 3.0 IGO; zdjęcia z Mars Express, tutaj zrzutowane na mapę [@vmc-psa].' },
  { en: 'ACS: A. Stcherbinine and G. Petzold (2026), “A Four Martian Years Climatology of the Vertical Properties of Martian Water Ice Clouds with TGO/ACS MIR”, doi:10.5281/zenodo.24943834, CC BY-SA 4.0 (creativecommons.org/licenses/by-sa/4.0). Converted to JSON and subset by date. Share-alike: our converted file and the charts made from it are CC BY-SA 4.0 too [@acs-data].', pl: 'ACS: A. Stcherbinine i G. Petzold (2026), „A Four Martian Years Climatology of the Vertical Properties of Martian Water Ice Clouds with TGO/ACS MIR”, doi:10.5281/zenodo.24943834, CC BY-SA 4.0 (creativecommons.org/licenses/by-sa/4.0). Skonwertowane do JSON i przycięte do wybranych dat. Na tych samych warunkach: nasz skonwertowany plik i wykresy z niego są również na licencji CC BY-SA 4.0 [@acs-data].' }
];
