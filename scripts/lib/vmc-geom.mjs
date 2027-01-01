/**
 * VMC viewing geometry. Camera: pinhole with one radial term, x right, y down. Body frame: IAU Mars,
 * east longitude. The labels give the sub-spacecraft point and distance but no pointing or roll, so the pose
 * is { px, py (pixel of the planet centre), f (focal length, px), k1, roll (deg), mirror }.
 */
import path from 'node:path';
import sharp from 'sharp';
import { ROOT, CACHE, W, H, cached } from './vmc-io.mjs';

export const RM = 3389.5;
export const RAD = Math.PI / 180;
export const CX = (W - 1) / 2;
export const CY = (H - 1) / 2;
export const F0 = 885;

export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unit = (lat, lon) => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];

/** Ls and subsolar point from UTC: Allison & McEwen (2000), as in NASA GISS Mars24. */
export function sun(utc) {
  const jdTt = Date.parse(utc + 'Z') / 86400000 + 2440587.5 + 69.184 / 86400;
  const dt = jdTt - 2451545.0;
  const m = (19.3871 + 0.52402073 * dt) * RAD;
  const pert = [[0.0071, 2.2353, 49.409], [0.0057, 2.7543, 168.173], [0.0039, 1.1177, 191.837], [0.0037, 15.7866, 21.736], [0.0021, 2.1354, 15.704], [0.002, 2.4694, 95.528], [0.0018, 32.8493, 49.095]]
    .reduce((s, [a, tau, phi]) => s + a * Math.cos(((0.985626 * dt) / tau + phi) * RAD), 0);
  const eoc = (10.691 + 3e-7 * dt) * Math.sin(m) + 0.623 * Math.sin(2 * m) + 0.05 * Math.sin(3 * m) + 0.005 * Math.sin(4 * m) + 0.0005 * Math.sin(5 * m) + pert;
  const ls = (((270.3871 + 0.524038496 * dt + eoc) % 360) + 360) % 360;
  const eot = 2.861 * Math.sin(2 * ls * RAD) - 0.071 * Math.sin(4 * ls * RAD) + 0.002 * Math.sin(6 * ls * RAD) - eoc;
  const mtc = ((((24 * ((jdTt - 2451549.5) / 1.0274912517 + 44796.0 - 0.0009626)) % 24) + 24) % 24);
  const lon = (((180 - 15 * mtc - eot) % 360) + 360) % 360;
  const lat = Math.asin(Math.sin(25.19 * RAD) * Math.sin(ls * RAD)) / RAD;
  return { ls, lat, lon, v: unit(lat, lon) };
}

/** Spacecraft position and the north-up, looking-down basis (east, south, down) under it. */
export function observer(p) {
  const n = unit(p.lat, p.lon);
  const east = [-Math.sin(p.lon * RAD), Math.cos(p.lon * RAD), 0];
  const down = [-n[0], -n[1], -n[2]];
  const south = [down[1] * east[2] - down[2] * east[1], down[2] * east[0] - down[0] * east[2], down[0] * east[1] - down[1] * east[0]];
  return { pos: n.map(x => x * p.dist), east, south, down };
}

/**
 * Projector from body-frame points (km) to image pixels for one pose. Returns false if behind the camera.
 */
export function projector(obs, pose) {
  const { px, py, f, k1 = 0, roll, mirror } = pose;
  // planet-centre direction in camera coordinates (undistorted)
  const dx = (px - CX) / f, dy = (py - CY) / f;
  const s = 1 - k1 * (dx * dx + dy * dy);
  const cl = Math.hypot(dx * s, dy * s, 1);
  const c = [(dx * s) / cl, (dy * s) / cl, 1 / cl];
  const h = 1 / (1 + c[2]);
  const cr = Math.cos(roll * RAD), sr = Math.sin(roll * RAD);
  const { pos, east, south, down } = obs;
  return (qx, qy, qz, out) => {
    const wx = qx - pos[0], wy = qy - pos[1], wz = qz - pos[2];
    let ux = wx * east[0] + wy * east[1] + wz * east[2];
    let uy = wx * south[0] + wy * south[1] + wz * south[2];
    const uz = wx * down[0] + wy * down[1] + wz * down[2];
    // inverse roll, then mirror
    const rx = ux * cr + uy * sr;
    uy = -ux * sr + uy * cr;
    ux = mirror ? -rx : rx;
    // minimal rotation taking +z onto c
    const k = c[0] * ux + c[1] * uy;
    const vx = ux - c[0] * k * h + c[0] * uz;
    const vy = uy - c[1] * k * h + c[1] * uz;
    const vz = -k + c[2] * uz;
    if (vz <= 0) return false;
    const a = vx / vz, b = vy / vz;
    const d = 1 + k1 * (a * a + b * b);
    out[0] = CX + f * a * d;
    out[1] = CY + f * b * d;
    return true;
  };
}

/** Height (km) of the visible edge of the planet above the mean radius: haze. */
export const HAZE_KM = 40;

/**
 * The view of one frame from its SPICE pose (vmc-spice.py): spacecraft position and projector; `limb` is the planet
 * as a cone of sight (unit vector to its centre in camera axes, angular radius of surface + haze), which at close
 * range is not a circle on the detector. inside(x, y, k) = the pixel sees within k (tangent) of that radius.
 */
