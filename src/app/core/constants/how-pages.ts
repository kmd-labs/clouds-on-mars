/**
 * The subpages of the introduction ("How we made it"): their ids and addresses. Small and loaded with the page;
 * their text is in how-pages-content.ts, which is downloaded only when one is opened.
 */
export const HOW_IDS = ['maps', 'twilight', 'photos', 'shapes', 'heights', 'wind', 'gaps', 'time'] as const;

export type HowId = (typeof HOW_IDS)[number];

/** The address of a subpage: `#how=twilight`. Such a hash is not a link to the map. */
export const HOW_PREFIX = '#how=';

export const isHowHash = (hash: string): boolean => hash.startsWith(HOW_PREFIX);

/** The subpage a hash names; null for any other hash, an unknown id included. */
export function howFromHash(hash: string): HowId | null {
  const id = isHowHash(hash) ? hash.slice(HOW_PREFIX.length) : '';
  return (HOW_IDS as readonly string[]).includes(id) ? (id as HowId) : null;
}
