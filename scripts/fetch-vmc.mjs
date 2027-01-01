#!/usr/bin/env node
/**
 * Mars Express VMC pictures for one month, placed on the Mars map (offline; not part of CI).
 * Steps (each re-runnable, cached in scripts/.cache/vmc): fetch, spice, register, build, sheet.
 *   node scripts/fetch-vmc.mjs [step ...]      (no argument = all steps)
 * `spice` needs Python with numpy and spiceypy (VMC_PYTHON; see lib/vmc-spice.py) and places every picture from ESA's
 * SPICE kernels. `register` solves the pose from the picture alone: it only serves as a check of that placement.
 * `calibrate` (not part of the default run) measures the camera constants of vmc-spice.py again.
 * Then node scripts/build-vmc-imagery.mjs. A cold cache downloads about 320 MB. Ships src/assets/data/vmc/; review sheets stay in the cache.
 * The check solution of a frame is cached: delete scripts/.cache/vmc/reg-*.json to solve it again.
 */
const steps = process.argv.slice(2);
for (const s of steps.length ? steps : ['fetch', 'spice', 'register', 'build', 'sheet']) {
  await (await import(`./lib/vmc-${s}.mjs`)).default();
}
