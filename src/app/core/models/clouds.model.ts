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
  /** 'imagery': daily false-colour pictures (no numeric planes), see `ImageryIndex`. 'points': single profiles, no map. */
  kind?: 'imagery' | 'points';
  /** Offered for comparison only with datasets whose period overlaps its own (the one-month samples of 2001). */
  sameDaysOnly?: boolean;
  /** Picture datasets: may stand on one side of the split screen. */
  compare?: boolean;
  /** A second set of frames, one per scan or image ("shot by shot"): its folder and period. */
  shots?: { dir: string; frames: number; days: number; from: string; to: string };
  /** Landing-page figures precomputed at build time (absent for the picture dataset). */
  stats?: DatasetStats;
}

/** Per-dataset totals shown on the landing page. */
export interface DatasetStats {
  days: number;
  missingDays: number;
  meanCoverage: number;
  validCells: number;
  missingCells: number;
  images: number;
  profiles: number;
}

export type ValueKind = 'tau' | 'tau-ir' | 'index';

/** `src/assets/data/datasets/<id>/meta.json`. */
export interface DatasetMeta {
  id: string;
  title: string;
  group: 'recent' | 'archive';
  /** One frame per scan or image instead of per day. The id is that of the daily set. */
  shots?: boolean;
  /** Folder of its files under assets/data, set on loading: what caches are keyed by (the id is not unique). */
  folder?: string;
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
  /** Seasonal baseline (mean of this dataset's own observations per Ls bin); absent in older builds. */
  baseline?: BaselineMeta;
  /** The same bins as `baseline` averaged over +-15 days around each bin's centre date and lightly smoothed in space (0.5 deg sigma). */
  baseline30?: BaselineMeta;
  /** A points dataset: nothing is drawn on the map (its `imagery` is then empty), the app shows markers and profiles. */
  points?: boolean;
  /** Imagery datasets: picture files instead of numeric chunks (frames[i].slot indexes `imagery.files`). */
  imagery?: { dir: string; files: string[]; width: number; height: number; channels?: Record<'r' | 'g' | 'b', [number, number]>; stretch: string };
}

/** Seasonal-baseline averaging window in days: one 5� Ls bin (~10 sols) or +-15 days around its centre date, smoothed. */
export type BaselineWindow = 10 | 30;

/** `baseline` / `baseline30` in meta.json: one file per Ls bin, planes [value, count, dust?, co2?], each width*height bytes. */
export interface BaselineMeta {
  binDeg: number;
  /** Total bytes over all bin files. */
  bytes: number;
  planes: ('value' | 'count' | 'dust' | 'co2')[];
  /** 30-day set only: the window length and the spatial smoothing (in grid cells). */
  windowDays?: number;
  smoothing?: { sigmaCells: number; radiusCells: number };
  /** `days` = days of observations averaged; `date`/`dateFrom`/`dateTo` (YYYY-MM-DD) in the 30-day set only. */
  bins: { lsFrom: number; lsTo: number; days: number; file: string; bytes: number; date?: string; dateFrom?: string; dateTo?: string }[];
}

/** `src/assets/data/imagery/index.json`: the picture datasets, one small entry each (read at start). */
export interface ImageryList {
  datasets: (Pick<DatasetSummary, 'id' | 'title' | 'from' | 'to' | 'frames' | 'group' | 'compare' | 'sameDaysOnly' | 'shots'> & {
    /** Folder under `imagery/` with the dataset's index.json and pictures. */
    dir: string;
    /** Listed right after this dataset (otherwise at the end). */
    after?: string;
  })[];
}

/** `src/assets/data/imagery/<dir>/index.json`, read when the dataset is chosen. */
export interface ImageryIndex {
  id: string;
  title: string;
  source: string;
  generated: string;
  width: number;
  height: number;
  lonWest: number;
  latNorth: number;
  rowOrder: 'north-first';
  format: string;
  /** Wavelength bands behind the three colours (IUVS only). */
  channels?: Record<'r' | 'g' | 'b', [number, number]>;
  stretch: string;
  shots?: boolean;
  frames: (ShotInfo & { id?: string; date: string; ls: number; my: number; file: string; orbits?: number; images?: number; coverage: number })[];
}

/** What a frame of a "shot by shot" set carries besides. */
export interface ShotInfo {
  /** First and last integration of an IUVS scan (UTC). */
  scan?: [string, string];
  /** 1-based position among the day's shots, and how many there are. */
  n?: number;
  of?: number;
  /** [lat, lon] of the middle of the observed area. */
  centre?: [number, number];
  /** IUVS: indices into that day's detections of the ones this scan saw. */
  shapes?: number[];
}

export interface FrameInfo extends ShotInfo {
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

/** One decoded seasonal-baseline bin (planes as in the day frames; `count` = days that observed each cell). */
export interface BaselineFrame {
  value: Uint8Array;
  count: Uint8Array;
  dust: Uint8Array | null;
  co2: Uint8Array | null;
}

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
  /** Latest sol of the rover's weather station (Curiosity only). */
  weather?: RoverWeather;
}

/** One sol of REMS; null = not reported. Times are local Mars time. */
export interface RoverWeather {
  date: string;
  sol: number;
  minC: number | null;
  maxC: number | null;
  pressurePa: number | null;
  sunrise: string | null;
  sunset: string | null;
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
