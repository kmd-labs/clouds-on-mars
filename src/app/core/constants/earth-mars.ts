/**
 * Landing-page section "Mars and Earth: one sky physics, two worlds": a plain-language comparison of the two
 * atmospheres. Bilingual catalogue content (same {en, pl} pattern as science.ts); every figure is sourced in
 * `refs` below and phrased with "about/typically" where the literature gives a range.
 */
type T = { en: string; pl: string };

export interface GlanceCard {
  label: T;
  mars: T;
  earth: T;
}

export interface TypeCard {
  mars: T;
  earth: T;
  text: T;
  cite: string;
}

export type HeightItem =
  | { id: string; col: 'earth' | 'mars'; kind: 'bar'; from: number; to: number; label: T; labelAt: number }
  | { id: string; col: 'earth' | 'mars'; kind: 'line' | 'point'; at: number; label: T; labelAt: number };

export const EARTH_MARS = {
  nav: { en: 'Mars & Earth', pl: 'Mars i Ziemia' } as T,
  title: { en: 'Mars and Earth: one sky physics, two worlds', pl: 'Mars i Ziemia: ta sama fizyka nieba, dwa światy' } as T,
  lead: {
    en: 'A reader asked how Martian weather compares with ours. The honest answer: the same physics (air that rises, cools, condenses and falls) plays out in a very different setting. Here is a quick tour, from the numbers to the clouds to the winds.',
    pl: 'Jeden z czytelników zapytał, jak marsjańska pogoda ma się do naszej. Uczciwa odpowiedź: ta sama fizyka (powietrze unosi się, stygnie, skrapla i opada) działa w zupełnie innych warunkach. Oto krótki przegląd: od liczb, przez chmury, po wiatry.'
  } as T,

  glance: {
    title: { en: 'At a glance', pl: 'W skrócie' } as T,
    mars: { en: 'Mars', pl: 'Mars' } as T,
    earth: { en: 'Earth', pl: 'Ziemia' } as T,
    cards: [
      {
        label: { en: 'Surface pressure', pl: 'Ciśnienie przy powierzchni' },
        mars: { en: 'about 6 hPa', pl: 'około 6 hPa' },
        earth: { en: '1013 hPa (Mars has about 0.6% of that)', pl: '1013 hPa (Mars ma około 0,6% tej wartości)' }
      },
      {
        label: { en: 'Air', pl: 'Powietrze' },
        mars: { en: 'about 95% CO₂', pl: 'około 95% CO₂' },
        earth: { en: '78% N₂ and 21% O₂', pl: '78% N₂ i 21% O₂' }
      },
      {
        label: { en: 'Mean surface temperature', pl: 'Średnia temperatura przy powierzchni' },
        mars: { en: 'about −60 °C', pl: 'około −60 °C' },
        earth: { en: 'about +15 °C', pl: 'około +15 °C' }
      },
      {
        label: { en: 'What clouds are made of', pl: 'Z czego są chmury' },
        mars: { en: 'Water-ice crystals; CO₂ ice very high up or in the polar night', pl: 'Kryształki lodu wodnego; lód CO₂ bardzo wysoko lub w nocy polarnej' },
        earth: { en: 'Liquid droplets and ice', pl: 'Krople wody i lód' }
      },
      {
        label: { en: 'How much sky they cover', pl: 'Ile nieba zasłaniają' },
        mars: { en: 'Mostly thin: you can usually see the ground through them (optical depth typically below 1)', pl: 'Głównie cienkie: zwykle widać przez nie grunt (głębokość optyczna typowo poniżej 1)' },
        earth: { en: 'About two-thirds of the planet is cloud-covered at any time', pl: 'Około dwóch trzecich planety jest w każdej chwili pokryte chmurami' }
      }
    ] as GlanceCard[]
  },

  heights: {
    title: { en: 'How high are the clouds?', pl: 'Jak wysoko są chmury?' } as T,
    lead: {
      en: 'Mars has a thin, cold atmosphere, but a tall one: its water-ice clouds float mostly 10–40 km up, above almost all of Earth’s weather, and its highest clouds, made of frozen CO₂, reach as high as Earth’s noctilucent clouds. Its tallest volcano is more than twice the height of Everest.',
      pl: 'Atmosfera Marsa jest rzadka i zimna, ale wysoka: chmury lodu wodnego unoszą się tam głównie 10–40 km nad powierzchnią, ponad niemal całą ziemską pogodą, a najwyższe chmury, z zamarzniętego CO₂, sięgają tak wysoko jak ziemskie obłoki srebrzyste. Najwyższy wulkan jest ponad dwa razy wyższy od Everestu.'
    } as T,
    axis: { en: 'Height above the surface (km)', pl: 'Wysokość nad powierzchnią (km)' } as T,
    earth: { en: 'Earth', pl: 'Ziemia' } as T,
    mars: { en: 'Mars', pl: 'Mars' } as T,
    aria: {
      en: 'Diagram of cloud heights from 0 to 100 km. Earth: cumulus about 0.5 to 2 km, cirrus about 6 to 13 km, noctilucent clouds about 76 to 85 km, Everest 8.8 km. Mars: ice cloud and snow seen by Phoenix about 4 km, water-ice clouds typically 10 to 40 km, Olympus Mons 22 km, CO₂-ice clouds about 60 to 100 km.',
      pl: 'Wykres wysokości chmur od 0 do 100 km. Ziemia: cumulusy około 0,5 do 2 km, cirrusy około 6 do 13 km, obłoki srebrzyste około 76 do 85 km, Mount Everest 8,8 km. Mars: chmura lodowa i śnieg widziane przez Phoenix około 4 km, chmury z lodu wodnego typowo 10 do 40 km, Olympus Mons 22 km, chmury z lodu CO₂ około 60 do 100 km.'
    } as T,
    items: [
      { id: 'cumulus', col: 'earth', kind: 'bar', from: 0.5, to: 2, label: { en: 'Cumulus 0.5–2', pl: 'Cumulus 0,5–2' }, labelAt: 1.2 },
      { id: 'everest', col: 'earth', kind: 'line', at: 8.8, label: { en: 'Everest 8.8', pl: 'Everest 8,8' }, labelAt: 8.8 },
      { id: 'cirrus', col: 'earth', kind: 'bar', from: 6, to: 13, label: { en: 'Cirrus 6–13', pl: 'Cirrus 6–13' }, labelAt: 15.5 },
      { id: 'nlc', col: 'earth', kind: 'bar', from: 76, to: 85, label: { en: 'Noctilucent 76–85', pl: 'Srebrzyste 76–85' }, labelAt: 80.5 },
      { id: 'phoenix', col: 'mars', kind: 'point', at: 4, label: { en: 'Phoenix ice cloud, snow ~4', pl: 'Phoenix: chmura, śnieg ~4' }, labelAt: 4 },
      { id: 'olympus', col: 'mars', kind: 'line', at: 22, label: { en: 'Olympus Mons 22', pl: 'Olympus Mons 22' }, labelAt: 22 },
      { id: 'ice', col: 'mars', kind: 'bar', from: 10, to: 40, label: { en: 'Water-ice clouds 10–40', pl: 'Chmury lodu wodnego 10–40' }, labelAt: 33 },
      { id: 'co2', col: 'mars', kind: 'bar', from: 60, to: 100, label: { en: 'CO₂-ice clouds 60–100', pl: 'Chmury lodu CO₂ 60–100' }, labelAt: 80 }
    ] as HeightItem[],
    note: {
      en: 'Typical ranges, not hard limits. Martian water-ice clouds: Mars Climate Sounder climatology (Heavens et al. 2010); the 4 km night-time cloud and snow: Phoenix lidar (Whiteway et al. 2009); the highest clouds are CO₂ ice (Montmessin et al. 2007; Määttänen et al. 2010).',
      pl: 'Typowe zakresy, nie twarde granice. Marsjańskie chmury lodu wodnego: klimatologia Mars Climate Sounder (Heavens i in. 2010); nocna chmura i śnieg na 4 km: lidar sondy Phoenix (Whiteway i in. 2009); najwyższe chmury to lód CO₂ (Montmessin i in. 2007; Määttänen i in. 2010).'
    } as T,
    cta: { en: 'See real cloud heights measured by MCS', pl: 'Zobacz prawdziwe wysokości chmur zmierzone przez MCS' } as T
  },

  types: {
    title: { en: 'Cloud types and their Earth cousins', pl: 'Rodzaje chmur i ich ziemscy kuzyni' } as T,
    lead: {
      en: 'Mars clouds are not copies of ours, but many have a familiar relative. The pairings are loose analogies: similar cause, very different air.',
      pl: 'Chmury marsjańskie nie są kopiami naszych, ale wiele z nich ma znajomego krewnego. To luźne analogie: podobna przyczyna, zupełnie inne powietrze.'
    } as T,
    marsLabel: { en: 'On Mars', pl: 'Na Marsie' } as T,
    earthLabel: { en: 'Earth cousin', pl: 'Ziemski kuzyn' } as T,
    cards: [
      {
        mars: { en: 'Aphelion cloud belt', pl: 'Pas chmur aphelium' },
        earth: { en: 'The ITCZ cloud band', pl: 'Pas chmur strefy ITCZ' },
        text: {
          en: 'In northern spring and summer a band of thin ice clouds wraps around the equator. Like the tropical rain belt on Earth, it forms where air rises in the Hadley circulation.',
          pl: 'Na północną wiosnę i lato wokół równika ciągnie się pas cienkich chmur lodowych. Podobnie jak tropikalny pas deszczowy na Ziemi, powstaje tam, gdzie powietrze unosi się w cyrkulacji Hadleya.'
        },
        cite: 'Clancy et al. 1996'
      },
      {
        mars: { en: 'Volcano clouds and the Arsia Mons Elongated Cloud', pl: 'Chmury na wulkanach i wydłużona chmura Arsia Mons' },
        earth: { en: 'Mountain wave and lenticular clouds', pl: 'Chmury orograficzne i soczewkowate' },
        text: {
          en: 'Air forced up over the giant volcanoes cools and clouds over. One such cloud, near Arsia Mons, can reach about 1800 km in length; it forms in the early morning and fades within a few hours.',
          pl: 'Powietrze wypychane w górę nad gigantycznymi wulkanami stygnie i tworzy chmury. Jedna z nich, przy Arsia Mons, potrafi mieć około 1800 km długości; powstaje wcześnie rano i w ciągu kilku godzin znika.'
        },
        cite: 'Hernández-Bernal et al. 2021'
      },
      {
        mars: { en: 'Polar hoods', pl: 'Czapy polarne chmur' },
        earth: { en: 'High-latitude winter cloudiness', pl: 'Zimowe zachmurzenie wysokich szerokości' },
        text: {
          en: 'Over the autumn and winter pole a wide cap of cloud builds up. Loosely comparable to the cloudy winter storm tracks at high latitudes on Earth.',
          pl: 'Nad biegunem jesienią i zimą narasta szeroka czapa chmur. Luźno przypomina zachmurzone zimowe szlaki burz na wysokich szerokościach Ziemi.'
        },
        cite: 'Benson et al. 2011'
      },
      {
        mars: { en: '“Martian cumulus”: convective snow', pl: '„Marsjańskie cumulusy”: śnieg z konwekcji' },
        earth: { en: 'Cumulus, convective showers and virga', pl: 'Cumulusy, przelotne opady i virga' },
        text: {
          en: 'At night, convection inside water-ice clouds can drop snow in fast bursts. The Phoenix lander also saw trails of falling ice, much like virga, rain that evaporates before it reaches the ground.',
          pl: 'W nocy konwekcja wewnątrz chmur z lodu wodnego potrafi zrzucać śnieg w krótkich, gwałtownych porywach. Lądownik Phoenix widział też smugi opadającego lodu, podobne do virgi, czyli deszczu parującego, zanim dotrze do ziemi.'
        },
        cite: 'Spiga et al. 2017; Whiteway et al. 2009'
      },
      {
        mars: { en: 'Mesospheric CO₂ clouds', pl: 'Chmury CO₂ w mezosferze' },
        earth: { en: 'Noctilucent clouds', pl: 'Obłoki srebrzyste' },
        text: {
          en: 'Some of the highest clouds on Mars are made of CO₂ ice, and some have a cumulus-like, puffy look. On Earth the highest clouds are noctilucent clouds, also in the mesosphere.',
          pl: 'Niektóre z najwyższych chmur Marsa składają się z lodu CO₂, a część wygląda jak kłębiaste cumulusy. Na Ziemi najwyższe chmury to obłoki srebrzyste, również w mezosferze.'
        },
        cite: 'Montmessin et al. 2007; Määttänen et al. 2010'
      },
      {
        mars: { en: 'Dust storms', pl: 'Burze pyłowe' },
        earth: { en: 'Haboobs', pl: 'Haboby' },
        text: {
          en: 'Local dust storms look somewhat like desert dust storms on Earth, though they are driven differently. Planet-encircling dust storms (such as the one in 2018, Mars Year 34) have no Earth equivalent.',
          pl: 'Lokalne burze pyłowe przypominają nieco ziemskie burze pustynne, choć napędza je co innego. Burze pyłowe oplatające całą planetę (jak ta z 2018 roku, rok marsjański 34) nie mają ziemskiego odpowiednika.'
        },
        cite: 'Cantor et al. 2001; Guzewich et al. 2019'
      }
    ] as TypeCard[],
    zoo: {
      en: 'Want to help? The Zooniverse project “Cloudspotting on Mars: Shapes” asks volunteers to classify exactly these cloud shapes in real orbiter images.',
      pl: 'Chcesz pomóc? Projekt Zooniverse „Cloudspotting on Mars: Shapes” prosi wolontariuszy o klasyfikowanie właśnie takich kształtów chmur na prawdziwych zdjęciach z orbity.'
    } as T,
    zooCta: { en: 'Join Cloudspotting on Mars', pl: 'Dołącz do Cloudspotting on Mars' } as T,
    zooUrl: 'https://www.zooniverse.org/projects/matteocrismani/cloudspotting-on-mars-shapes'
  },

  air: {
    title: { en: 'Air currents', pl: 'Prądy powietrza' } as T,
    lead: {
      en: 'Clouds follow the winds. On Earth the air in each hemisphere is organised into three circulation cells. Mars, with a thinner atmosphere and no oceans, can instead run one huge cell from one hemisphere to the other.',
      pl: 'Chmury podążają za wiatrami. Na Ziemi powietrze w każdej półkuli układa się w trzy komórki cyrkulacji. Mars, z cieńszą atmosferą i bez oceanów, potrafi mieć jedną ogromną komórkę, sięgającą z jednej półkuli do drugiej.'
    } as T,
    schematic: { en: 'Schematic, not to scale', pl: 'Schemat, nie w skali' } as T,
    earthTitle: { en: 'Earth: three cells per hemisphere', pl: 'Ziemia: trzy komórki w każdej półkuli' } as T,
    marsTitle: { en: 'Mars near northern winter solstice: one big cell', pl: 'Mars w okolicy północnego przesilenia zimowego: jedna duża komórka' } as T,
    hadley: { en: 'Hadley', pl: 'Hadleya' } as T,
    ferrel: { en: 'Ferrel', pl: 'Ferrela' } as T,
    polar: { en: 'Polar', pl: 'polarna' } as T,
    marsCell: { en: 'Hadley cell', pl: 'Komórka Hadleya' } as T,
    rises: { en: 'rises: summer subtropics', pl: 'wznosi się: lato, podzwrotnik' } as T,
    sinks: { en: 'sinks: winter high latitudes', pl: 'opada: zima, wysokie szerokości' } as T,
    ariaEarth: {
      en: 'Schematic cross-section of Earth’s atmosphere with Hadley, Ferrel and polar circulation cells in each hemisphere.',
      pl: 'Schematyczny przekrój atmosfery Ziemi z komórkami cyrkulacji Hadleya, Ferrela i polarnymi w każdej półkuli.'
    } as T,
    ariaMars: {
      en: 'Schematic cross-section of the Martian atmosphere near northern winter solstice: one Hadley cell rising in the summer subtropics, crossing the equator and sinking at high latitudes of the winter hemisphere.',
      pl: 'Schematyczny przekrój atmosfery Marsa w okolicy północnego przesilenia zimowego: jedna komórka Hadleya unosi się w letnim podzwrotniku, przekracza równik i opada na wysokich szerokościach zimowej półkuli.'
    } as T,
    facts: [
      {
        title: { en: 'The air that freezes', pl: 'Powietrze, które zamarza' },
        text: {
          en: 'Over a Martian year up to about a quarter of the atmosphere freezes onto the winter poles, mostly in southern winter, and returns to the air in spring. Surface pressure therefore swings by roughly 25–30% over the Martian year, as the Viking landers measured. Earth has nothing like it.',
          pl: 'W ciągu marsjańskiego roku do mniej więcej jednej czwartej atmosfery zamarza na zimowych biegunach, głównie zimą na południu, a wiosną wraca do powietrza. Ciśnienie przy powierzchni zmienia się więc o mniej więcej 25–30% w ciągu marsjańskiego roku, co zmierzyły lądowniki Viking. Ziemia nie ma niczego podobnego.'
        }
      },
      {
        title: { en: 'Daily pressure waves', pl: 'Dobowe fale ciśnienia' },
        text: {
          en: 'Because the thin air heats and cools so quickly, strong thermal tides sweep around the planet each sol: the surface pressure rises and falls by a few percent every sol (more in big dust storms), against about 0.1% on Earth.',
          pl: 'Ponieważ cienkie powietrze tak szybko się nagrzewa i stygnie, co sol po planecie przebiegają silne pływy termiczne: ciśnienie przy powierzchni co sol rośnie i spada o kilka procent (więcej podczas wielkich burz pyłowych), na Ziemi o ok. 0,1%.'
        }
      }
    ] as { title: T; text: T }[]
  },

  refsTitle: { en: 'References for this section', pl: 'Źródła dla tej sekcji' } as T,
  refs: [
    { text: 'NASA Planetary Fact Sheets: Mars and Earth (pressure, composition, temperature).', url: 'https://nssdc.gsfc.nasa.gov/planetary/factsheet/marsfact.html' },
    { text: 'King, M. D. et al. (2013). Spatial and temporal distribution of clouds observed by MODIS. IEEE TGRS 51, 3826–3852.', url: 'https://doi.org/10.1109/TGRS.2012.2227333' },
    { text: 'Smith, M. D. (2004). Interannual variability in TES atmospheric observations of Mars during 1999–2003. Icarus 167, 148–165.', url: 'https://doi.org/10.1016/j.icarus.2003.09.010' },
    { text: 'WMO International Cloud Atlas (cloud genera and heights; noctilucent clouds).', url: 'https://cloudatlas.wmo.int' },
    { text: 'Smith, D. E. et al. (1999). The global topography of Mars and implications for surface evolution. Science 284, 1495–1503 (Olympus Mons).', url: 'https://doi.org/10.1126/science.284.5419.1495' },
    { text: 'Whiteway, J. A. et al. (2009). Mars water-ice clouds and precipitation. Science 325, 68–70.', url: 'https://doi.org/10.1126/science.1172344' },
    { text: 'Heavens, N. G. et al. (2010). Water ice clouds over the Martian tropics during northern summer. Geophys. Res. Lett. 37, L18202.', url: 'https://doi.org/10.1029/2010GL044610' },
    { text: 'Montmessin, F. et al. (2007). Hyperspectral imaging of convective CO₂ ice clouds in the equatorial mesosphere of Mars. JGR 112, E11S90.', url: 'https://doi.org/10.1029/2007JE002944' },
    { text: 'Määttänen, A. et al. (2010). Mapping the mesospheric CO₂ clouds on Mars: MEx/OMEGA and MEx/HRSC observations and challenges for atmospheric models. Icarus 209, 452–469.', url: 'https://doi.org/10.1016/j.icarus.2010.05.017' },
    { text: 'Clancy, R. T. et al. (1996). Water vapor saturation at low altitudes around Mars aphelion: a key to Mars climate? Icarus 122, 36–62.', url: 'https://doi.org/10.1006/icar.1996.0108' },
    { text: 'Hernández-Bernal, J. et al. (2021). An extremely elongated cloud over Arsia Mons volcano on Mars: I. Life cycle. JGR Planets 126, e2020JE006517.', url: 'https://doi.org/10.1029/2020JE006517' },
    { text: 'Spiga, A. et al. (2017). Snow precipitation on Mars driven by cloud-induced night-time convection. Nature Geoscience 10, 652–657.', url: 'https://doi.org/10.1038/ngeo3008' },
    { text: 'Haberle, R. M. et al. (1993). Mars atmospheric dynamics as simulated by the NASA/Ames general circulation model 1. The zonal-mean circulation. JGR 98, 3093–3123.', url: 'https://doi.org/10.1029/92JE02946' },
    { text: 'Forget, F. et al. (1999). Improved general circulation models of the Martian atmosphere from the surface to above 80 km. JGR 104, 24155–24175.', url: 'https://doi.org/10.1029/1999JE001025' },
    { text: 'Read, P. L. & Lewis, S. R. (2004). The Martian Climate Revisited. Springer-Praxis.' },
    { text: 'Hess, S. L. et al. (1980). The annual cycle of pressure on Mars measured by Viking Landers 1 and 2. GRL 7, 197–200.', url: 'https://doi.org/10.1029/GL007i003p00197' },
    { text: 'James, P. B. et al. (1992). The seasonal cycle of carbon dioxide on Mars. In Mars (Univ. of Arizona Press), 934–968.' },
    { text: 'Zurek, R. W. (1976). Diurnal tide in the Martian atmosphere. J. Atmos. Sci. 33, 321–337.', url: 'https://doi.org/10.1175/1520-0469(1976)033%3C0321:dtitma%3E2.0.co;2' },
    { text: 'Guzewich, S. D. et al. (2016). Atmospheric tides in Gale Crater, Mars. Icarus 268, 37–49.', url: 'https://doi.org/10.1016/j.icarus.2015.12.028' },
    { text: 'Cantor, B. A. et al. (2001). Martian dust storms: 1999 Mars Orbiter Camera observations. JGR 106, 23653–23687.', url: 'https://doi.org/10.1029/2000JE001310' },
    { text: 'Guzewich, S. D. et al. (2019). Mars Science Laboratory observations of the 2018/Mars Year 34 global dust storm. GRL 46, 71–79.', url: 'https://doi.org/10.1029/2018GL080839' },
    { text: 'Benson, J. L. et al. (2011). Mars’ north polar hood as observed by the Mars Climate Sounder. JGR 116, E03008.', url: 'https://doi.org/10.1029/2010JE003693' }
  ] as { text: string; url: string }[]
};
