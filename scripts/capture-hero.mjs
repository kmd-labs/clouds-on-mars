#!/usr/bin/env node
/**
 * Captures the landing page's picture from the app's own globe renderer and writes src/assets/figures/hero-*.jpg.
 * The state is the one described in src/app/core/constants/hero.ts (keep both in step).
 *
 * Needs the dev server (`npm start`; it exposes `ng.getComponent`) and an installed Chrome or Edge, which is run
 * headless and driven over the DevTools protocol. Run: npm run build:hero
 * Overrides: HERO_URL (default http://localhost:4200/), BROWSER (path to the browser).
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';

const URL_ = (process.env.HERO_URL ?? 'http://localhost:4200/') + '#d=marci-my36&t=2021-08-08&v=globe&s=h2o&m=base&g=raw&c=natural&b=briefing-mars';
const OUT = 'src/assets/figures';
/** The page background behind the picture (the dark theme's --color-bg-deep). */
const BACKGROUND = '#080d16';
const CAMERA = { lat: 10, lon: -105 };
/** Share of the picture's width taken by the planet's disc (the atmosphere needs the rest). */
const DISC = 0.9;
/** Rendered at this size, then scaled down for smooth edges. */
const RENDER = 3200;
const LINE_SCALE = 3;
const SIZES = [
  { size: 1600, quality: 84 },
  { size: 900, quality: 84 }
];
/** Southern edge trim: half-width of the envelope (0.5° columns) and height of the fade (0.5° rows). */
const TRIM_COLUMNS = 14;
const FEATHER_ROWS = 18;
const PORT = 9347;

const browser =
  process.env.BROWSER ??
  [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium'
  ].find(existsSync);
