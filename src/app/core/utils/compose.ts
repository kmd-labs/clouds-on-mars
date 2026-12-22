import { ClimatologyBin, DatasetMeta, Frame, Species } from '../models/clouds.model';

/**
 * How a day's gaps (orbit stripes, polar night) are presented:
 *  raw  only what was observed that day
 *  A    rolling window: newest observation of the last `windowDays` days, older ones fainter
 *  C    interpolation: push-pull (pyramid) fill from the surrounding observations, fainter with distance
 *  D    typical season: MY34-36 MARCI climatology for this Ls, drawn muted and stippled (water ice only)
 *  E    statistical model: the climatology scaled, latitude by latitude, by how today's observed zonal
 *       means compare with it (today's anomaly carried into the gaps), muted and stippled (water ice only)
 */
export type GapMode = 'raw' | 'A' | 'C' | 'D' | 'E';

/** Byte value per unit of display-normalized value x (x = value / displayMax). */
export const X_SCALE = 200;

/** Quality byte (texture alpha): 255 observed that day; fills are lower and drawn fainter. */
export const Q_OBSERVED = 255;
export const Q_MODEL = 80;

/** Gap modes that need the water-ice climatology. */
export const CLIMATOLOGY_MODES: GapMode[] = ['D', 'E'];

export interface ComposeInput {
  meta: DatasetMeta;
  species: Species;
  mode: GapMode;
  windowDays: number;
  /** Today first, then earlier frames dated within windowDays - 1 calendar days (see windowIndices). */
  frames: Frame[];
  clim: ClimatologyBin | null;
  /** Playback persistence (mode A only): earlier days fade by age from fairly opaque, never stippled. */
  persist?: boolean;
}

const DAY_MS = 86400000;

function dayNumber(date: string): number {
  return Math.round(Date.parse(date.slice(0, 10)) / DAY_MS);
}

/**
 * Frame indices (newest first, starting with `index`) whose date lies within `windowDays - 1`
 * calendar days before the date of frame `index`. Frames exist only for days with data, so the
 * window is counted in calendar days, not frames.
 */
export function windowIndices(meta: DatasetMeta, index: number, windowDays: number): number[] {
  const t0 = meta.frames[index] ? dayNumber(meta.frames[index].date) : NaN;
  const out = [index];
  for (let i = index - 1; i >= 0 && !Number.isNaN(t0); i--) {
    if (t0 - dayNumber(meta.frames[i].date) > windowDays - 1) break;
    out.push(i);
  }
  return out;
}

/** The plane and its byte -> display-unit factor for a species. */
function field(meta: DatasetMeta, species: Species): { pick: (f: Frame) => Uint8Array | null; toX: number } {
  const e = meta.encoding;
  if (species === 'dust') return { pick: f => f.dust, toX: (e.dustScale ?? 1) / (e.dustDisplayMax ?? 1) };
  if (species === 'co2') return { pick: f => f.co2, toX: (e.co2Scale ?? 1) / (e.co2DisplayMax ?? 1) };
  return { pick: f => f.value, toX: e.scale / e.displayMax };
}

/**
 * Writes two RGBA textures for the selected species and gap mode.
 * out:    R = x * X_SCALE (x = value / display max), G = valid, A = quality (255 = observed that day).
 * capOut: R = polar cap fraction (0..255), G = edge change over 10 days (128 = none, + growing).
 */
