/** `src/assets/data/datasets/index.json`, written by `scripts/build-datasets.mjs`. */
export interface DatasetsIndex {
  generated: string;
  default: string;
  datasets: DatasetSummary[];
}

export interface DatasetSummary {
  id: string;
  title: string;
  from: string;
  to: string;
  frames: number;
  group: 'recent' | 'archive';
}

export type ValueKind = 'tau' | 'tau-ir' | 'index';

/** `src/assets/data/datasets/<id>/meta.json`. */
export interface DatasetMeta {
  id: string;
  title: string;
  group: 'recent' | 'archive';
  /** Source ids (see `core/constants/sources.ts`). */
  sources: string[];
  generated: string;
  /** dataset value ~= climGain * climatology tau (MARCI 320 nm); null if unknown. */
  climGain: number | null;
  grid: { width: number; height: number; step: number; lon0: number; lat0: number; rowOrder: 'north-first' };
  encoding: {
    noData: number;
    planes: ('value' | 'cap' | 'capd' | 'dust' | 'co2')[];
    scale: number;
    unit: string;
    displayMax: number;
    kind: ValueKind;
    dustScale?: number;
    dustUnit?: string;
    dustDisplayMax?: number;
    co2Scale?: number;
    co2Unit?: string;
    co2DisplayMax?: number;
  };
  chunks: { file: string; frames: number; bytes: number }[];
  frames: FrameInfo[];
}

export interface FrameInfo {
  id: string;
  /** UTC (ISO date or date-time). */
  date: string;
  /** Solar longitude, deg. */
  ls: number;
  /** Mars Year. */
  my: number;
  /** Share of the globe observed that day (0..1). */
  coverage: number;
  /** Mean value over observed cells, in `encoding.unit`. */
  mean: number | null;
  chunk: number;
  slot: number;
  images?: number;
  profiles?: number;
  /** Merged datasets: share of the globe each source filled that day (0..1), by source label. */
  shares?: Record<string, number>;
}

/** One decoded day: Uint8 planes of width*height (row 0 = north, col 0 = 180° W). */
export interface Frame {
  index: number;
  value: Uint8Array;
  /** Polar surface-ice fraction, byte / 200 (steady seasonal cap with observed edges). */
  cap: Uint8Array;
  /** Cap edge change over 10 days: (byte - 128) / 127, + growing, - retreating; null in older data. */
  capd: Uint8Array | null;
  dust: Uint8Array | null;
  co2: Uint8Array | null;
}

/** What the cloud layer shows: water-ice clouds, CO2 cloud-forming conditions, or dust. */
export type Species = 'h2o' | 'co2' | 'dust';

/** `src/assets/data/climatology/index.json`: MY34-36 MARCI mean τ and cap frequency per 5° Ls. */
export interface ClimatologyIndex {
  years: number[];
  binDeg: number;
  encoding: { tauScale: number; noData: number; capFreqScale: number };
  bins: { bin: number; lsFrom: number; lsTo: number; days: number; file: string }[];
}

export interface ClimatologyBin {
  bin: number;
  /** Mean τ (320 nm), NaN where fewer than two days were observed. */
  tau: Float32Array;
}

export interface Rover {
  id: string;
  name: string;
  lat: number;
  lon: number;
  sol: number;
  distKm: number;
  updated: string;
  track: [number, number][];
  /** Latest raw images (3 cameras), hot-linked from mars.nasa.gov. */
  photos?: RoverPhoto[];
}

export interface RoverPhoto {
  url: string;
  thumb: string;
  camera: string;
  sol: number;
  date: string;
  link: string;
}

export interface RoversSnapshot {
  generated: string;
  source: string;
  rovers: Rover[];
}

export interface Lander {
  id: string;
  name: string;
  /** Planetocentric latitude, deg N. */
  lat: number;
  /** East longitude, -180..180. */
  lon: number;
  year: number;
  agency: string;
}
