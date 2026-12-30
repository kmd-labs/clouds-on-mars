import { DatasetMeta, Frame, Species, BaselineWindow } from '../models/clouds.model';
import { CloudsDataService } from '../services/clouds-data.service';
import { FEATURES } from '../constants/map-places';
import { CLIMATOLOGY_MODES, GapMode, Q_OBSERVED, X_SCALE, compose, windowIndices } from './compose';

/**
 * The value of one map cell, read from the raw planes of the shipped files (never from colours on screen).
 * `measured` = the frame's own byte; `estimated` = what the chosen gap mode puts there; `average` = the seasonal baseline.
 */
export type CellValue =
  | { kind: 'measured'; value: number }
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
  if (p[cell] !== noData) return { kind: 'measured', value: p[cell] * scale };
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
