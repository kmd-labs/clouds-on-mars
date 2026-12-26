/**
 * Landing-page section "Compared with Earth". Bilingual catalogue content with citation tokens into
 * `references.ts`, placed in both languages.
 */
import type { T } from './science';

export const GLANCE: { label: T; mars: T; earth: T; cite: T }[] = [
  {
    label: { en: 'Mean surface pressure', pl: 'Średnie ciśnienie przy powierzchni' },
    mars: { en: '6.36 hPa (4.0–8.7 hPa over the seasons)', pl: '6,36 hPa (4,0–8,7 hPa w ciągu pór roku)' },
    earth: { en: '1014 hPa', pl: '1014 hPa' },
    cite: { en: '[@nasa-facts,@nasa-earth-facts]', pl: '[@nasa-facts,@nasa-earth-facts]' }
  },
  {
    label: { en: 'Main gases', pl: 'Główne gazy' },
    mars: { en: 'CO₂ 95%, N₂ 2.6%, Ar 1.9%', pl: 'CO₂ 95%, N₂ 2,6%, Ar 1,9%' },
    earth: { en: 'N₂ 78%, O₂ 21%', pl: 'N₂ 78%, O₂ 21%' },
    cite: { en: '[@nasa-facts,@nasa-earth-facts]', pl: '[@nasa-facts,@nasa-earth-facts]' }
  },
  {
    label: { en: 'Mean surface temperature', pl: 'Średnia temperatura przy powierzchni' },
    mars: { en: 'about −59 °C', pl: 'około −59 °C' },
    earth: { en: 'about 15 °C', pl: 'około 15 °C' },
    cite: { en: '[@nasa-facts,@nasa-earth-facts]', pl: '[@nasa-facts,@nasa-earth-facts]' }
  },
  {
    label: { en: 'Solar day', pl: 'Doba słoneczna' },
    mars: { en: '24 h 39 min 35 s (one sol)', pl: '24 h 39 min 35 s (jeden sol)' },
    earth: { en: '24 h', pl: '24 h' },
    cite: { en: '[@allison2000]', pl: '[@allison2000]' }
  },
  {
    label: { en: 'Year', pl: 'Rok' },
    mars: { en: '687 Earth days', pl: '687 dni ziemskich' },
    earth: { en: '365.25 days', pl: '365,25 dnia' },
    cite: { en: '[@allison2000,@nasa-earth-facts]', pl: '[@allison2000,@nasa-earth-facts]' }
  },
  {
    label: { en: 'What clouds are made of', pl: 'Z czego są chmury' },
    mars: { en: 'Water ice and CO₂ ice', pl: 'Lód wodny i lód CO₂' },
    earth: { en: 'Liquid water and water ice', pl: 'Ciekła woda i lód wodny' },
    cite: { en: '[@clancy2017,@king2013]', pl: '[@clancy2017,@king2013]' }
  },
  {
    label: { en: 'Highest clouds', pl: 'Najwyższe chmury' },
    mars: { en: 'CO₂ ice above 80 km', pl: 'Lód CO₂ powyżej 80 km' },
    earth: { en: 'Noctilucent clouds, around 83 km', pl: 'Obłoki srebrzyste, około 83 km' },
    cite: { en: '[@montmessin2007,@kiliani2015]', pl: '[@montmessin2007,@kiliani2015]' }
  }
];

/** Height diagram, 0–100 km: a bar from `from` to `to`, or a point when they are equal. */
export interface HeightItem {
  col: 'earth' | 'mars';
  from: number;
  to: number;
  label: T;
  /** Height (km) the label is centred on. */
  at: number;
}

export const HEIGHTS: HeightItem[] = [
  { col: 'earth', from: 0, to: 2, at: 3, label: { en: 'Low clouds, surface to 2 km [@wmo-atlas]', pl: 'Chmury niskie, od powierzchni do 2 km [@wmo-atlas]' } },
  { col: 'earth', from: 5, to: 13, at: 11, label: { en: 'Cirrus, 5–13 km (temperate) [@wmo-atlas]', pl: 'Cirrusy, 5–13 km (strefa umiarkowana) [@wmo-atlas]' } },
  { col: 'earth', from: 83, to: 83, at: 83, label: { en: 'Noctilucent clouds, about 83 km [@kiliani2015]', pl: 'Obłoki srebrzyste, około 83 km [@kiliani2015]' } },
  { col: 'mars', from: 0, to: 4, at: 3, label: { en: 'Night clouds and snow at Phoenix, lowest 4 km [@whiteway2009]', pl: 'Nocne chmury i śnieg przy Phoenix, do 4 km [@whiteway2009]' } },
  { col: 'mars', from: 10, to: 40, at: 25, label: { en: 'North polar hood, 10–40 km [@benson2011]', pl: 'Północny kaptur polarny, 10–40 km [@benson2011]' } },
  { col: 'mars', from: 60, to: 80, at: 68, label: { en: 'Detached mesospheric layers, 60–80 km [@clancy2007,@stevens2017]', pl: 'Oddzielone warstwy w mezosferze, 60–80 km [@clancy2007,@stevens2017]' } },
  { col: 'mars', from: 80, to: 100, at: 90, label: { en: 'CO₂-ice clouds above 80 km [@montmessin2007]', pl: 'Chmury lodu CO₂ powyżej 80 km [@montmessin2007]' } }
];

