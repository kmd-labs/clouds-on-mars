import { DatasetMeta, Frame, Species, BaselineWindow } from '../models/clouds.model';
import { CloudsDataService, fetchBytes } from '../services/clouds-data.service';
import { FEATURES } from '../constants/map-places';
import { CLIMATOLOGY_MODES, GapMode, Q_OBSERVED, X_SCALE, compose, windowIndices } from './compose';

/**
 * The value of one map cell, read from the raw planes of the shipped files (never from colours on screen).
 * `measured` = the frame's own byte; `estimated` = what the chosen gap mode puts there; `average` = the seasonal baseline.
 */
export type CellValue =
  /** `uncertainty`: only where the source gives one per retrieval; 'failed' = its file could not be read. */
  | { kind: 'measured'; value: number; uncertainty?: number | 'failed'; atTop: boolean }
  | { kind: 'estimated'; value: number; method: 'A' | 'C' | 'D' | 'E'; age?: number }
  | { kind: 'average'; value: number; days: number; lsFrom: number; lsTo: number }
  | { kind: 'none' };

export interface CellRequest {
  meta: DatasetMeta;
  index: number;
  species: Species;
  mode: GapMode;
  windowDays: number;
  /** The seasonal baseline with this window is on screen (null: the day itself). */
  baseline: BaselineWindow | null;
  lat: number;
  lon: number;
}

/** Cell of a lat/lon in a north-first equirectangular grid starting at 180° W. */
export function cellIndex(lat: number, lon: number, width: number, height: number): number {
  const col = Math.min(width - 1, Math.floor(((((lon + 180) % 360) + 360) % 360) / (360 / width)));
  const row = Math.max(0, Math.min(height - 1, Math.floor((90 - lat) / (180 / height))));
  return row * width + col;
}

const plane = (f: { value: Uint8Array; dust: Uint8Array | null; co2: Uint8Array | null }, s: Species) => (s === 'dust' ? f.dust : s === 'co2' ? f.co2 : f.value);

/** Physical units per byte of the species' plane. */
function byteScale(meta: DatasetMeta, s: Species): number {
  const e = meta.encoding;
  return s === 'dust' ? (e.dustScale ?? 1) : s === 'co2' ? (e.co2Scale ?? 1) : e.scale;
}

/** Whose per-retrieval errors belong to a dataset's values (the merged set's dust column is MCS's). */
const ERROR_SETS: Record<string, { id: string; species: Species[] }> = {
  'mcs-2025': { id: 'mcs-2025', species: ['h2o', 'dust'] },
  'mix-2025': { id: 'mcs-2025', species: ['dust'] },
  'tes-my25': { id: 'tes-my25', species: ['h2o', 'dust'] }
};

/** err.json, see scripts/lib/errors.mjs. */
interface ErrorIndex {
  grid: { width: number; height: number };
  lo: number;
  perDecade: number;
  species: Partial<Record<Species, number>>;
  planes: number;
  pieces: { file: string; dates: string[] }[];
}

const files = new Map<string, Promise<unknown>>();

/** Read once; a failed read is forgotten, so the next tap tries again. */
function once<T>(url: string, read: () => Promise<T>): Promise<T> {
  let file = files.get(url) as Promise<T> | undefined;
  if (!file) {
    file = read();
    files.set(url, file);
    file.catch(() => files.delete(url));
  }
  return file;
}

/**
 * The uncertainty of a measured map cell, read from its own files only now that a place was tapped. A cell is a weighted
 * mean of a few retrievals; this is the same-weighted root mean square of their errors, i.e. the typical error of ONE of
 * them. It is deliberately not divided by sqrt(n): neighbouring retrievals share systematic errors, and a smaller number
 * would be our invention. Undefined: the source gives none for this value.
 */
