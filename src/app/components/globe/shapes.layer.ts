/**
 * The outlines of the detected cloud shapes, drawn as SVG over the globe or the 2D map: an ellipse laid on the
 * surface at its true size and orientation (solid for disk clouds, dashed for gravity waves, dotted for twilight
 * clouds), hidden behind the limb, with a small name beside it where there is room.
 */
import { Detection, ShapesHalf } from '../../core/services/shapes.service';
import { TwilightMark } from '../../core/services/twilight.service';

type Mark = Detection | TwilightMark;

const DEG = Math.PI / 180;
/** Mean radius of Mars, km. */
const MARS_KM = 3389.5;
const SEGMENTS = 96;

export type Box = [number, number, number, number]; // left, top, right, bottom
const hits = (a: Box, b: Box) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

/** Points [lat, lon] round a detection, closed. Longitudes run on continuously past ±180°. */
export function outline([, lat, lon, a, b, bearing]: Mark): [number, number][] {
  const sinLat = Math.sin(lat * DEG);
  const cosLat = Math.cos(lat * DEG);
  const sinB = Math.sin(bearing * DEG);
  const cosB = Math.cos(bearing * DEG);
  const out: [number, number][] = [];
  for (let i = 0; i <= SEGMENTS; i++) {
    const t = (i / SEGMENTS) * Math.PI * 2;
    // u along the bearing, v to the right of it
    const u = a * Math.cos(t);
    const v = b * Math.sin(t);
    const east = u * sinB + v * cosB;
    const north = u * cosB - v * sinB;
    // The point that far away in that direction along a great circle
    const d = Math.hypot(east, north) / MARS_KM;
    const az = Math.atan2(east, north);
    const lat2 = Math.asin(sinLat * Math.cos(d) + cosLat * Math.sin(d) * Math.cos(az));
    const dLon = Math.atan2(Math.sin(az) * Math.sin(d) * cosLat, Math.cos(d) - sinLat * Math.sin(lat2));
    out.push([lat2 / DEG, lon + dLon / DEG]);
  }
  return out;
}

export interface ShapesView {
  width: number;
  height: number;
  halves: ShapesHalf[];
  /** Divider of the split screen, CSS px. */
  splitX: number;
  /** Globe: screen position of a surface point, or null behind the limb. */
  globe?: (lat: number, lon: number) => [number, number] | null;
  /** Globe: whether a place faces the viewer squarely enough to carry a name. */
  facing?: (lat: number, lon: number) => boolean;
  /** 2D map: screen position of (lat, lon), the longitude in the middle of the view and the map's edges. */
  map?: { point: (lat: number, lon: number) => [number, number]; centreLon: number; edge: Box };
  /** Listed twilight clouds, per side of the screen. */
  twilight: { side: ShapesHalf['side']; marks: TwilightMark[] }[];
  /** `twilight` has {km} for the cloud's minimum height. */
  labels: Record<'disk' | 'wave' | 'twilight', string>;
  /** Width of a label as it will be set. */
  measure: (text: string) => number;
  /** Boxes the names must keep clear of (header, rover and lander labels, map names). */
  taken: Box[];
}

export class ShapesLayer {
  private readonly cache = new Map<Mark, [number, number][]>();
  private shown = '';

  constructor(private readonly svg: SVGSVGElement) {}

  clear(): void {
    if (!this.shown) return;
    this.shown = '';
    this.svg.replaceChildren();
    this.cache.clear();
  }

