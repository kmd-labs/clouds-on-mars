/** How a profile's place and time are written (the same in both languages). */

/** 5.72 -> "05:43". */
export function localTime(hours: number): string {
  const min = Math.round(hours * 60) % 1440;
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

/** "74.5° N 25.9° E"; the longitude is east positive, -180..180. */
export function place(lat: number, lon: number): string {
  return `${Math.abs(lat).toFixed(1)}° ${lat < 0 ? 'S' : 'N'} ${Math.abs(lon).toFixed(1)}° ${lon < 0 ? 'W' : 'E'}`;
}