async function readError(meta: DatasetMeta, index: number, species: Species, lat: number, lon: number): Promise<number | 'failed' | undefined> {
  const set = ERROR_SETS[meta.id];
  if (!set?.species.includes(species)) return undefined;
  const dir = `assets/data/datasets/${set.id}/`;
  try {
    const err = await once(`${dir}err.json`, async () => {
      const r = await fetch(`${dir}err.json`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return (await r.json()) as ErrorIndex;
    });
    const date = meta.frames[index].date.slice(0, 10);
    const piece = err.pieces.find(p => p.dates.includes(date));
    if (!piece) return undefined;
    const bytes = await once(`${dir}${piece.file}`, () => fetchBytes(`${dir}${piece.file}`));
    const { width, height } = err.grid;
    const q = bytes[(piece.dates.indexOf(date) * err.planes + err.species[species]!) * width * height + cellIndex(lat, lon, width, height)];
    return q ? 10 ** (err.lo + (q - 1) / err.perDecade) : undefined;
  } catch (e) {
    console.warn('Could not read the uncertainty', e);
    return 'failed';
  }
}

export async function readCell(data: CloudsDataService, q: CellRequest): Promise<CellValue> {
  const { meta, species } = q;
  const cell = cellIndex(q.lat, q.lon, meta.grid.width, meta.grid.height);
  const noData = meta.encoding.noData;
  const scale = byteScale(meta, species);

  if (q.baseline) {
    const b = await data.baseline(meta, meta.frames[q.index].ls, q.baseline);
    const p = b && plane(b.frame, species);
    if (!b || !p || p[cell] === noData) return { kind: 'none' };
    return { kind: 'average', value: p[cell] * scale, days: b.frame.count[cell], lsFrom: b.bin.lsFrom % 360, lsTo: b.bin.lsTo };
  }

  const today = await data.frameOf(meta, q.index);
  const p = today && plane(today, species);
  if (!today || !p) return { kind: 'none' };
  if (p[cell] !== noData) {
    // 254 is the largest value a byte holds: the true value may be larger
    return { kind: 'measured', value: p[cell] * scale, atTop: p[cell] === 254, uncertainty: await readError(meta, q.index, species, q.lat, q.lon) };
  }
  if (q.mode === 'raw') return { kind: 'none' };

  if (q.mode === 'A') {
    const day = (i: number) => Math.round(Date.parse(meta.frames[i].date.slice(0, 10)) / 86400000);
    for (const i of windowIndices(meta, q.index, q.windowDays).slice(1)) {
      const f = await data.frameOf(meta, i);
      const v = f && plane(f, species);
      if (v && v[cell] !== noData) return { kind: 'estimated', value: v[cell] * scale, method: 'A', age: day(q.index) - day(i) };
    }
    return { kind: 'none' };
  }

  const clim = CLIMATOLOGY_MODES.includes(q.mode) && species === 'h2o' ? await data.climatology(meta.frames[q.index].ls) : null;
  return composedCell(q, today, clim, cell);
}

/** Interpolated and modelled cells: the same composition the map is drawn from, with a scale that clips nothing. */
function composedCell(q: CellRequest, today: Frame, clim: Awaited<ReturnType<CloudsDataService['climatology']>>, cell: number): CellValue {
  const e = q.meta.encoding;
  const full = (s: number) => s * 255;
  const meta: DatasetMeta = {
    ...q.meta,
    encoding: { ...e, displayMax: full(e.scale), dustDisplayMax: full(e.dustScale ?? 1), co2DisplayMax: full(e.co2Scale ?? 1) }
  };
  const top = full(byteScale(q.meta, q.species));
  const out = new Uint8Array(meta.grid.width * meta.grid.height * 4);
  const cap = new Uint8Array(out.length);
  compose({ meta, species: q.species, mode: q.mode, windowDays: q.windowDays, frames: [today], clim, indexMax: full(e.scale) }, out, cap);
  const o = cell * 4;
  if (!out[o + 1] || out[o + 3] === Q_OBSERVED) return { kind: 'none' };
  return { kind: 'estimated', value: (out[o] / X_SCALE) * top, method: q.mode as 'C' | 'D' | 'E' };
}

/** The named place closest to a point, with the distance along the surface in km. */
export function nearestPlace(lat: number, lon: number): { name: string; km: number } {
  const rad = Math.PI / 180;
  let name = '';
  let best = Infinity;
  for (const f of FEATURES) {
    const c = Math.sin(lat * rad) * Math.sin(f.lat * rad) + Math.cos(lat * rad) * Math.cos(f.lat * rad) * Math.cos((lon - f.lon) * rad);
    const a = Math.acos(Math.max(-1, Math.min(1, c)));
    if (a < best) {
      best = a;
      name = f.name;
    }
  }
  return { name, km: Math.round((best * 3389.5) / 10) * 10 };
}
