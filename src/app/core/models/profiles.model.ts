/** `src/assets/data/profiles/<dir>/profiles.json`, written by scripts/fetch-acs.mjs (the fields the app reads). */
export interface AcsProfile {
  /** The source's own observation id. */
  id: string;
  utc: string;
  my: number;
  ls: number;
  lat: number;
  /** Degrees east, -180..180. */
  lon: number;
  /** Mars local solar time, hours. */
  lt: number;
  terminator: 'morning' | 'evening';
  /** Highest level (km) with a water-ice detection by the source. */
  iceTop: number | null;
  /** km above the surface. */
  alt: number[];
  /** Total aerosol extinction (dust and ice) at 3.2 um, km^-1, and its uncertainty. */
  kext32: (number | null)[];
  kext32Err: (number | null)[];
  /** Ice effective radius (um): filled only where the source detected ice. */
  reff: (number | null)[];
  reffErr: (number | null)[];
}

export interface ProfilesFile {
  source: string;
  doi: string;
  license: string;
  licenseUrl: string;
  profiles: AcsProfile[];
}

/** `src/assets/data/profiles/index.json`: the datasets that are single profiles (no map), read at start. */
export interface ProfilesList {
  datasets: { id: string; dir: string; title: string; from: string; to: string; frames: number; group: 'recent' | 'archive' }[];
}
