/** Aphelion is 180° after perihelion (Ls of perihelion ≈ 251°). */
const LS_PERIHELION = 251;
/** Orbit diagram (viewBox 260 × 200): semi-major axis, and the eccentricity drawn (real: 0.093; exaggerated for legibility). */
const ORB = { cx: 130, cy: 100, a: 100, e: 0.2 };

const f1 = (n: number) => +n.toFixed(1);

/**
 * Geometry of the orbit diagram, seen from above the north pole (counter-clockwise motion), with perihelion on the left.
 * Position at Ls: true anomaly = Ls - 251°, radius from the Sun r = p / (1 + e cos(anomaly)).
 */
export function buildOrbit(todayLs: number) {
  const { cx, cy, a, e } = ORB;
  const b = a * Math.sqrt(1 - e * e);
  const p = a * (1 - e * e);
  const sx = cx - a * e; // the Sun sits at a focus, on the perihelion side
  const at = (ls: number, scale = 1) => {
    const nu = ((ls - LS_PERIHELION) * Math.PI) / 180;
    const phi = Math.PI + nu;
    const r = (p / (1 + e * Math.cos(nu))) * scale;
    return { x: f1(sx + r * Math.cos(phi)), y: f1(cy - r * Math.sin(phi)) };
  };
  const spoke = (ls: number) => {
    const end = at(ls, 1.13);
    return { ls, x2: end.x, y2: end.y, label: at(ls, 1.27) };
  };
  return {
    rx: f1(a),
    ry: f1(b),
    cx,
    cy,
    sun: { x: f1(sx), y: cy },
    peri: { x: f1(cx - a), y: cy },
    aph: { x: f1(cx + a), y: cy },
    mars: at(todayLs),
    spokes: [0, 90, 180, 270].map(spoke),
    /** Season names at the middle of each quarter of the orbit (Ls 45, 135, 225, 315). */
    seasons: [45, 135, 225, 315].map(ls => at(ls, 0.5))
  };
}
