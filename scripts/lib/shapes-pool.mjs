/** Minimal worker_threads pool: run(jobs) resolves with one result per job, in order. */
import { Worker } from 'node:worker_threads';

export async function runPool(workerUrl, jobs, size = 4, onDone) {
  const results = new Array(jobs.length);
  let next = 0;
  let done = 0;
  const lane = () =>
    new Promise((resolve, reject) => {
      if (next >= jobs.length) return resolve();
      const w = new Worker(workerUrl);
      let current = -1;
      const feed = () => {
        if (next >= jobs.length) return w.terminate().then(resolve);
        current = next++;
        w.postMessage(jobs[current]);
      };
      w.on('message', m => {
        results[current] = m;
        onDone?.(++done, jobs.length);
        feed();
      });
      w.on('error', reject);
      feed();
    });
  await Promise.all(Array.from({ length: Math.min(size, jobs.length) }, lane));
  return results;
}