export function spiceView(pose, model) {
  const { pos, R } = pose, f = model.focalPx;
  const proj = (qx, qy, qz, out) => {
    const w = [qx - pos[0], qy - pos[1], qz - pos[2]];
    const z = dot(R[2], w);
    if (z <= 0) return false;
    out[0] = CX + (f * dot(R[0], w)) / z;
    out[1] = CY + (f * dot(R[1], w)) / z;
    return true;
  };
  const d = Math.hypot(...pos);
  const centre = R.map(row => -dot(row, pos) / d);
  const radius = Math.asin((RM + HAZE_KM) / d);
  const inside = (x, y, k = 1) => {
    const a = (x - CX) / f, b = (y - CY) / f;
    return (a * centre[0] + b * centre[1] + centre[2]) / Math.hypot(a, b, 1) > Math.cos(Math.atan(k * Math.tan(radius)));
  };
  return { obs: { pos }, dist: d, f, rows: R, proj, limb: { centre, radius, inside } };
}

/** Surface radius (km) from the MOLA grid in the repo. */
export async function loadElevation() {
  const { data, info } = await sharp(path.join(ROOT, 'src/assets/textures/mars/mola-1440.png')).raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels: ch } = info;
  return (lat, lon) => {
    const x = Math.floor((((lon + 180) % 360 + 360) % 360) / 360 * w) % w;
    const y = Math.min(h - 1, Math.max(0, Math.floor(((90 - lat) / 180) * h)));
    const i = (y * w + x) * ch;
    return RM + ((data[i] * 256 + data[i + 1]) * 10 - 10000) / 1000;
  };
}

/** Albedo reference (USGS Viking MDIM 2.1 colourised mosaic, public domain), 2048 x 1024, lon -180..180. */
export async function loadAlbedo() {
  await cached('albedo.jpg', 'https://planetarymaps.usgs.gov/cgi-bin/mapserv?map=/maps/mars/mars_simp_cyl.map' +
    '&SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=MDIM21_color&STYLES=&SRS=EPSG:4326&BBOX=-180,-90,180,90&WIDTH=2048&HEIGHT=1024&FORMAT=image/jpeg');
  const file = path.join(CACHE, 'albedo.jpg');
  const red = async blur => {
    let s = sharp(file).extractChannel(0);
    if (blur) s = s.blur(blur);
    return s.raw().toBuffer();
  };
  return { w: 2048, h: 1024, fine: await red(1.2), coarse: await red(18), rgb: await sharp(file).removeAlpha().raw().toBuffer() };
}

export function bilinear(a, w, h, x, y) {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  if (x0 < 0 || y0 < 0 || x0 >= w - 1 || y0 >= h - 1) return NaN;
  const fx = x - x0, fy = y - y0, i = y0 * w + x0;
  return (a[i] * (1 - fx) + a[i + 1] * fx) * (1 - fy) + (a[i + w] * (1 - fx) + a[i + w + 1] * fx) * fy;
}

/**
 * Catmull-Rom cubic through the 4 x 4 pixels around (x, y), held within the values of the 2 x 2 in the middle so that
 * it cannot ring (no halo at the limb, no value that the camera did not record nearby). Bilinear at the border.
 */
export function bicubic(a, w, h, x, y) {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  if (x0 < 1 || y0 < 1 || x0 >= w - 2 || y0 >= h - 2) return bilinear(a, w, h, x, y);
  const weights = t => [((2 - t) * t - 1) * t / 2, ((3 * t - 5) * t * t + 2) / 2, ((4 - 3 * t) * t + 1) * t / 2, (t - 1) * t * t / 2];
  const wx = weights(x - x0), wy = weights(y - y0);
  let sum = 0;
  for (let j = 0; j < 4; j++) {
    let row = 0;
    for (let i = 0; i < 4; i++) row += wx[i] * a[(y0 + j - 1) * w + x0 + i - 1];
    sum += wy[j] * row;
  }
  const k = y0 * w + x0, near = [a[k], a[k + 1], a[k + w], a[k + w + 1]];
  return Math.max(Math.min(...near), Math.min(Math.max(...near), sum));
}

export function nelderMead(fn, x0, steps, iter = 250) {
  const n = x0.length;
  let S = [x0, ...x0.map((_, i) => x0.map((v, j) => v + (i === j ? steps[i] : 0)))].map(x => ({ x, y: fn(x) }));
  for (let it = 0; it < iter; it++) {
    S.sort((a, b) => a.y - b.y);
    const cen = x0.map((_, j) => S.slice(0, n).reduce((s, p) => s + p.x[j], 0) / n);
    const at = t => { const x = cen.map((c, j) => c + t * (c - S[n].x[j])); return { x, y: fn(x) }; };
    const r = at(1);
    if (r.y < S[0].y) { const e = at(2); S[n] = e.y < r.y ? e : r; }
    else if (r.y < S[n - 1].y) S[n] = r;
    else {
      const c = at(-0.5);
      if (c.y < S[n].y) S[n] = c;
      else S = S.map((p, i) => { if (!i) return p; const x = p.x.map((v, j) => (v + S[0].x[j]) / 2); return { x, y: fn(x) }; });
    }
  }
  S.sort((a, b) => a.y - b.y);
  return S[0];
}
