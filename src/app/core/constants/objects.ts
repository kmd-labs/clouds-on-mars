/**
 * What the info card says about each rover and lander on the globe (bilingual catalogue content).
 * Dates are landing dates (UTC); `ended` is the last contact for missions that are over.
 */
export interface ObjectInfo {
  id: string;
  kind: 'rover' | 'lander';
  agency: string;
  landed: string;
  ended?: string;
  site: { en: string; pl: string };
  about: { en: string; pl: string };
  url: string;
}

export const OBJECTS: ObjectInfo[] = [
  {
    id: 'perseverance',
    kind: 'rover',
    agency: 'NASA · JPL',
    landed: '2021-02-18',
    site: { en: 'Jezero crater, an ancient river delta', pl: 'Krater Jezero, dawna delta rzeki' },
    about: {
      en: 'Searches for signs of ancient life and seals rock cores for a future return to Earth. Its MEDA station measures wind, dust and humidity, and its cameras watch clouds and dust devils overhead. It carried the Ingenuity helicopter (72 flights, 2021–2024).',
      pl: 'Szuka śladów dawnego życia i zamyka rdzenie skał do przyszłego powrotu na Ziemię. Stacja MEDA mierzy wiatr, pył i wilgotność, a kamery śledzą chmury i wiry pyłowe. Przywiózł helikopter Ingenuity (72 loty, 2021–2024).'
    },
    url: 'https://science.nasa.gov/mission/mars-2020-perseverance/'
  },
  {
    id: 'curiosity',
    kind: 'rover',
    agency: 'NASA · JPL',
    landed: '2012-08-06',
    site: { en: 'Gale crater, climbing Mount Sharp (Aeolis Mons)', pl: 'Krater Gale, wspinaczka na Mount Sharp (Aeolis Mons)' },
    about: {
      en: 'Nuclear-powered rover studying the layers of Mount Sharp, a record of how the climate changed. Its REMS station has recorded the weather for more than a decade, and its Navcam has filmed drifting ice clouds.',
      pl: 'Łazik z zasilaniem jądrowym, badający warstwy Mount Sharp, które zapisały zmiany klimatu. Stacja REMS mierzy pogodę od ponad dekady, a kamery Navcam filmowały przesuwające się chmury lodowe.'
    },
    url: 'https://science.nasa.gov/mission/msl-curiosity/'
  },
  {
    id: 'mars3',
    kind: 'lander',
    agency: 'USSR',
    landed: '1971-12-02',
    ended: '1971-12-02',
    site: { en: 'Ptolemaeus crater region', pl: 'Okolice krateru Ptolemaeus' },
    about: {
      en: 'The first soft landing on Mars. It came down during a global dust storm and transmitted for about 20 seconds; why contact was lost is not known.',
      pl: 'Pierwsze miękkie lądowanie na Marsie. Osiadł w czasie globalnej burzy pyłowej i nadawał przez ok. 20 sekund; przyczyna utraty łączności nie jest znana.'
    },
    url: 'https://www.esa.int/Science_Exploration/Space_Science/19_May'
  },
  {
    id: 'viking1',
    kind: 'lander',
    agency: 'NASA',
    landed: '1976-07-20',
    ended: '1982-11-11',
    site: { en: 'Chryse Planitia', pl: 'Chryse Planitia' },
    about: {
      en: 'Sent the first images from the surface of Mars and worked for six years, recording surface pressure and weather through several Martian seasons.',
      pl: 'Przesłał pierwsze zdjęcia z powierzchni Marsa i pracował sześć lat, rejestrując ciśnienie i pogodę przez wiele marsjańskich pór roku.'
    },
    url: 'https://science.nasa.gov/mission/viking-1/'
  },
  {
    id: 'viking2',
    kind: 'lander',
    agency: 'NASA',
    landed: '1976-09-03',
    ended: '1980-04-12',
    site: { en: 'Utopia Planitia', pl: 'Utopia Planitia' },
    about: {
      en: 'Photographed a thin layer of water frost on the ground around it in winter.',
      pl: 'Sfotografował zimą cienką warstwę szronu wodnego na gruncie wokół siebie.'
    },
    url: 'https://science.nasa.gov/mission/viking-2/'
  },
  {
    id: 'pathfinder',
    kind: 'lander',
    agency: 'NASA',
    landed: '1997-07-04',
    ended: '1997-09-27',
    site: { en: 'Ares Vallis', pl: 'Ares Vallis' },
    about: {
      en: 'Landed on airbags and released Sojourner, the first rover to drive on Mars. Its cameras caught early-morning water-ice clouds.',
      pl: 'Wylądował na poduszkach powietrznych i wypuścił Sojournera, pierwszy łazik, który jeździł po Marsie. Jego kamery uchwyciły poranne chmury z lodu wodnego.'
    },
    url: 'https://science.nasa.gov/mission/mars-pathfinder/'
  },
  {
    id: 'beagle2',
    kind: 'lander',
    agency: 'ESA · UK',
    landed: '2003-12-25',
    ended: '2003-12-25',
    site: { en: 'Isidis Planitia', pl: 'Isidis Planitia' },
    about: {
      en: 'Carried by Mars Express. It landed, but its solar panels never fully opened and it was never heard from; MRO images located it in 2015.',
      pl: 'Przyleciał z Mars Express. Wylądował, ale panele słoneczne nie rozłożyły się w pełni i nigdy się nie odezwał; na zdjęciach z MRO odnaleziono go w 2015 r.'
    },
    url: 'https://www.esa.int/Science_Exploration/Space_Science/Mars_Express/Beagle-2_lander_found_on_Mars'
  },
  {
    id: 'spirit',
    kind: 'lander',
    agency: 'NASA',
    landed: '2004-01-04',
    ended: '2010-03-22',
    site: { en: 'Gusev crater', pl: 'Krater Gusev' },
    about: {
      en: 'A Mars Exploration Rover planned for 90 sols that drove 7.7 km over six years and filmed dust devils crossing the plains.',
      pl: 'Łazik Mars Exploration Rover zaplanowany na 90 soli, który przez sześć lat przejechał 7,7 km i filmował wiry pyłowe przemierzające równiny.'
    },
    url: 'https://science.nasa.gov/mission/mer-spirit/'
  },
  {
    id: 'opportunity',
    kind: 'lander',
    agency: 'NASA',
    landed: '2004-01-25',
    ended: '2018-06-10',
    site: { en: 'Meridiani Planum', pl: 'Meridiani Planum' },
    about: {
      en: 'Drove about 45 km in more than 14 years, until the 2018 global dust storm cut off the sunlight its solar panels needed.',
      pl: 'Przejechał około 45 km w ponad 14 lat, aż globalna burza pyłowa z 2018 r. odcięła jego panele słoneczne od światła.'
    },
    url: 'https://science.nasa.gov/mission/mer-opportunity/'
  },
  {
    id: 'phoenix',
    kind: 'lander',
    agency: 'NASA',
    landed: '2008-05-25',
    ended: '2008-11-02',
    site: { en: 'Vastitas Borealis, the northern arctic plains', pl: 'Vastitas Borealis, północne równiny arktyczne' },
    about: {
      en: 'Dug up water ice just under the soil, and its lidar detected ice crystals falling from water-ice clouds overhead [@whiteway2009].',
      pl: 'Odkopał lód wodny tuż pod gruntem, a jego lidar wykrył kryształki lodu opadające z chmur lodu wodnego nad nim [@whiteway2009].'
    },
    url: 'https://science.nasa.gov/mission/mars-phoenix/'
  },
  {
    id: 'insight',
    kind: 'lander',
    agency: 'NASA',
    landed: '2018-11-26',
    ended: '2022-12-15',
    site: { en: 'Elysium Planitia', pl: 'Elysium Planitia' },
    about: {
      en: 'A geophysics station that recorded over 1,300 marsquakes and measured wind and pressure almost continuously until early 2021, when dust on its panels began to limit its power.',
      pl: 'Stacja geofizyczna, która zarejestrowała ponad 1300 trzęsień Marsa i niemal bez przerwy mierzyła wiatr i ciśnienie do początku 2021 r., gdy pył na panelach zaczął ograniczać zasilanie.'
    },
    url: 'https://science.nasa.gov/mission/insight/'
  },
  {
    id: 'zhurong',
    kind: 'lander',
    agency: 'CNSA',
    landed: '2021-05-14',
    ended: '2022-05-18',
    site: { en: 'Utopia Planitia', pl: 'Utopia Planitia' },
    about: {
      en: "China's first Mars rover, carried by Tianwen-1. It drove about 1.9 km, then hibernated for the winter dust season and did not wake up.",
      pl: 'Pierwszy chiński łazik marsjański, przywieziony przez Tianwen-1. Przejechał ok. 1,9 km, zahibernował na zimowy sezon pyłowy i już się nie obudził.'
    },
    url: 'https://www.planetary.org/space-missions/tianwen-1'
  }
];
