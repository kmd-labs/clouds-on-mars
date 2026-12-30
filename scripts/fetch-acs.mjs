/**
 * ExoMars TGO ACS-MIR water-ice cloud profiles (solar occultation, single points at the terminator).
 *
 * Source: Stcherbinine & Petzold, Zenodo doi:10.5281/zenodo.24943834, CC BY-SA 4.0, no login.
 * The JSON written here is adapted material of that record and is therefore CC BY-SA 4.0 too.
 *
 * Usage: node scripts/fetch-acs.mjs [--from 2025-11-06] [--to 2025-12-05] [--out file.json]
 * A sample covers at most one month (owner's rule); the default is the month that matches the EXI / VMC sample.
 * Downloads are kept in scripts/.cache/acs/. The archive is read in memory, nothing is unpacked to disk.
 *
 * Values are copied as they are: no smoothing, no resampling, no new cloud detection. Only rounding
 * (3 significant digits) and dropping of the second wavelength's number-density column, whose unit in the
 * file header does not fit its magnitude.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { arg, cachedFile, fetchBuf, CACHE, ROOT, marsYear } from './lib/util.mjs';
import { solarLongitude } from '../src/app/core/utils/mars-clock.ts';

const RECORD = 'https://zenodo.org/api/records/24943834/files';
const FILES = {
  coords: ['ACS-MIR_coord_profiles_2026-08-10.csv', '0c0ad147fa91abec892a8808cd2bfde2'],
  profiles: ['comp_models_reff_kext_n_v2bLatmos_v5c7_2026-12-07.tar.gz', '13753a64c1e4960083e2fda6fcae9c99']
};

const from = arg('from', '2025-11-06');
const to = arg('to', '2025-12-05');
const out = path.resolve(arg('out', path.join(ROOT, 'src/assets/data/profiles/acs-2025/profiles.json')));

async function download([name, md5]) {
  const file = path.join(CACHE, 'acs', name);
  await cachedFile(file, () => fetchBuf(`${RECORD}/${name}/content`, { headers: { 'user-agent': 'data-fetch/1.0' } }));
  const got = crypto.createHash('md5').update(fs.readFileSync(file)).digest('hex');
  if (got !== md5) throw new Error(`checksum mismatch for ${name}: ${got}`);
  return fs.readFileSync(file);
}

/** Bodies of the files in a tar archive (names are not needed: every profile names its observation). */
function* tarBodies(buf) {
  for (let at = 0; at + 512 <= buf.length && buf[at] !== 0; ) {
    const size = parseInt(buf.toString('ascii', at + 124, at + 136).replace(/\0/g, '').trim() || '0', 8);
    const type = String.fromCharCode(buf[at + 156]);
    if (type === '0' || type === '\0') yield buf.toString('utf8', at + 512, at + 512 + size);
    at += 512 + Math.ceil(size / 512) * 512;
  }
}

const num = s => (/nan/i.test(s) || !Number.isFinite(+s) ? null : +(+s).toPrecision(3));

const coords = new Map();
for (const line of (await download(FILES.coords)).toString('utf8').split(/\r?\n/)) {
  const c = line.split(',').map(s => s.trim());
  if (!c[0]?.startsWith('MIR_')) continue;
  coords.set(c[0], { my: +c[1], ls: +c[2], lat: +c[3], lon: +c[4], lt: +c[5], utc: c[6] });
}

const profiles = [];
let lsDiff = 0;
let myWrong = 0;
for (const text of tarBodies(zlib.gunzipSync(await download(FILES.profiles)))) {
  if (!text.startsWith('# Retrieved Martian')) continue;
  const obs = text.match(/Obs file\s*:\s*(\S+)/)?.[1];
  const c = coords.get(obs);
  if (!c) throw new Error(`no coordinates for ${obs}`);
  const day = c.utc.slice(0, 10);
  if (day < from || day > to) continue;
  const rows = text.split(/\r?\n/).filter(l => l.trim() && !l.startsWith('#')).map(l => l.trim().split(/\s+/));
  if (rows.some(r => r.length !== 8)) throw new Error(`unexpected columns in ${obs}`);
  const col = i => rows.map(r => num(r[i]));
  const alt = col(0);
  const reff = col(1);
  const ice = alt.filter((_, i) => reff[i] !== null);
  const ls = solarLongitude(Date.parse(c.utc + 'Z'));
  lsDiff = Math.max(lsDiff, Math.abs(((ls - c.ls + 540) % 360) - 180));
  if (marsYear(day, c.ls) !== c.my) myWrong++;
  profiles.push({
    id: obs.replace(/\.fits\.fz$/, ''),
    utc: c.utc + 'Z',
    my: c.my,
    ls: c.ls,
    lat: c.lat,
    lon: c.lon,
    lt: c.lt,
    terminator: c.lt < 12 ? 'morning' : 'evening',
    iceTop: ice.length ? Math.max(...ice) : null,
    alt,
    kext32: col(3),
    kext32Err: col(4),
    kext34: col(5),
    kext34Err: col(6),
    reff,
    reffErr: col(2)
  });
}
profiles.sort((a, b) => a.utc.localeCompare(b.utc));

const doc = {
  id: 'acs-mir',
  source: 'ExoMars Trace Gas Orbiter, ACS MIR, solar occultation',
  from,
  to,
  credit: 'Stcherbinine, A. & Petzold, G. (2026), A Four Martian Years Climatology of the Vertical Properties of Martian Water Ice Clouds with TGO/ACS MIR, Zenodo. CC BY-SA 4.0. Converted to JSON and subset by date.',
  license: 'CC BY-SA 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
  doi: '10.5281/zenodo.24943834',
  units: { alt: 'km', kext32: 'km^-1 at 3.2 um', kext34: 'km^-1 at 3.4 um', reff: 'um', lat: 'deg north', lon: 'deg east, -180..180', lt: 'Mars local solar time, hours', ls: 'deg' },
  altitudeReference: 'above the surface (as described in Stcherbinine et al. 2022; the files themselves do not state it)',
  notes: [
    'reff is given only where the source detected water ice; null elsewhere. kext is the total aerosol extinction (dust and ice).',
    'iceTop is the highest level with a source water-ice detection.',
    'Errors are the source uncertainties. Negative kext values are noise around zero and are kept.',
    'utc is given to the minute. terminator is derived here from lt (before or after 12 h); at high latitude it does not mean sunrise or sunset in the everyday sense.'
  ],
  profiles
};
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(doc));
console.log(`${profiles.length} profiles ${from}..${to} -> ${out} (${(fs.statSync(out).size / 1024).toFixed(1)} KB)`);
console.log(`Ls, source against mars-clock.ts: max difference ${lsDiff.toFixed(2)} deg; Mars Year mismatches: ${myWrong}`);
