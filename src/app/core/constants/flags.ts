/**
 * Small, simplified national flags as inline SVG (3:2), for the rover and lander markers and cards.
 * Inline SVG rather than emoji: Windows shows flag emoji as two letters.
 */
export type FlagCode = 'us' | 'su' | 'gb' | 'eu' | 'cn';

/** Five-pointed star path centred on (cx, cy) with outer radius r. */
function star(cx: number, cy: number, r: number, rot = -90): string {
  const pts: string[] = [];
  for (let k = 0; k < 10; k++) {
    const rad = k % 2 === 0 ? r : r * 0.4;
    const a = ((rot + k * 36) * Math.PI) / 180;
    pts.push(`${(cx + rad * Math.cos(a)).toFixed(2)},${(cy + rad * Math.sin(a)).toFixed(2)}`);
  }
  return `M${pts.join('L')}Z`;
}

const svg = (body: string) => `<svg viewBox="0 0 30 20" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${body}</svg>`;

function usa(): string {
  const h = 20 / 13;
  let stripes = '';
  for (let k = 1; k < 13; k += 2) stripes += `<rect y="${(k * h).toFixed(2)}" width="30" height="${h.toFixed(2)}" fill="#fff"/>`;
  let stars = '';
  for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) stars += `<circle cx="${1.4 + c * 2.3 + (r % 2) * 1.15}" cy="${1.3 + r * 2.4}" r="0.45" fill="#fff"/>`;
  return svg(`<rect width="30" height="20" fill="#b22234"/>${stripes}<rect width="13" height="${(7 * h).toFixed(2)}" fill="#3c3b6e"/>${stars}`);
}

function eu(): string {
  let stars = '';
  for (let k = 0; k < 12; k++) {
    const a = (k * 30 * Math.PI) / 180;
    stars += `<path d="${star(15 + 6 * Math.cos(a), 10 + 6 * Math.sin(a), 1.1)}" fill="#ffcc00"/>`;
  }
  return svg(`<rect width="30" height="20" fill="#003399"/>${stars}`);
}

export const FLAGS: Record<FlagCode, { svg: string; name: { en: string; pl: string } }> = {
  us: { svg: usa(), name: { en: 'United States', pl: 'Stany Zjednoczone' } },
  su: {
    svg: svg(`<rect width="30" height="20" fill="#cc0000"/><path d="${star(5, 3.2, 1.6)}" fill="#ffd700"/><path d="M3.2 9.2 L6.6 5.8 M4 8.4 a2.6 2.6 0 1 0 2.4 -3.2" stroke="#ffd700" stroke-width="0.9" fill="none" stroke-linecap="round"/>`),
    name: { en: 'Soviet Union', pl: 'Związek Radziecki' }
  },
  gb: {
    svg: svg(
      `<rect width="30" height="20" fill="#012169"/>` +
        `<path d="M0 0 L30 20 M30 0 L0 20" stroke="#fff" stroke-width="4"/>` +
        `<path d="M0 0 L30 20 M30 0 L0 20" stroke="#c8102e" stroke-width="1.4"/>` +
        `<path d="M15 0 V20 M0 10 H30" stroke="#fff" stroke-width="6"/>` +
        `<path d="M15 0 V20 M0 10 H30" stroke="#c8102e" stroke-width="3.4"/>`
    ),
    name: { en: 'United Kingdom', pl: 'Wielka Brytania' }
  },
  eu: { svg: eu(), name: { en: 'European Union (ESA)', pl: 'Unia Europejska (ESA)' } },
  cn: {
    svg: svg(
      `<rect width="30" height="20" fill="#ee1c25"/>` +
        `<path d="${star(5, 5, 3)}" fill="#ffff00"/>` +
        `<path d="${star(10, 2, 1, -54)}" fill="#ffff00"/>` +
        `<path d="${star(12, 4, 1, -72)}" fill="#ffff00"/>` +
        `<path d="${star(12, 7, 1, -90)}" fill="#ffff00"/>` +
        `<path d="${star(10, 9, 1, -108)}" fill="#ffff00"/>`
    ),
    name: { en: 'China', pl: 'Chiny' }
  }
};

/** Country (or countries) of each rover and lander, by object id. */
export const OBJECT_FLAGS: Record<string, FlagCode[]> = {
  perseverance: ['us'],
  curiosity: ['us'],
  mars3: ['su'],
  viking1: ['us'],
  viking2: ['us'],
  pathfinder: ['us'],
  beagle2: ['gb', 'eu'],
  spirit: ['us'],
  opportunity: ['us'],
  phoenix: ['us'],
  insight: ['us'],
  zhurong: ['cn']
};
