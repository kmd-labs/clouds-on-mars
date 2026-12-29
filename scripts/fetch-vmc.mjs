#!/usr/bin/env node
/**
 * Mars Express VMC pictures for one month, placed on the Mars map (offline; not part of CI).
 * Steps (each re-runnable, cached in scripts/.cache/vmc): fetch, register, build, sheet.
 *   node scripts/fetch-vmc.mjs [step ...]      (no argument = all steps)
 * A cold cache downloads about 200 MB. Ships src/assets/data/vmc/; review sheets stay in the cache.
 * The registration of a frame is cached: delete scripts/.cache/vmc/reg-*.json to solve it again.
 */
const steps = process.argv.slice(2);
for (const s of steps.length ? steps : ['fetch', 'register', 'build', 'sheet']) {
  await (await import(`./lib/vmc-${s}.mjs`)).default();
}
