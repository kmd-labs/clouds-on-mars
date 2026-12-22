/**
 * Speed ramp of the wind streaks (and of the legend), calm -> strong. Bright, saturated stops: the streaks
 * are drawn thin, over every basemap and every cloud colour scale, with a dark shadow line under them.
 * Shared by the WebGL layer (a 1-D texture) and the dock legend (a CSS gradient).
 */
export const WIND_RAMP: readonly (readonly [number, string])[] = [
  [0, '#e6f4ff'],
  [0.3, '#7fd0ff'],
  [0.6, '#ffe27a'],
  [0.85, '#ff9650'],
  [1, '#ff4f86']
];

export function windRampCss(): string {
  return `linear-gradient(90deg, ${WIND_RAMP.map(([t, c]) => `${c} ${Math.round(t * 100)}%`).join(', ')})`;
}
