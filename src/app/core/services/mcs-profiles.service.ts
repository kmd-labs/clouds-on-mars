import { Injectable, signal } from '@angular/core';

const DIR = 'assets/data/profiles/mcs-2025/';

export type HeightField = 'ice' | 'dust' | 'temp' | 'margin';
export const HEIGHT_FIELDS: HeightField[] = ['ice', 'dust', 'temp', 'margin'];

export interface ProfilesIndex {
  bins: { lat: { n: number; step: number; from: number }; alt: { n: number; step: number; from: number } };
  blockBytes: number;
  days: { date: string; ls: number; my: number; n: [number, number]; offset: number }[];
}

/** One day and one local-time half (0 = day, 1 = night): quantised grids [lat][alt], see scripts/fetch-mcs-profiles.mjs. */
export interface ProfileSection {
  count: Uint8Array;
  ice: Uint8Array;
  dust: Uint8Array;
  temp: Uint8Array;
  margin: Uint8Array;
}

/** Typical error of one retrieval in a bin (0 = none) and profiles averaged there; see scripts/fetch-mcs-profiles.mjs. */
export interface SectionErrors {
  ice: Uint8Array;
  dust: Uint8Array;
  temp: Uint8Array;
  iceN: Uint8Array;
  dustN: Uint8Array;
  tempN: Uint8Array;
}

/** Days per errors-NN.bin.gz. */
const ERROR_DAYS = 8;

/** An error byte in the field's unit (opacity per km, K), or null (none). */
export function decodeError(q: number): number | null {
  return q === 0 ? null : 10 ** (-7 + (q - 1) / 28);
}

/** Decode a quantised log field (ice, dust): opacity per km, or null (missing) / 0 (below detection). */
export function decodeLog(q: number): number | null {
  return q === 0 ? null : q === 1 ? 0 : 10 ** (((q - 1) / 253) * 4 - 5);
}

/** gunzip unless the server already inflated it (same rule as CloudsDataService). */
async function fetchBytes(url: string): Promise<Uint8Array> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  const raw = new Uint8Array(await r.arrayBuffer());
  if (raw[0] !== 0x1f || raw[1] !== 0x8b) return raw;
  const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Daily zonal-mean latitude x height sections from MRO MCS profiles (~1 MB decoded, loaded on first use). */
@Injectable({ providedIn: 'root' })
export class McsProfilesService {
  readonly status = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');
  readonly index = signal<ProfilesIndex | null>(null);
  private bytes: Uint8Array | null = null;
  private loading: Promise<void> | null = null;
  private readonly errorPieces = new Map<number, Uint8Array | 'loading'>();
  /** Counts the error pieces that arrived, so that an open readout can be redrawn. */
  readonly errorsLoaded = signal(0);

  load(): Promise<void> {
    if (this.bytes) return Promise.resolve();
    if (!this.loading) {
      this.status.set('loading');
      this.loading = Promise.all([fetch(`${DIR}index.json`).then(r => (r.ok ? (r.json() as Promise<ProfilesIndex>) : Promise.reject(new Error('index')))), fetchBytes(`${DIR}profiles.bin.gz`)])
        .then(([idx, bytes]) => {
          this.bytes = bytes;
          this.index.set(idx);
          this.status.set('ready');
        })
        .catch(e => {
          console.warn('Could not load MCS profiles', e);
          this.loading = null;
          this.status.set('error');
        });
    }
    return this.loading;
  }

  /** Position of an ISO date (YYYY-MM-DD) in the index, or -1. */
  dayIndex(date: string | null | undefined): number {
    const days = this.index()?.days;
    if (!days || !date) return -1;
    const d = date.slice(0, 10);
    return days.findIndex(x => x.date === d);
  }

  /** The errors of a section, read only once a bin is looked at: null while they are on their way. */
  errors(dayIdx: number, mode: 0 | 1): SectionErrors | null {
    const idx = this.index();
    if (!idx || dayIdx < 0) return null;
    const piece = Math.floor(dayIdx / ERROR_DAYS);
    const bytes = this.errorPieces.get(piece);
    if (bytes === undefined) {
      this.errorPieces.set(piece, 'loading');
      fetchBytes(`${DIR}errors-${String(piece).padStart(2, '0')}.bin.gz`)
        .then(b => {
          this.errorPieces.set(piece, b);
          this.errorsLoaded.update(n => n + 1);
        })
        .catch(e => {
          console.warn('Could not load the uncertainties of the profiles', e);
          this.errorPieces.delete(piece);
        });
    }
    if (!(bytes instanceof Uint8Array)) return null;
    const cells = idx.bins.lat.n * idx.bins.alt.n;
    let o = ((dayIdx % ERROR_DAYS) * 2 + mode) * 6 * cells;
    const take = () => bytes.subarray(o, (o += cells));
    return { ice: take(), dust: take(), temp: take(), iceN: take(), dustN: take(), tempN: take() };
  }

  section(dayIdx: number, mode: 0 | 1): ProfileSection | null {
    const idx = this.index();
    const b = this.bytes;
    if (!idx || !b || dayIdx < 0 || dayIdx >= idx.days.length) return null;
    const { lat, alt } = idx.bins;
    const cells = lat.n * alt.n;
    let o = idx.days[dayIdx].offset + mode * idx.blockBytes;
    const take = (n: number) => {
      const s = b.subarray(o, o + n);
      o += n;
      return s;
    };
    return { count: take(lat.n), ice: take(cells), dust: take(cells), temp: take(cells), margin: take(cells) };
  }
}
