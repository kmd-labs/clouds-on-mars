/**
 * The day-night boundary as drawn on a flat whole-planet map. Map units: x = longitude + 180 (0..360),
 * y = 90 - latitude (0..180). The boundary is the great circle 90° from the subsolar point.
 */
import { SubsolarPoint } from './mars-clock';

const RAD = Math.PI / 180;

export interface NightMap {
  /** SVG paths of the night and the day side, closed. */
  night: string;
  day: string;
  /** SVG path of the boundary alone. */
  line: string;
  sun: { x: number; y: number };
}

export function nightMap(sun: SubsolarPoint): NightMap {
  // At the equinox the circle runs along two meridians: a hair of declination keeps one latitude per longitude
  const dec = Math.abs(sun.lat) < 0.001 ? 0.001 : sun.lat;
  const sunX = sun.lon + 180;
  const xs: number[] = [];
  for (let x = 0; x <= 360; x += 2) xs.push(x);
  // Near the equinox the boundary turns sharply where it crosses the equator, 90° either side of the Sun
  for (const turn of [sunX - 90, sunX + 90]) {
    const x = ((turn % 360) + 360) % 360;
    xs.push(Math.max(0, x - 0.01), x, Math.min(360, x + 0.01));
  }
  xs.sort((a, b) => a - b);
  const points = xs.map(x => {
    const lat = Math.atan(-Math.cos((x - sunX) * RAD) / Math.tan(dec * RAD)) / RAD;
    return `${x.toFixed(2)} ${(90 - lat).toFixed(2)}`;
  });
  const line = `M${points.join('L')}`;
  // The pole turned away from the Sun is in the night
  const pole = dec > 0 ? 180 : 0;
  return { line, night: `${line}L360 ${pole}L0 ${pole}Z`, day: `${line}L360 ${180 - pole}L0 ${180 - pole}Z`, sun: { x: sunX, y: 90 - sun.lat } };
}