export const ANALOGUES: { mars: T; earth: T; difference: T; cite: T }[] = [
  {
    mars: { en: 'Aphelion cloud belt', pl: 'Pas chmur aphelium' },
    earth: { en: 'Cloud band of the intertropical convergence zone', pl: 'Pas chmur międzyzwrotnikowej strefy zbieżności' },
    difference: { en: 'Thin ice cloud that returns with one season of the year, in the rising branch of the solstice circulation, without tropical rain.', pl: 'Cienka chmura lodowa powracająca w jednej porze roku, we wznoszącej gałęzi cyrkulacji przesileniowej, bez tropikalnych deszczy.' },
    cite: { en: '[@clancy1996,@wolff2019]', pl: '[@clancy1996,@wolff2019]' }
  },
  {
    mars: { en: 'Arsia Mons elongated cloud', pl: 'Wydłużona chmura Arsia Mons' },
    earth: { en: 'Mountain wave and lenticular clouds', pl: 'Chmury falowe i soczewkowate' },
    difference: { en: 'Up to 1,800 km long, reaching the mesosphere, and renewed every morning for a season.', pl: 'Długa nawet na 1800 km, sięga mezosfery i przez cały sezon odnawia się każdego ranka.' },
    cite: { en: '[@hernandez2021]', pl: '[@hernandez2021]' }
  },
  {
    mars: { en: 'Polar hoods', pl: 'Kaptury polarne' },
    earth: { en: 'Winter cloudiness at high latitudes', pl: 'Zimowe zachmurzenie wysokich szerokości' },
    difference: { en: 'Thin water-ice layers whose occurrence is controlled mainly by temperature.', pl: 'Cienkie warstwy lodu wodnego, o których występowaniu decyduje głównie temperatura.' },
    cite: { en: '[@benson2010,@benson2011]', pl: '[@benson2010,@benson2011]' }
  },
  {
    mars: { en: 'Night-time snowfall from ice clouds', pl: 'Nocne opady śniegu z chmur lodowych' },
    earth: { en: 'Snow showers and virga', pl: 'Przelotny śnieg i virga' },
    difference: { en: 'Convection is driven by radiative cooling of the cloud particles at night.', pl: 'Konwekcję napędza nocne wychładzanie radiacyjne cząstek chmury.' },
    cite: { en: '[@spiga2017,@whiteway2009]', pl: '[@spiga2017,@whiteway2009]' }
  },
  {
    mars: { en: 'Mesospheric CO₂ clouds', pl: 'Mezosferyczne chmury CO₂' },
    earth: { en: 'Noctilucent clouds', pl: 'Obłoki srebrzyste' },
    difference: { en: 'Made of the main gas of the atmosphere; some have a cumulus-like form. Earth’s are water ice.', pl: 'Zbudowane z głównego gazu atmosfery; niektóre przypominają kształtem cumulusy. Ziemskie są z lodu wodnego.' },
    cite: { en: '[@montmessin2007,@kiliani2015]', pl: '[@montmessin2007,@kiliani2015]' }
  },
  {
    mars: { en: 'Dust storms', pl: 'Burze pyłowe' },
    earth: { en: 'Desert dust storms', pl: 'Pustynne burze pyłowe' },
    difference: { en: 'Some grow until they encircle the planet.', pl: 'Niektóre rozrastają się tak, że obejmują całą planetę.' },
    cite: { en: '[@cantor2001,@guzewich2019]', pl: '[@cantor2001,@guzewich2019]' }
  }
];

export const CIRCULATION: T[] = [
  {
    en: 'At the solstices the zonal-mean circulation of Mars is a single Hadley cell crossing the equator [@haberle1993]. Around northern winter solstice it is nearly global, with no terrestrial equivalent [@forget1999]. At the equinoxes there are two roughly symmetric cells, more like Earth’s [@haberle1993], whose mean circulation is usually drawn as three cells in each hemisphere [@schneider2006].',
    pl: 'W czasie przesileń średnia strefowo cyrkulacja Marsa to jedna komórka Hadleya przekraczająca równik [@haberle1993]. W okolicy północnego przesilenia zimowego obejmuje niemal całą planetę i nie ma ziemskiego odpowiednika [@forget1999]. W czasie równonocy występują dwie w przybliżeniu symetryczne komórki, bardziej przypominające ziemskie [@haberle1993]; średnią cyrkulację Ziemi przedstawia się zwykle jako trzy komórki na każdej półkuli [@schneider2006].'
  },
  {
    en: 'CO₂ condenses onto the winter pole and returns to the air in spring, so surface pressure changes through the year, as the Viking landers recorded [@hess1980,@james1992].',
    pl: 'CO₂ zamarza na zimowym biegunie i wiosną wraca do atmosfery, więc ciśnienie przy powierzchni zmienia się w ciągu roku, co zarejestrowały lądowniki Viking [@hess1980,@james1992].'
  },
  {
    en: 'The thin air heats and cools quickly, which drives thermal tides that appear as daily pressure oscillations at the surface [@zurek1976,@guzewich2016]. During the 2018 global dust storm the twice-daily component seen by Curiosity grew to 40 Pa [@guzewich2019].',
    pl: 'Rzadkie powietrze szybko się nagrzewa i stygnie, co napędza pływy termiczne widoczne przy powierzchni jako dobowe wahania ciśnienia [@zurek1976,@guzewich2016]. Podczas globalnej burzy pyłowej w 2018 r. półdobowa składowa mierzona przez Curiosity wzrosła do 40 Pa [@guzewich2019].'
  }
];
