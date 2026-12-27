/**
 * The display face (Chakra Petch, `--font-display` in styles/_hud.scss) for text drawn on a canvas or measured
 * for the map. DOM text takes the token from the stylesheet.
 */
export function displayFont(): string {
  return getComputedStyle(document.documentElement).getPropertyValue('--font-display').trim() || 'sans-serif';
}