export function compose(inp: ComposeInput, out: Uint8Array, capOut: Uint8Array): ComposeCounts {
  const { meta, mode, frames } = inp;
  const { width: W, height: H } = meta.grid;
  const n = W * H;
  const noData = meta.encoding.noData;
  const { pick, toX } = field(meta, inp.species);
  const today = frames[0];
  const plane = pick(today);

  const x = new Float32Array(n).fill(NaN);
  const q = new Uint8Array(n);
  if (plane) {
    for (let i = 0; i < n; i++) {
      if (plane[i] === noData) continue;
      x[i] = plane[i] * toX;
      q[i] = Q_OBSERVED;
    }
    if (mode === 'A') {
      const t0 = dayNumber(meta.frames[today.index]?.date ?? '');
      const ages = frames.map((f, k) => {
        const d = meta.frames[f.index]?.date;
        return d && !Number.isNaN(t0) ? t0 - dayNumber(d) : k;
      });
      fillRecent(x, q, frames.map(pick), ages, noData, toX, inp.windowDays, inp.persist);
    }
    else if (mode === 'C') pushPullFill(x, q, W, H);
    else if (CLIMATOLOGY_MODES.includes(mode) && inp.species === 'h2o' && inp.clim && meta.climGain) {
      const gain = meta.climGain / meta.encoding.displayMax;
      const climX = new Float32Array(n);
      for (let i = 0; i < n; i++) climX[i] = inp.clim.tau[i] * gain;
      const ratio = mode === 'E' ? zonalRatio(x, climX, W, H) : null;
      for (let i = 0; i < n; i++) {
        if (!Number.isNaN(x[i]) || Number.isNaN(climX[i])) continue;
        x[i] = ratio ? climX[i] * ratio[Math.floor(i / W)] : climX[i];
        q[i] = Q_MODEL;
      }
    }
  }

  let observed = 0;
  let estimated = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const valid = !Number.isNaN(x[i]);
    if (valid) {
      if (q[i] === Q_OBSERVED) observed++;
      else estimated++;
    }
    out[o] = valid ? Math.min(255, Math.round(x[i] * X_SCALE)) : 0;
    out[o + 1] = valid ? 255 : 0;
    out[o + 2] = 0;
    out[o + 3] = valid ? q[i] : 0;
    capOut[o] = Math.min(255, Math.round(today.cap[i] * 1.275));
    capOut[o + 1] = today.capd ? today.capd[i] : 128;
    capOut[o + 3] = 255;
  }
  return { observed, estimated, missing: n - observed - estimated, total: n };
}

/** Cells observed that day, filled by the gap mode (estimates) and still empty. */
export interface ComposeCounts {
  observed: number;
  estimated: number;
  missing: number;
  total: number;
}

/**
 * Observed cells of the species' raw plane (value !== noData) inside a lon/lat box
 * [lonMin, lonMax, latMin, latMax] (east longitude -180..180); box wrapping is not needed here.
 */
export function boxCoverage(meta: DatasetMeta, species: Species, frame: Frame, box: [number, number, number, number]): { observed: number; total: number } {
  const { width: W, height: H, step, lon0, lat0 } = meta.grid;
  const plane = field(meta, species).pick(frame);
  const noData = meta.encoding.noData;
  const c0 = Math.max(0, Math.ceil((box[0] - lon0) / step));
  const c1 = Math.min(W - 1, Math.floor((box[1] - lon0) / step));
  const r0 = Math.max(0, Math.ceil((lat0 - box[3]) / step));
  const r1 = Math.min(H - 1, Math.floor((lat0 - box[2]) / step));
  let observed = 0;
  let total = 0;
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      total++;
      if (plane && plane[r * W + c] !== noData) observed++;
    }
  }
  return { observed, total };
}

/** Option A: newest earlier observation within the window, quality falling with age. */
function fillRecent(x: Float32Array, q: Uint8Array, planes: (Uint8Array | null)[], ages: number[], noData: number, toX: number, windowDays: number, persist = false): void {
  const n = x.length;
  for (let k = 1; k < planes.length; k++) {
    const p = planes[k];
    const age = ages[k]; // calendar days before today
    if (!p || age > windowDays - 1) continue;
    const qual = persist ? Math.round(Q_OBSERVED - age * 70) : Math.max(70, Math.round(Q_OBSERVED - (age * 175) / Math.max(1, windowDays - 1)));
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(x[i]) || p[i] === noData) continue;
      x[i] = p[i] * toX;
      q[i] = qual;
    }
  }
}

/**
 * Option C: push-pull gap filling. Push: build a pyramid of valid-sample averages (each level halves the
 * grid). Pull: from the coarsest level down, every empty cell takes a bilinear sample of the (already
 * complete) level above, so wide gaps get smooth gradients instead of blocks. Longitude wraps; quality
 * falls with the pyramid level the value came from (how far away the nearest observations are).
 */
