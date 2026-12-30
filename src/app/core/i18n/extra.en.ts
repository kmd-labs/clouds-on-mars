import { ExtraDict } from './extra.types';

export const EXTRA_EN: ExtraDict = {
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