  draw(view: ShapesView): void {
    const { width: w, height: h, splitX } = view;
    const clips: string[] = [];
    const clip = (id: string, [l, t, r, b]: Box) =>
      clips.push(`<clipPath id="${id}"><rect x="${l.toFixed(1)}" y="${t.toFixed(1)}" width="${Math.max(0, r - l).toFixed(1)}" height="${Math.max(0, b - t).toFixed(1)}"/></clipPath>`);
    if (view.map) clip('shp-map', view.map.edge);
    const taken = [...view.taken];
    const lines: string[] = [];
    const names: string[] = [];
    for (const half of view.halves) {
      // Twilight clouds first: they are few, and their names should not be the ones left out
      const marks: Mark[] = [...(view.twilight.find(t => t.side === half.side)?.marks ?? []), ...(half.list ?? [])];
      if (!marks.length) continue;
      const from = half.side === 'right' ? splitX : 0;
      const to = half.side === 'left' ? splitX : w;
      if (half.side !== 'all') clip(`shp-${half.side}`, [from, 0, to, h]);
      const paths: string[] = [];
      for (const d of marks) {
        const type = d[0];
        let points = this.cache.get(d);
        if (!points) this.cache.set(d, (points = outline(d)));
        for (const screen of this.project(view, d, points)) {
          paths.push(`<path class="case case--${type}" d="${screen.path}"/><path class="line line--${type}" d="${screen.path}"/>`);
          // No name for a sliver near the limb: it would float beside the planet
          if (view.facing && !view.facing(d[1], d[2])) continue;
          const text = type === 'twilight' ? view.labels.twilight.replace('{km}', String(d[6])) : view.labels[type];
          const label = this.place(view, screen.points, text, taken, from, to);
          if (label) names.push(label);
        }
      }
      const inner = paths.join('');
      lines.push(half.side === 'all' ? inner : `<g clip-path="url(#shp-${half.side})">${inner}</g>`);
    }
    const body = view.map ? `<g clip-path="url(#shp-map)">${lines.join('')}</g>` : lines.join('');
    const html = lines.length ? `<defs>${clips.join('')}</defs>${body}${names.join('')}` : '';
    if (html === this.shown) return;
    this.shown = html;
    this.svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    this.svg.innerHTML = html;
  }

  /** The visible parts of one outline on screen (on the map also its copy across the ±180° edge). */
  private project(view: ShapesView, d: Mark, points: [number, number][]): { path: string; points: ([number, number] | null)[] }[] {
    const shapes: ([number, number] | null)[][] = [];
    if (view.map) {
      const { point, centreLon, edge } = view.map;
      // Keep the outline in one piece next to the view, then repeat it a turn to either side
      const shift = d[2] - ((((d[2] - centreLon + 180) % 360) + 360) % 360 - 180 + centreLon);
      for (const turn of [-360, 0, 360]) {
        const screen = points.map(([lat, lon]) => point(lat, lon - shift + turn));
        const xs = screen.map(p => p[0]);
        if (Math.max(...xs) < Math.max(0, edge[0]) || Math.min(...xs) > Math.min(view.width, edge[2])) continue;
        shapes.push(screen);
      }
    } else if (view.globe) {
      shapes.push(points.map(([lat, lon]) => view.globe!(lat, lon)));
    }
    return shapes.flatMap(screen => {
      let path = '';
      let pen = false;
      for (const p of screen) {
        if (p) path += `${pen ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
        pen = !!p;
      }
      if (screen.every(p => !!p)) path += 'Z';
      return path ? [{ path, points: screen }] : [];
    });
  }

  /** The name above, below or beside its outline; left out where that would cover something. */
  private place(view: ShapesView, points: ([number, number] | null)[], text: string, taken: Box[], from: number, to: number): string | null {
    // A shape partly behind the limb keeps only its outline
    if (points.some(p => !p)) return null;
    const all = points as [number, number][];
    const top = all.reduce((m, p) => (p[1] < m[1] ? p : m));
    const bottom = all.reduce((m, p) => (p[1] > m[1] ? p : m));
    const left = all.reduce((m, p) => (p[0] < m[0] ? p : m));
    const right = all.reduce((m, p) => (p[0] > m[0] ? p : m));
    const tw = view.measure(text);
    const th = 12;
    const spots: [number, number][] = [
      [top[0] - tw / 2, top[1] - th - 3],
      [bottom[0] - tw / 2, bottom[1] + 3],
      [right[0] + 5, right[1] - th / 2],
      [left[0] - tw - 5, left[1] - th / 2]
    ];
    const edge = view.map?.edge ?? [0, 0, view.width, view.height];
    for (const [x, y] of spots) {
      const box: Box = [x, y, x + tw, y + th];
      if (box[0] < Math.max(from, edge[0]) + 2 || box[2] > Math.min(to, edge[2]) - 2 || box[1] < Math.max(0, edge[1]) || box[3] > Math.min(view.height, edge[3])) continue;
      if (taken.some(o => hits(box, o))) continue;
      taken.push(box);
      return `<text x="${x.toFixed(1)}" y="${(y + 10).toFixed(1)}">${text}</text>`;
    }
    return null;
  }
}