if (!browser) throw new Error('No Chrome or Edge found; set BROWSER');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const profile = mkdtempSync(join(tmpdir(), 'hero-'));
const proc = spawn(browser, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--window-size=1400,1000', '--no-first-run', '--ignore-gpu-blocklist', 'about:blank'], { stdio: 'ignore' });

try {
  let target;
  for (let i = 0; i < 100 && !target; i++) {
    await sleep(200);
    target = await fetch(`http://127.0.0.1:${PORT}/json`).then(r => r.json()).then(l => l.find(t => t.type === 'page')).catch(() => null);
  }
  if (!target) throw new Error('The browser did not start');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok, fail) => ((ws.onopen = ok), (ws.onerror = fail)));
  let id = 0;
  const waiting = new Map();
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    waiting.get(m.id)?.(m);
    waiting.delete(m.id);
  };
  const send = (method, params = {}) => new Promise(ok => (waiting.set(++id, ok), ws.send(JSON.stringify({ id, method, params }))));
  const evaluate = async expression => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? 'evaluation failed');
    return r.result?.result?.value;
  };

  await send('Page.navigate', { url: URL_ });
  // The day on the globe, and the elevation grid behind the Briefing planet's relief and contours
  const ready = `(() => {
    const el = document.querySelector('app-globe');
    const c = el && window.ng?.getComponent(el);
    return !!c && c.state.shownIndex() >= 0 && c.state.shownIndex() === c.state.frameIndex() && c.state.baselineInfo() !== null
      && c.marsMat.uniforms.uHasElev.value > 0.5;
  })()`;
  let ok = false;
  for (let i = 0; i < 300 && !ok; i++) {
    await sleep(200);
    ok = await evaluate(ready).catch(() => false);
  }
  if (!ok) throw new Error('The globe did not finish loading; is the dev server running?');
  await sleep(1000);

  const dataUrl = await evaluate(`(() => {
    const c = window.ng.getComponent(document.querySelector('app-globe'));
    c.renderer.setPixelRatio(1);
    c.renderer.setSize(${RENDER}, ${RENDER}, false);
    c.stars.visible = false;
    c.marsMat.uniforms.uShowCaps.value = 0;
    // Contour lines as wide as on a screen where the picture is about 1100 px across
    c.marsMat.uniforms.uPx.value = ${LINE_SCALE};
    c.marsMat.uniforms.uSmooth.value = 0.6;
    // The fine lines (every 1 km) in full, as close up on the map
    c.marsMat.uniforms.uFine.value = 1;
    // A picture can carry more than a working background: clearer lines and a warm glow, as on the social preview
    const restyle = (mat, pairs) => {
      for (const [from, to] of pairs) {
        if (!mat.fragmentShader.includes(from)) throw new Error('capture-hero: the shader no longer has ' + from);
        mat.fragmentShader = mat.fragmentShader.replace(from, to);
      }
      mat.needsUpdate = true;
    };
    restyle(c.marsMat, [['contour(h / 5.0, 1.0).x * 0.22', 'contour(h / 5.0, 1.2).x * 0.46'], ['vec3(0.15, 0.06, 0.05) * pow(1.0 - ndv, 5.0)', 'vec3(0.50, 0.13, 0.06) * pow(1.0 - ndv, 6.0)']]);
    restyle(c.atmoMat, [['vec3(0.58, 0.36, 0.31), uOxide', 'vec3(0.80, 0.22, 0.11), uOxide'], ['a * (1.0 - 0.25 * uOxide)', 'glow * 0.5']]);
    c.trackGroup.visible = false;
    c.scene.background.set('${BACKGROUND}');
    const cam = c.camera;
    const half = Math.atan(${DISC} * Math.tan((cam.fov / 2) * Math.PI / 180));
    cam.aspect = 1;
    cam.zoom = 1;
    cam.clearViewOffset();
    cam.position.copy(c.latLonToVec(${CAMERA.lat}, ${CAMERA.lon}, c.R / Math.sin(half)));
    cam.lookAt(0, 0, 0);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    c.updateSunDir();
    // Southern edge of the data, near the polar night: trim its teeth to a smooth curve and feather it into the
    // bare planet. Only removes and fades cells; the live map shows the data as it is
    const tex = c.player.shownSlot().tex;
    const { width: W, height: H, data } = tex.image; // row 0 = north
    const edge = [];
    for (let x = 0; x < W; x++) {
      let y = H - 1;
      while (y > 0 && data[(y * W + x) * 4 + 1] < 128) y--;
      edge.push(y);
    }
    const sweep = (a, r, f) => a.map((_, x) => f(Array.from({ length: 2 * r + 1 }, (_, k) => a[(x + k - r + W) % W])));
    const mean = v => v.reduce((p, q) => p + q, 0) / v.length;
    // A minimum over ±R followed by means over a total of ±R never goes beyond the data
    const smooth = sweep(sweep(sweep(edge, ${TRIM_COLUMNS}, v => Math.min(...v)), ${TRIM_COLUMNS} / 2, mean), ${TRIM_COLUMNS} / 2, mean);
    for (let x = 0; x < W; x++) {
      for (let y = 0; y < H; y++) {
        const t = Math.max(0, Math.min(1, (smooth[x] - y) / ${FEATHER_ROWS}));
        const k = t * t * (3 - 2 * t);
        if (k < 1) for (let p = 0; p < 4; p++) data[(y * W + x) * 4 + p] = Math.round(data[(y * W + x) * 4 + p] * k);
      }
    }
    tex.needsUpdate = true;
    // The "no data" tint would draw the edge again
    c.cloudMat.uniforms.uVeil.value = 0;
    c.cloudMat.uniforms.uNearFade.value = 1;
    c.renderer.render(c.scene, cam);
    // Read in the same task as the render, before the drawing buffer is cleared
    return c.renderer.domElement.toDataURL('image/png');
  })()`);
  ws.close();

  const png = Buffer.from(dataUrl.split(',')[1], 'base64');
  for (const { size, quality } of SIZES) {
    const file = `${OUT}/hero-${size}.jpg`;
    await sharp(png).flatten({ background: BACKGROUND }).resize(size, size).jpeg({ quality, mozjpeg: true, chromaSubsampling: '4:4:4' }).toFile(file);
    console.log(`${file}: ${(statSync(file).size / 1024).toFixed(0)} KB`);
  }
} finally {
  proc.kill();
  await sleep(1000);
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
}
