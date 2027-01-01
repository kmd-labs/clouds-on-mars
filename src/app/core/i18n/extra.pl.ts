import { ExtraDict } from './extra.types';

export const EXTRA_PL: ExtraDict = {
  madeWith: 'Kod powstał z pomocą AI. Dane pochodzą z archiwów misji, a źródła i ograniczenia są opisane przy każdym zbiorze.',
  legendFold: { show: 'Pokaż legendę i pokrycie', hide: 'Ukryj legendę i pokrycie' },
  weather: {
    title: 'Pogoda przy Curiosity',
    min: 'Temperatura powietrza, najniższa',
    max: 'Temperatura powietrza, najwyższa',
    pressure: 'Ciśnienie powietrza',
    sunrise: 'Wschód Słońca (czas lokalny)',
    sunset: 'Zachód Słońca (czas lokalny)',
    daysAgo: { one: '{n} dzień temu', few: '{n} dni temu', other: '{n} dni temu' },
    credit: 'REMS: NASA/JPL-Caltech/CAB (CSIC-INTA). Tylko do popularyzacji.'
  },
  notes: {
    title: 'Co zobaczyć',
    previous: 'Poprzednia notatka',
    next: 'Następna notatka',
    close: 'Zamknij notatkę',
    available: 'jest notatka do tego dnia',
    items: {
      'tes-belt': 'Na swoich śladach z tego dnia TES zmierzył około cztery razy więcej lodu wodnego między 10° S a 30° N niż na 30–60° N. To pora pasa chmur na niskich szerokościach [@clancy1996].',
      'moc-volcanoes': 'Na tej barwnej mapie MOC niebieskobiała chmura okrywa zachodnie stoki Olympus Mons i Elysium Mons. Jasny owal daleko na południu to basen Hellas, gdzie biel może też być szronem.',
      'marci-belt': 'Późna północna wiosna (Ls 68°): średnia grubość optyczna lodu wodnego z MARCI wynosi 0,14 między 10° S a 30° N i 0,02 na 30–60° N. W tej porze powstaje pas chmur na niskich szerokościach [@clancy1996].',
      elysium: 'Na mapach Hope i MAVEN z tego dnia na Elysium Mons leży zwarta chmura. Zdjęcie Mars Express z 20:34 UTC też pokazuje tam jasną plamę, blisko krawędzi obszaru widzianego przez kamerę.',
      'acs-south': 'W punkcie 32,6° S, 286,5° E instrument ACS patrzył na Słońce przez atmosferę i wykrył lód wodny aż do 52 km. To jeden profil z jednego miejsca, nie mapa chmury.',
      twilight: 'Od 1 do 3 grudnia MAVEN widział za dzienną stroną sześć chmur wciąż oświetlonych przez Słońce, na wysokości co najmniej 28–50 km. Wybrała je na oko AI; żaden naukowiec ich nie sprawdził.',
      'acs-highest': 'Najwyższy z dziewięciu profili ACS w aplikacji: lód wodny do 54,5 km, w punkcie 48,5° S, 318,9° E.'
    }
  },
  share: { label: 'Udostępnij ten widok', copied: 'Skopiowano link', failed: 'Nie udało się skopiować linku' },
  readout: {
    title: 'Wartość w tym miejscu',
    close: 'Zamknij odczyt',
    measured: 'Pomiar',
    estimated: 'Szacunek',
    average: 'Średnia z pomiarów',
    noData: 'Brak danych',
    picture: 'Obraz',
    detected: 'Wykryte automatycznie',
    loading: 'Odczytuję…',
    error: 'Nie udało się odczytać wartości',
    playing: 'Zatrzymaj, aby odczytać wartość',
    near: 'Najbliższe nazwane miejsce',
    levels: { veryLow: 'Bardzo niska', low: 'Niska', moderate: 'Umiarkowana', high: 'Wysoka', top: 'Na szczycie skali lub powyżej' },
    onScale: '{level} na skali barw (0–{max})',
    relative: 'Wskaźnik względny, nie grubość optyczna.',
    co2: 'Warunki dla lodu CO₂, a nie zaobserwowana chmura.',
    pictureNote: 'To jest obraz: nie ma w nim liczb do odczytania.',
    pointsNote: 'Pojedyncze profile: tu nie ma wartości na mapie. Otwórz profil z któregoś okręgu.',
    noDataNote: 'W tej komórce mapy nic nie zmierzono.',
    averageDays: 'Dni z obserwacją w tym miejscu: {days}',
    fromEarlier: 'Tego dnia nie widziano: pomiar sprzed {days} dni.',
    interpolated: 'Luka uzupełniona przez interpolację otoczenia z tego dnia.',
    typical: 'Luka uzupełniona typowym sezonem z MRO/MARCI (lata marsjańskie 34–36).',
    modelled: 'Luka uzupełniona modelem: typowy sezon MARCI przeskalowany obserwacjami z tego dnia.',
    occurrence: 'Udział dni z tym kształtem chmur w tym miejscu',
    source: 'Źródło',
    wholeDay: 'mapa dzienna',
    lsRange: 'średnia z Ls {from}–{to}°'
  }
};
