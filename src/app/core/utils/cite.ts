/** Builds a citation token for <app-cited> from reference ids (see constants/references.ts). */
export function citeToken(ids: readonly string[]): string {
  return ids.length ? '[' + ids.map(id => '@' + id).join(',') + ']' : '';
}
