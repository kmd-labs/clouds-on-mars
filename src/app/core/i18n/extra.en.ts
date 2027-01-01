import { ExtraDict } from './extra.types';

export const EXTRA_EN: ExtraDict = {
  madeWith: 'The code was written with the help of AI. The data come from public mission archives, and the sources and limits are described for each dataset.',
  legendFold: { show: 'Show the legend and coverage', hide: 'Hide the legend and coverage' },
  weather: {
    title: 'Weather at Curiosity',
    min: 'Air temperature, lowest',
    max: 'Air temperature, highest',
    pressure: 'Air pressure',
    sunrise: 'Sunrise (local time)',
    sunset: 'Sunset (local time)',
    daysAgo: { one: '{n} day ago', few: '{n} days ago', other: '{n} days ago' },
    credit: 'REMS: NASA/JPL-Caltech/CAB (CSIC-INTA). For outreach only.'
  },
  notes: {
    title: 'What to see',
    previous: 'Previous note',
    next: 'Next note',
    close: 'Close the note',
    available: 'there is a note for this day',
    items: {
      'tes-belt': 'Along its tracks of this day TES measured about four times more water ice between 10° S and 30° N than at 30–60° N. This is the season of the low-latitude cloud belt [@clancy1996].',
      'moc-volcanoes': 'Bluish-white cloud covers the western slopes of Olympus Mons and Elysium Mons in this MOC colour map. The bright oval in the far south is the Hellas basin, where white can also be frost.',
      'marci-belt': 'Late northern spring (Ls 68°): MARCI’s mean water-ice optical depth is 0.14 between 10° S and 30° N, and 0.02 at 30–60° N. The low-latitude cloud belt forms in this season [@clancy1996].',
      elysium: 'A compact cloud sits on Elysium Mons in the Hope and MAVEN maps of this day. The Mars Express photo taken at 20:34 UTC shows a pale patch there too, close to the edge of what the camera saw.',
      'acs-south': 'At 32.6° S, 286.5° E, ACS looked at the Sun through the atmosphere and found water ice as high as 52 km. It is one profile at one place, not a map of the cloud.',
      twilight: 'On 1–3 December MAVEN saw six clouds beyond the day side still lit by the Sun, at least 28–50 km high. AI picked them out by eye; no scientist has checked them.',
      'acs-highest': 'The highest of the nine ACS profiles in the app: water ice up to 54.5 km, at 48.5° S, 318.9° E.'
    }
  },
  share: { label: 'Share this view', copied: 'Link copied', failed: 'Could not copy the link' },
  readout: {
    title: 'Value at this place',
    close: 'Close the readout',
    measured: 'Measured',
    estimated: 'Estimated',
    average: 'Average of measurements',
    noData: 'No data',
    picture: 'Picture',
    detected: 'Detected automatically',
    loading: 'Reading…',
    error: 'The value could not be read',
    playing: 'Pause to read the value',
    near: 'Nearest named place',
    levels: { veryLow: 'Very low', low: 'Low', moderate: 'Moderate', high: 'High', top: 'At or above the top' },
    onScale: '{level} on the colour scale (0–{max})',
    relative: 'A relative index, not an optical depth.',
    co2: 'Conditions for CO₂ ice, not an observed cloud.',
    pictureNote: 'This is a picture: it has no numbers to read.',
    pointsNote: 'Single profiles: there is no map value here. Open a ring’s profile instead.',
    noDataNote: 'Nothing was measured in this map cell.',
    averageDays: 'Days observed here: {days}',
    fromEarlier: 'Not seen this day: measured {days} day(s) earlier.',
    interpolated: 'Gap filled by interpolating this day’s surroundings.',
    typical: 'Gap filled with the typical season from MRO/MARCI (Mars Years 34–36).',
    modelled: 'Gap filled by a model: the MARCI typical season, scaled by this day’s observations.',
    occurrence: 'Share of days with this cloud shape here',
    source: 'Source',
    wholeDay: 'daily map',
    lsRange: 'average over Ls {from}–{to}°'
  }
};