function pushPullFill(x: Float32Array, q: Uint8Array, W: number, H: number): void {
  type Level = { w: number; h: number; v: Float32Array; lvl: Float32Array };
  const levels: Level[] = [];
  let w = W;
  let h = H;
  let v = Float32Array.from(x);
  levels.push({ w, h, v, lvl: new Float32Array(w * h) });
  while (w > 4 && h > 2) {
    const nw = Math.ceil(w / 2);
    const nh = Math.ceil(h / 2);
    const sum = new Float32Array(nw * nh);
    const cnt = new Float32Array(nw * nh);
    for (let y = 0; y < h; y++) {
      for (let xx = 0; xx < w; xx++) {
        const val = v[y * w + xx];
        if (Number.isNaN(val)) continue;
        const d = (y >> 1) * nw + (xx >> 1);
        sum[d] += val;
        cnt[d]++;
      }
    }
    const nv = new Float32Array(nw * nh);
    for (let i = 0; i < nv.length; i++) nv[i] = cnt[i] ? sum[i] / cnt[i] : NaN;
    w = nw;
    h = nh;
    v = nv;
    levels.push({ w, h, v, lvl: new Float32Array(w * h) });
  }
  // Coarsest level: fill any remaining hole with the level mean
  const top = levels[levels.length - 1];
  let tSum = 0, tN = 0;
  for (const val of top.v) if (!Number.isNaN(val)) { tSum += val; tN++; }
  for (let i = 0; i < top.v.length; i++) if (Number.isNaN(top.v[i])) { top.v[i] = tN ? tSum / tN : 0; top.lvl[i] = levels.length - 1; }
  // Pull down with bilinear upsampling
  for (let l = levels.length - 2; l >= 0; l--) {
    const L = levels[l];
    const U = levels[l + 1];
    for (let y = 0; y < L.h; y++) {
      // Fine cell centre in coarse-cell coordinates
      const fy = Math.min(U.h - 1, Math.max(0, (y + 0.5) / 2 - 0.5));
      const y0 = Math.floor(fy);
      const y1 = Math.min(U.h - 1, y0 + 1);
      const ty = fy - y0;
      for (let xx = 0; xx < L.w; xx++) {
        const i = y * L.w + xx;
        if (!Number.isNaN(L.v[i])) continue;
        const fx = (xx + 0.5) / 2 - 0.5;
        const x0 = Math.floor(fx);
        const tx = fx - x0;
        const xa = ((x0 % U.w) + U.w) % U.w;
        const xb = (xa + 1) % U.w;
        const a0 = U.v[y0 * U.w + xa] * (1 - tx) + U.v[y0 * U.w + xb] * tx;
        const a1 = U.v[y1 * U.w + xa] * (1 - tx) + U.v[y1 * U.w + xb] * tx;
        L.v[i] = a0 * (1 - ty) + a1 * ty;
        const la = U.lvl[y0 * U.w + xa] * (1 - tx) + U.lvl[y0 * U.w + xb] * tx;
        const lb = U.lvl[y1 * U.w + xa] * (1 - tx) + U.lvl[y1 * U.w + xb] * tx;
        L.lvl[i] = Math.max(l + 1, la * (1 - ty) + lb * ty);
      }
    }
  }
  const base = levels[0];
  for (let i = 0; i < W * H; i++) {
    if (!Number.isNaN(x[i])) continue;
    x[i] = base.v[i];
    q[i] = Math.max(60, Math.round(235 - base.lvl[i] * 25));
  }
}

/** Option E: per-row ratio of today's observed mean to the climatology over the same cells (±4 rows). */
function zonalRatio(x: Float32Array, clim: Float32Array, W: number, H: number): Float32Array {
  const obs = new Float64Array(H);
  const cl = new Float64Array(H);
  const cnt = new Uint32Array(H);
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      const i = r * W + c;
      if (Number.isNaN(x[i]) || Number.isNaN(clim[i])) continue;
      obs[r] += x[i];
      cl[r] += clim[i];
      cnt[r]++;
    }
  }
  const ratio = new Float32Array(H).fill(1);
  for (let r = 0; r < H; r++) {
    let o = 0, c = 0, k = 0;
    for (let d = -4; d <= 4; d++) {
      const rr = r + d;
      if (rr < 0 || rr >= H) continue;
      o += obs[rr];
      c += cl[rr];
      k += cnt[rr];
    }
    if (k >= 40 && c > 1e-6) ratio[r] = Math.max(0.3, Math.min(3, o / c));
  }
  return ratio;
}
