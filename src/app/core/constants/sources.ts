/**
 * Every Mars data source we know of for clouds, dust and ice, shown in the "Data sources" browser.
 * `datasets` lists the app datasets built from the source (empty = not in the app yet).
 * Texts are bilingual here (not in the i18n dictionaries) because they are catalogue content.
 */
import { WIND_LAYER_READY } from '../services/wind.service';

export type SourceStatus = 'in-app' | 'available' | 'archive' | 'limited';

export interface DataSource {
  id: string;
  name: string;
  spacecraft: string;
  agency: string;
  /** e.g. 'UV 320 nm', 'infrared'. */
  band: { en: string; pl: string };
  status: SourceStatus;
  operating: boolean;
  /** What is publicly available, as checked in Dec 2026. */
  coverage: { en: string; pl: string };
  latency: { en: string; pl: string };
  method: { en: string; pl: string };
  access: { en: string; pl: string };
  url: string;
  /** Key publications and data sets (ids in references.ts). */
  refs: string[];
  datasets: string[];
  /** Shown in the app without being a dataset of its own: where to find it. */
  inApp?: { en: string; pl: string };
}

const ALL_SOURCES: DataSource[] = [
  {
    id: 'exi',
    name: 'EXI',
    spacecraft: 'Hope (Emirates Mars Mission)',
    agency: 'UAE · MBRSC',
    band: { en: 'UV 320 nm (+ visible)', pl: 'UV 320 nm (+ widzialne)' },
    status: 'in-app',
    operating: true,
    coverage: { en: 'Full-disk images, several a day; public to Jan 2026 (app: Nov–Dec 2025)', pl: 'Zdjęcia całej tarczy, kilka dziennie; publiczne do stycznia 2026 (w aplikacji: lis–gru 2025)' },
    latency: { en: '~11 months', pl: '~11 miesięcy' },
    method: {
      en: 'Ice clouds are bright over the UV-dark surface. The app projects each image with its per-pixel latitude/longitude and computes a relative cloud index (brightness ÷ the image’s median brightness for the same incidence × emission geometry, |lat| < 50°). Not a calibrated optical depth.',
      pl: 'Chmury lodowe są jasne na tle ciemnej w UV powierzchni. Aplikacja rzutuje każde zdjęcie na mapę według szerokości/długości każdego piksela i liczy względny wskaźnik zachmurzenia (jasność ÷ mediana jasności zdjęcia dla tej samej geometrii kąta padania × emisji, |szer.| < 50°). To nie jest skalibrowana grubość optyczna.'
    },
    access: { en: 'Free EMM SDC account', pl: 'Darmowe konto EMM SDC' },
    url: 'https://sdc.emiratesmarsmission.ae/',
    refs: ['jones2021', 'wolff2022', 'emm-sdc'],
    datasets: ['mix-2025', 'mix-uv-2025', 'exi-2025']
  },
  {
    id: 'mcs',
    name: 'MCS',
    spacecraft: 'Mars Reconnaissance Orbiter',
    agency: 'NASA · JPL',
    band: { en: 'Infrared (limb sounder)', pl: 'Podczerwień (sondowanie horyzontu, limb)' },
    status: 'in-app',
    operating: true,
    coverage: { en: 'Profiles along 12–13 orbits a day; public to Jul 2026 (app: Nov–Dec 2025)', pl: 'Profile wzdłuż 12–13 orbit dziennie; publiczne do lipca 2026 (w aplikacji: lis–gru 2025)' },
    latency: { en: '~5 months', pl: '~5 miesięcy' },
    method: {
      en: 'Looks at the horizon and measures infrared emission; water ice is retrieved near 12 µm, dust near 22 µm, as vertical profiles. The app uses the daytime column totals, spread over ~1.6° around each profile, and shows the vertical profiles as daily zonal-mean latitude × height sections (“Cloud heights” view; heights above the local surface).',
      pl: 'Patrzy na horyzont i mierzy emisję w podczerwieni; lód wodny wyznaczany jest przy ~12 µm, pył przy ~22 µm, jako profile pionowe. Aplikacja używa dziennych sum kolumnowych, rozmytych ~1,6° wokół każdego profilu, a profile pionowe pokazuje jako dzienne średnie strefowe przekroje szerokość × wysokość (widok „Wysokość chmur”; wysokość nad lokalną powierzchnią).'
    },
    access: { en: 'Open (PDS Atmospheres)', pl: 'Otwarte (PDS Atmospheres)' },
    url: 'https://atmos.nmsu.edu/data_and_services/atmospheres_data/MARS/mcs.html',
    refs: ['mccleese2007', 'kleinbohl2009', 'mcs-ddr'],
    datasets: ['mix-2025', 'mcs-2025']
  },
  {
    id: 'marci',
    name: 'MARCI ice clouds',
    spacecraft: 'Mars Reconnaissance Orbiter',
    agency: 'NASA · MSSS / SSI',
    band: { en: 'UV 320 nm', pl: 'UV 320 nm' },
    status: 'in-app',
    operating: true,
    coverage: { en: 'Daily global maps MY28–36 (2006 – Dec 2022); camera still imaging, newer maps not published', pl: 'Dzienne mapy globalne MY28–36 (2006 – gru 2022); kamera nadal działa, nowszych map nie opublikowano' },
    latency: { en: 'Archive (raw images ~6 months)', pl: 'Archiwum (surowe zdjęcia ~6 miesięcy)' },
    method: {
      en: 'Radiative-transfer retrieval of water-ice optical depth at 320 nm (Wolff et al. 2019), plus a polar surface-ice mask. Also the source of the MY34–36 climatology used for the Typical and Model gap modes and the estimated caps.',
      pl: 'Wyznaczenie grubości optycznej lodu wodnego przy 320 nm modelem transferu promieniowania (Wolff i in. 2019) oraz maska lodu polarnego. Z tych danych pochodzi też klimatologia MY34–36 używana w trybach „Typowe” i „Model” oraz szacowane czapy.'
    },
    access: { en: 'Open (cite the paper)', pl: 'Otwarte (cytuj publikację)' },
    url: 'https://asimov.msss.com/mro_marci_iceclouds/',
    refs: ['bell2009', 'wolff2019', 'marci-maps'],
    datasets: ['marci-my36']
  },
  {
    id: 'emirs',
    name: 'EMIRS',
    spacecraft: 'Hope (Emirates Mars Mission)',
    agency: 'UAE · MBRSC',
    band: { en: 'Thermal infrared spectrometer', pl: 'Spektrometr podczerwieni termicznej' },
    status: 'available',
    operating: true,
    coverage: { en: 'Gridded ice, dust and vapour maps every ~4 days, Sep 2023 – Mar 2025', pl: 'Siatkowe mapy lodu, pyłu i pary co ~4 dni, wrz 2023 – mar 2025' },
    latency: { en: '~10 months, then paused', pl: '~10 miesięcy, potem przerwa' },
    method: { en: 'Spectral retrieval at several local times of day, on the same 0.5° grid as this app.', pl: 'Wyznaczenie ze spektrum o kilku porach dnia; na tej samej siatce 0,5° co w aplikacji.' },
    access: { en: 'Free EMM SDC account', pl: 'Darmowe konto EMM SDC' },
    url: 'https://sdc.emiratesmarsmission.ae/',
    refs: ['amiri2022', 'emm-sdc'],
    datasets: []
  },
  {
    id: 'vmc',
    name: 'VMC',
    spacecraft: 'Mars Express',
    agency: 'ESA',
    band: { en: 'Visible (Visual Monitoring Camera)', pl: 'Widzialne (Visual Monitoring Camera)' },
    status: 'in-app',
    operating: true,
    coverage: { en: 'Full-disk colour images; calibrated archive to Dec 2025, new images on Flickr (app: 24 pictures, 6 Nov – 5 Dec 2025)', pl: 'Kolorowe zdjęcia tarczy; skalibrowane archiwum do grudnia 2025, nowe zdjęcia na Flickr (w aplikacji: 24 zdjęcia, 6 lis – 5 gru 2025)' },
    latency: { en: 'Days (Flickr) / ~10 months (archive)', pl: 'Dni (Flickr) / ~10 miesięcy (archiwum)' },
    method: { en: 'Visible-light imaging of clouds and dust storms. KMD Labs places each picture with ESA’s SPICE kernels (orbit, attitude, camera), checks it against surface markings and lays it on the globe under the cloud maps (median offset about 13 km over 22 pictures, 61 km for 26 Nov 2025; two thin crescents checked against the planet’s edge only).', pl: 'Obrazy chmur i burz pyłowych w świetle widzialnym. KMD Labs umieszcza każde zdjęcie na podstawie plików SPICE agencji ESA (orbita, orientacja, kamera), sprawdza je względem szczegółów powierzchni i kładzie na globie pod mapami chmur (mediana przesunięcia około 13 km dla 22 zdjęć, 61 km dla 26 lis 2025; dwa wąskie sierpy sprawdzone tylko względem brzegu tarczy).' },
    access: { en: 'Open: the files were read without login from the NASA PDS Geosciences mirror', pl: 'Otwarte: pliki pobrano bez logowania z mirrora NASA PDS Geosciences' },
    url: 'https://pds-geosciences.wustl.edu/missions/mars_express/vmc.htm',
    refs: ['vmc-psa', 'mex-spice', 'hernandez-vmc2024'],
    datasets: ['vmc-2025'],
    inApp: { en: 'In the app: Visual > Show > VMC photos', pl: 'W aplikacji: Widok > Pokaż > Zdjęcia VMC' }
  },
  {
    id: 'tes',
    name: 'TES',
    spacecraft: 'Mars Global Surveyor',
    agency: 'NASA',
    band: { en: 'Thermal infrared spectrometer (nadir)', pl: 'Spektrometr podczerwieni termicznej (nadir)' },
    status: 'in-app',
    operating: false,
    coverage: { en: 'Retrievals from 1999 to 2004 (MY24–27); app: one month as a sample, 1–31 January 2001 (MY25, Ls 97–111)', pl: 'Obserwacje z lat 1999–2004 (MY24–27); w aplikacji: jeden miesiąc jako próbka, 1–31 stycznia 2001 (MY25, Ls 97–111)' },
    latency: { en: 'Archive (mission ended)', pl: 'Archiwum (misja zakończona)' },
    method: {
      en: 'Absorption optical depth of water ice (12.1 µm) and dust (9.3 µm) from single daytime (about 14:00) nadir spectra; scattering is not modelled. The app averages the retrievals of a day with uncertainty up to 0.1 into cells within 1.5° of them, so tracks are drawn about 3° wide although the instrument saw only a few km. No gaps are filled in the data.',
      pl: 'Absorpcyjna grubość optyczna lodu wodnego (12,1 µm) i pyłu (9,3 µm) z pojedynczych dziennych (około 14:00) widm w nadirze; bez modelowania rozpraszania. Aplikacja uśrednia obserwacje z danego dnia o niepewności do 0,1 w komórkach oddalonych o najwyżej 1,5°, więc ślady mają na mapie ok. 3° szerokości, choć instrument widział tylko kilka km. W danych nie są uzupełniane żadne luki.'
    },
    access: { en: 'Open (PDS Atmospheres); the DOI record lists CC0 1.0', pl: 'Otwarte (PDS Atmospheres); rekord DOI podaje CC0 1.0' },
    url: 'https://atmos.nmsu.edu/PDS/data/PDS4/mgs_tes_atmos_dust-ice/',
    refs: ['christensen2001', 'tes-pds'],
    datasets: ['tes-my25']
  },
  {
    id: 'moc',
    name: 'MOC daily maps',
    spacecraft: 'Mars Global Surveyor',
    agency: 'NASA · MSSS',
    band: { en: 'Visible, red and blue wide-angle filters', pl: 'Widzialne: czerwony i niebieski filtr szerokokątny' },
    status: 'in-app',
    operating: false,
    coverage: { en: 'Daily global maps by Wang and Ingersoll; app: one month as a sample, January 2001 (pictures)', pl: 'Dzienne mapy globalne Wang i Ingersolla; w aplikacji: jeden miesiąc jako próbka, styczeń 2001 (obrazy)' },
    latency: { en: 'Archive (mission ended)', pl: 'Archiwum (misja zakończona)' },
    method: {
      en: 'Published daily maps made from wide-angle swaths, with green derived from the red and blue channels and the authors’ stretch. The app projects the equatorial and polar maps onto one grid and fills nothing. Display imagery, not a measurement.',
      pl: 'Opublikowane mapy dzienne z pasów kamery szerokokątnej, z kanałem zielonym wyprowadzonym z czerwonego i niebieskiego oraz kontrastem autorów. Aplikacja rzutuje mapę równikową i polarne na jedną siatkę i niczego nie uzupełnia. Obraz poglądowy, nie pomiar.'
    },
    access: { en: 'Open, CC0 (Harvard Dataverse)', pl: 'Otwarte, CC0 (Harvard Dataverse)' },
    url: 'https://doi.org/10.7910/DVN/WWRT1V',
    refs: ['malin2001', 'wang2002', 'mgs-mdgm'],
    datasets: ['moc-my25']
  },
  {
    id: 'acs',
    name: 'ACS (MIR)',
    spacecraft: 'ExoMars Trace Gas Orbiter',
    agency: 'ESA · Roscosmos',
    band: { en: 'Mid-infrared spectrometer (solar occultation)', pl: 'Spektrometr średniej podczerwieni (zakrycia Słońca)' },
    status: 'in-app',
    operating: true,
    coverage: {
      en: 'Water-ice cloud profiles from Ls 163° of MY34 to Ls 265° of MY38 (app: 9 profiles on 9 days, 24 Nov – 5 Dec 2025)',
      pl: 'Profile chmur lodu wodnego od Ls 163° MY34 do Ls 265° MY38 (w aplikacji: 9 profili z 9 dni, 24 lis – 5 gru 2025)'
    },
    latency: { en: 'Months to years', pl: 'Miesiące do lat' },
    method: {
      en: 'Each profile is one place at the terminator: extinction by dust and ice together, and the levels where water ice was detected. KMD Labs converts and subsets the published retrievals and adds nothing. Few points, often near the poles; not a map.',
      pl: 'Każdy profil to jedno miejsce na terminatorze: ekstynkcja pyłu i lodu łącznie oraz poziomy, na których wykryto lód wodny. KMD Labs konwertuje i przycina opublikowane wyniki, niczego nie dodając. Niewiele punktów, często blisko biegunów; to nie mapa.'
    },
    access: { en: 'Open, no login (Zenodo), CC BY-SA 4.0', pl: 'Otwarte, bez logowania (Zenodo), CC BY-SA 4.0' },
    url: 'https://doi.org/10.5281/zenodo.24943834',
    refs: ['acs-data', 'stcherbinine2022', 'stcherbinine2020'],
    datasets: ['acs-2025'],
    inApp: { en: 'In the app: Visual > Show > ACS profiles', pl: 'W aplikacji: Widok > Pokaż > Profile ACS' }
  },
  {
    id: 'nomad',
    name: 'NOMAD',
    spacecraft: 'ExoMars Trace Gas Orbiter',
    agency: 'ESA',
    band: { en: 'UV–infrared spectrometers', pl: 'Spektrometry UV–podczerwień' },
    status: 'available',
    operating: true,
    coverage: {
      en: 'Open sets we found: CO₂ ice clouds, March 2019 – November 2020 (doi:10.5281/zenodo.5572859); water ice and dust, Mars Years 34–35 (doi:10.5281/zenodo.3637564)',
      pl: 'Znalezione przez nas otwarte zbiory: chmury z lodu CO₂, marzec 2019 – listopad 2020 (doi:10.5281/zenodo.5572859); lód wodny i pył, lata marsjańskie 34–35 (doi:10.5281/zenodo.3637564)'
    },
    latency: { en: 'Months to years', pl: 'Miesiące do lat' },
    method: {
      en: 'Vertical profiles at single places. Not in the app: the open sets above end before the app’s periods.',
      pl: 'Profile pionowe w pojedynczych miejscach. Nie ma ich w aplikacji: powyższe otwarte zbiory kończą się przed okresami aplikacji.'
    },
    access: { en: 'Full archive: ESA PSA, free ESA login', pl: 'Pełne archiwum: ESA PSA, darmowe konto ESA' },
    url: 'https://archives.esac.esa.int/psa/',
    refs: [],
    datasets: []
  },
  {
    id: 'omega',
    name: 'OMEGA',
    spacecraft: 'Mars Express',
    agency: 'ESA · CNES',
    band: { en: 'Visible and near-infrared imaging spectrometer', pl: 'Spektrometr obrazujący, światło widzialne i bliska podczerwień' },
    status: 'available',
    operating: true,
    coverage: {
      en: 'Open water-ice cloud maps: averages over January 2004 – April 2014, by season and local time',
      pl: 'Otwarte mapy chmur lodu wodnego: średnie z okresu styczeń 2004 – kwiecień 2014, według pory roku i godziny lokalnej'
    },
    latency: { en: 'Years', pl: 'Lata' },
    method: {
      en: 'Clouds from the depth of a water-ice absorption band. Not in the app: the maps are ten-year averages, not single days, and the best season and time of day we tried covers about 46% of the planet.',
      pl: 'Chmury z głębokości pasma absorpcji lodu wodnego. Nie ma ich w aplikacji: to średnie z dziesięciu lat, a nie pojedyncze dni, a najlepsza ze sprawdzonych pór roku i dnia obejmuje ok. 46% planety.'
    },
    access: { en: 'Open, no login (ESA PSA, copy at NASA PDS), CC BY-NC 3.0 IGO', pl: 'Otwarte, bez logowania (ESA PSA, kopia w NASA PDS), CC BY-NC 3.0 IGO' },
    url: 'https://pds-geosciences.wustl.edu/mex/mex-m-omega-5-ddr-h2oclouds-maps-v1/',
    refs: ['szantai2021'],
    datasets: []
  },
  {
    id: 'cassis',
    name: 'CaSSIS',
    spacecraft: 'ExoMars Trace Gas Orbiter',
    agency: 'ESA · University of Bern',
    band: { en: 'Colour and stereo camera (visible, near-infrared)', pl: 'Kamera barwna i stereo (widzialne, bliska podczerwień)' },
    status: 'available',
    operating: true,
    coverage: { en: 'Images only about 9 km wide', pl: 'Obrazy o szerokości zaledwie ok. 9 km' },
    latency: { en: 'Months', pl: 'Miesiące' },
    method: {
      en: 'High-resolution strips of the surface. Not in the app: so narrow a strip does not show on a map of the whole planet.',
      pl: 'Wąskie pasy powierzchni w wysokiej rozdzielczości. Nie ma ich w aplikacji: tak wąski pas nie jest widoczny na mapie całej planety.'
    },
    access: { en: 'ESA PSA; the files need an ESA login', pl: 'ESA PSA; pliki wymagają konta ESA' },
    url: 'https://archives.esac.esa.int/psa/',
    refs: [],
    datasets: []
  },
  {
    id: 'iuvs',
    name: 'IUVS',
    spacecraft: 'MAVEN',
    agency: 'NASA · LASP',
    band: { en: 'UV 110–340 nm (app: 280–315 nm)', pl: 'UV 110–340 nm (w aplikacji: 280–315 nm)' },
    status: 'in-app',
    operating: false,
    coverage: {
      en: 'Disk scans 2014 – 5 Dec 2025 (contact lost 6 Dec 2025). App: the last two months (1 Oct – 5 Dec 2025, no data 5–6 Nov), 2 orbits a day, as a preview; used by Cloudspotting on Mars: Shapes',
      pl: 'Skany tarczy 2014 – 5 gru 2025 (utrata łączności 6 gru 2025). W aplikacji: ostatnie dwa miesiące (1 paź – 5 gru 2025, brak danych 5–6 lis), 2 orbity dziennie, poglądowo; używane w Cloudspotting on Mars: Shapes'
    },
    latency: { en: 'Archive (mission ended)', pl: 'Archiwum (misja zakończona)' },
    method: {
      en: 'Mid-UV scan swaths projected pixel by pixel from their corner coordinates; cloud index = 280–315 nm radiance ÷ a fitted surface-brightness model (Minnaert), then divided by the day’s median. A per-orbit flat field across the slit pixels is divided out to remove stripes, one gain per swath is matched from the overlaps (at most ±10%), a per-swath slit correction (at most ±8%) removes narrow stripes, and swath edges are down-weighted; these can also remove some real differences along or between swaths. Relative, not optical depth.',
      pl: 'Pasy skanów w średnim UV rzutowane piksel po pikselu według współrzędnych narożników; wskaźnik = radiancja 280–315 nm ÷ dopasowany model jasności powierzchni (Minnaert), potem dzielona przez medianę dnia. Płaskie pole wzdłuż pikseli szczeliny, wyznaczane dla każdej orbity, jest dzielone, by usunąć pasy; z nakładek wyrównuje się wzmocnienie każdego pasa (najwyżej ±10%), poprawka szczeliny dla pojedynczego pasa (najwyżej ±8%) usuwa wąskie smugi, a brzegi pasów mają mniejszą wagę. Może to usunąć też część rzeczywistych różnic wzdłuż pasów i między nimi. Względny, nie grubość optyczna.'
    },
    access: { en: 'Open (PDS Atmospheres)', pl: 'Otwarte (PDS Atmospheres)' },
    url: 'https://atmos.nmsu.edu/data_and_services/atmospheres_data/MAVEN/maven_iuvs.html',
    refs: ['mcclintock2015', 'iuvs-l1b', 'cloudspotting-shapes'],
    datasets: ['mix-uv-2025', 'iuvs-2025', 'iuvs-color-2025']
  },
  {
    id: 'openmars',
    name: 'OpenMARS reanalysis (wind layer)',
    spacecraft: 'Reanalysis, not an instrument',
    agency: 'The Open University',
    band: { en: 'Modelled wind (zonal and meridional)', pl: 'Wiatr z modelu (strefowy i południkowy)' },
    status: 'in-app',
    operating: false,
    coverage: {
      en: 'Mars Years 28–35, every 2 Martian hours, 5° × 5°, 35 levels. App: the season of 1 Oct – 25 Dec 2025 (Ls 148–195) taken from Mars Year 33 (2016): not a measurement of the shown day',
      pl: 'Lata marsjańskie 28–35, co 2 godziny marsjańskie, 5° × 5°, 35 poziomów. W aplikacji: pora roku z 1 paź – 25 gru 2025 (Ls 148–195) wzięta z 33. roku marsjańskiego (2016): to nie pomiar z pokazywanego dnia'
    },
    latency: { en: 'Archive (ends in Mars Year 35)', pl: 'Archiwum (kończy się na 35. roku marsjańskim)' },
    method: {
      en: 'There are no global wind measurements on Mars. OpenMARS is a climate model into which Mars Climate Sounder temperatures and dust columns are assimilated (Holmes et al. 2020); no public release covers 2025. Each shown day takes the Martian day of Mars Year 33 nearest in solar longitude (Ls), averaged over its 12 outputs, at the lowest model level (about 5 m above the ground) and at 25 km above the local ground, regridded to 3° × 3°. The streaks are animated and sped up.',
      pl: 'Na Marsie nie ma globalnych pomiarów wiatru. OpenMARS to model klimatu, do którego wprowadza się temperatury i kolumny pyłu z Mars Climate Sounder (Holmes i in. 2020); żadne publiczne wydanie nie obejmuje 2025 roku. Każdy pokazywany dzień dostaje dobę marsjańską z 33. roku marsjańskiego najbliższą długością Słońca (Ls), uśrednioną z 12 wyników, na najniższym poziomie modelu (ok. 5 m nad gruntem) i 25 km nad gruntem, przesiatkowaną do 3° × 3°. Smugi są animowane i przyspieszone.'
    },
    access: { en: 'Open, CC BY 4.0 (DOI 10.21954/ou.rd.24573205.v3)', pl: 'Otwarte, CC BY 4.0 (DOI 10.21954/ou.rd.24573205.v3)' },
    url: 'https://doi.org/10.21954/ou.rd.24573205.v3',
    refs: ['openmars', 'openmars-data'],
    datasets: []
  },
  {
    id: 'rems',
    name: 'REMS (weather station)',
    spacecraft: 'Curiosity rover',
    agency: 'NASA/JPL-Caltech · CAB (CSIC-INTA)',
    band: { en: 'Air temperature, pressure, sunrise and sunset', pl: 'Temperatura powietrza, ciśnienie, wschód i zachód Słońca' },
    status: 'in-app',
    operating: true,
    coverage: {
      en: 'One place, Gale crater: one set of values per sol. The app keeps the latest sol of the public feed, which can be months old; the card shows its date. Perseverance’s public weather feed ends in April 2024, so none is shown there.',
      pl: 'Jedno miejsce, krater Gale: jeden zestaw wartości na sol. Aplikacja przechowuje ostatni sol z publicznego źródła, który może być sprzed miesięcy; karta pokazuje jego datę. Publiczne dane pogodowe Perseverance kończą się w kwietniu 2024, więc tam pogody nie ma.'
    },
    latency: { en: 'Weeks to months; checked daily', pl: 'Tygodnie do miesięcy; sprawdzane codziennie' },
    method: {
      en: 'Measured by the rover’s own sensors; missing values are left out. The feed’s disclaimer (CAB) says it is intended for outreach purposes only and any other use is discouraged; the science data are in the NASA PDS.',
      pl: 'Pomiary czujników łazika; brakujące wartości są pomijane. Zastrzeżenie źródła (CAB) mówi, że jest ono przeznaczone wyłącznie do popularyzacji, a inne użycie jest odradzane; dane naukowe są w NASA PDS.'
    },
    access: { en: 'Open, no login (mars.nasa.gov)', pl: 'Otwarte, bez logowania (mars.nasa.gov)' },
    url: 'https://mars.nasa.gov/rss/api/?feed=weather&category=msl&feedtype=json',
    refs: [],
    datasets: [],
    inApp: { en: 'In the app: click Curiosity on the globe', pl: 'W aplikacji: kliknij Curiosity na globie' }
  },
  {
    id: 'tianwen',
    name: 'MoRIC / HiRIC',
    spacecraft: 'Tianwen-1 orbiter',
    agency: 'CNSA',
    band: { en: 'Visible cameras', pl: 'Kamery w świetle widzialnym' },
    status: 'limited',
    operating: true,
    coverage: { en: 'Global surface colour map; no atmosphere or cloud product published', pl: 'Globalna kolorowa mapa powierzchni; brak opublikowanych danych o atmosferze i chmurach' },
    latency: { en: '—', pl: '—' },
    method: { en: 'Surface mapping mission.', pl: 'Misja mapowania powierzchni.' },
    access: { en: 'CNSA data portal (registration)', pl: 'Portal danych CNSA (rejestracja)' },
    url: 'https://moon.bao.ac.cn/',
    refs: [],
    datasets: []
  }
];

/** The wind model is listed only once the app can actually show it. */
export const SOURCES: DataSource[] = ALL_SOURCES.filter(s => s.id !== 'openmars' || WIND_LAYER_READY);
