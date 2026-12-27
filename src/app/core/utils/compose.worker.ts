/// <reference lib="webworker" />
// Composes a day's textures off the main thread, so playback does not stutter when the next day is prepared.
import { ComposeInput, compose } from './compose';

addEventListener('message', ({ data }: MessageEvent<{ id: number; input: ComposeInput }>) => {
  const n = data.input.meta.grid.width * data.input.meta.grid.height * 4;
  const out = new Uint8Array(n);
  const cap = new Uint8Array(n);
  const counts = compose(data.input, out, cap);
  postMessage({ id: data.id, out, cap, counts }, [out.buffer, cap.buffer]);
});
