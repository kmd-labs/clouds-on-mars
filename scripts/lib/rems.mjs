/**
 * Curiosity's latest weather from the public REMS feed (mars.nasa.gov, CAB). The file is large and its own
 * disclaimer says it is for outreach only: just the newest sol's few values are kept.
 * A value the feed marks as missing ('--') is null; nothing is filled in.
 */
export const REMS_URL = 'https://mars.nasa.gov/rss/api/?feed=weather&category=msl&feedtype=json';

const number = v => (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : null);
const clock = v => (typeof v === 'string' && /^\d{1,2}:\d{2}$/.test(v) ? v : null);

/** The newest sol with a temperature or a pressure, or null when the feed has none. */
export function latestSol(feed) {
  const soles = (feed?.soles ?? [])
    .map(s => ({
      date: /^\d{4}-\d{2}-\d{2}$/.test(s.terrestrial_date) ? s.terrestrial_date : null,
      sol: number(s.sol),
      minC: number(s.min_temp),
      maxC: number(s.max_temp),
      pressurePa: number(s.pressure),
      sunrise: clock(s.sunrise),
      sunset: clock(s.sunset)
    }))
    .filter(s => s.date && s.sol !== null && (s.minC !== null || s.maxC !== null || s.pressurePa !== null));
  return soles.sort((a, b) => b.sol - a.sol)[0] ?? null;
}

/** The newest values; `previous` (and a warning, never an error) when the feed cannot be read. */
export async function curiosityWeather(previous) {
  try {
    const r = await fetch(REMS_URL, { headers: { 'User-Agent': 'mars-clouds-pipeline' }, signal: AbortSignal.timeout(60_000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const latest = latestSol(await r.json());
    if (!latest) throw new Error('no sol with values');
    return latest;
  } catch (e) {
    console.warn(`  Curiosity weather: ${e.message}${previous ? ' (keeping previous values)' : ''}`);
    return previous;
  }
}
