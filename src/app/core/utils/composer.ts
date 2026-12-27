import { ComposeCounts, ComposeInput, compose } from './compose';

export interface Composed {
  out: Uint8Array;
  cap: Uint8Array;
  counts: ComposeCounts;
}

/** `compose` in a web worker; on the main thread where workers are unavailable. */
export class Composer {
  private worker: Worker | null = null;
  private nextId = 0;
  private readonly waiting = new Map<number, { resolve: (c: Composed) => void; reject: (e: unknown) => void }>();

  constructor() {
    if (typeof Worker === 'undefined') return;
    try {
      this.worker = new Worker(new URL('./compose.worker', import.meta.url), { type: 'module' });
    } catch (e) {
      console.warn('No compose worker', e);
      return;
    }
    this.worker.onmessage = ({ data }: MessageEvent<Composed & { id: number }>) => {
      this.waiting.get(data.id)?.resolve(data);
      this.waiting.delete(data.id);
    };
    this.worker.onerror = e => {
      this.waiting.forEach(w => w.reject(e));
      this.waiting.clear();
      this.dispose();
    };
  }

  run(input: ComposeInput): Promise<Composed> {
    if (!this.worker) {
      const n = input.meta.grid.width * input.meta.grid.height * 4;
      const out = new Uint8Array(n);
      const cap = new Uint8Array(n);
      return Promise.resolve({ out, cap, counts: compose(input, out, cap) });
    }
    const id = ++this.nextId;
    // A plane is a view into its whole 8-day chunk: copy, or the chunk would be cloned into the worker
    const copy = (a: Uint8Array | null) => a && a.slice();
    const frames = input.frames.map(f => ({ index: f.index, value: copy(f.value)!, cap: copy(f.cap)!, capd: copy(f.capd), dust: copy(f.dust), co2: copy(f.co2) }));
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      this.worker!.postMessage({ id, input: { ...input, frames } }, frames.flatMap(f => [f.value, f.cap, f.capd, f.dust, f.co2].flatMap(a => (a ? [a.buffer] : []))));
    });
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
  }
}
