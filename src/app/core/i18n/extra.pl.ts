import { ExtraDict } from './extra.types';

export const EXTRA_PL: ExtraDict = {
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
