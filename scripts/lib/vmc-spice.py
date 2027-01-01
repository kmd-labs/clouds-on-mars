"""
Where Mars Express was and where the VMC camera looked, from ESA's SPICE kernels.

    pip install numpy spiceypy                  (a venv is fine; name its python in VMC_PYTHON)
    python scripts/lib/vmc-spice.py poses     <picks.json>  <out.json>  <kernel dir>
    python scripts/lib/vmc-spice.py calibrate <ties.json>   <out.json>  <kernel dir>

Normally run through node (`node scripts/fetch-vmc.mjs spice`, `... calibrate`), see vmc-spice.mjs.

Kernels (Mars Express SPICE Kernel Dataset, ESA SPICE Service, DOI 10.5270/esa-trn5vp1), downloaded into the kernel
dir when missing, from https://spiftp.esac.esa.int/data/SPICE/MARS-EXPRESS/kernels/ :
    lsk/NAIF0012.TLS                          leap seconds
    pck/PCK00010.TPC                          Mars body frame (IAU_MARS)
    sclk/MEX_261228_STEP.TSC                  spacecraft clock
    fk/MEX_V16.TF, ik/MEX_VMC_V04.TI          frames (MEX_VMC) and camera
    spk/DE405.BSP, spk/MAR097_030101_300101_V0001.BSP
    spk/ORMM_T19_251101000000_01940.BSP, spk/ORMM_T19_251201000000_01940.BSP    orbit, Nov and Dec 2025
    ck/ATNM_T6_P241231235930_01985.BC         measured spacecraft attitude
(ESA replaces the clock, frame and attitude files by newer versions; if a name is gone, take its successor.)

The camera model is a pinhole: pixel = centre + f (x, y) / z, with x right, y down, z along the view, and
(x, y, z) = correction . C . MEX_VMC. C maps the kernel's frame to the picture: right = +Y, down = -X.
The constants below come from `calibrate` (surface features matched against the Viking albedo mosaic).
"""
import json
import os
import sys
import urllib.request

import numpy as np
import spiceypy as sp

BASE = 'https://spiftp.esac.esa.int/data/SPICE/MARS-EXPRESS/kernels/'
KERNELS = [
    'lsk/NAIF0012.TLS', 'pck/PCK00010.TPC', 'sclk/MEX_261228_STEP.TSC', 'fk/MEX_V16.TF', 'ik/MEX_VMC_V04.TI',
    'spk/DE405.BSP', 'spk/MAR097_030101_300101_V0001.BSP',
    'spk/ORMM_T19_251101000000_01940.BSP', 'spk/ORMM_T19_251201000000_01940.BSP',
    'ck/ATNM_T6_P241231235930_01985.BC',
]
C = np.array([[0.0, 1, 0], [-1, 0, 0], [0, 0, 1]])
CENTRE = (319.5, 239.5)
IFOV_PAPER = 1.12977e-3  # rad/px, Hernandez-Bernal et al. (2024), Table 2

# Fixed camera constants. angles: rotation about the picture's right, down and view axes, degrees, on top of the
# kernel frame MEX_VMC. timeShiftS: added to the label time (the labels are late; the paper: 6 to 13 s).
MODEL = {'anglesDeg': [0.215, -0.534, 1.047], 'focalPx': 1 / IFOV_PAPER, 'timeShiftS': -10.0}


def load(folder):
    os.makedirs(folder, exist_ok=True)
    for name in KERNELS:
        path = os.path.join(folder, os.path.basename(name))
        if not os.path.exists(path):
            print('downloading', name, file=sys.stderr)
            urllib.request.urlretrieve(BASE + name, path + '.part')
            os.replace(path + '.part', path)
        sp.furnsh(path)


def rot(angles):
    a, b, c = np.radians(angles)
    rx = np.array([[1, 0, 0], [0, np.cos(a), -np.sin(a)], [0, np.sin(a), np.cos(a)]])
    ry = np.array([[np.cos(b), 0, np.sin(b)], [0, 1, 0], [-np.sin(b), 0, np.cos(b)]])
    rz = np.array([[np.cos(c), -np.sin(c), 0], [np.sin(c), np.cos(c), 0], [0, 0, 1]])
    return rz @ ry @ rx


def kernel_pose(utc, shift):
    """Spacecraft position (km, IAU_MARS) and the matrix IAU_MARS -> MEX_VMC at the shifted label time."""
    et = sp.str2et(utc.rstrip('Z')) + shift
    pos, _ = sp.spkpos('MEX', et, 'IAU_MARS', 'NONE', 'MARS')
    return np.array(pos), np.array(sp.pxform('IAU_MARS', 'MEX_VMC', et))


def pose(utc, model):
    pos, m = kernel_pose(utc, model['timeShiftS'])
    return pos, rot(model['anglesDeg']) @ C @ m


def poses(picks, model=MODEL):
    out = {}
    for p in picks:
        pos, r = pose(p['utc'], model)
        out[p['id']] = {'utc': p['utc'], 'pos': pos.tolist(), 'R': r.tolist()}
    return {'model': model, 'kernels': [os.path.basename(k) for k in KERNELS], 'poses': out}


# ---------------------------------------------------------------- calibration

def residuals(ties, model, only=None):
    """Pixel offsets (predicted - seen) of the tie points {id, utc, P: [km], q: [px]}."""
    cache, out = {}, []
    for t in ties:
        if only is not None and not only(t):
            continue
        if t['id'] not in cache:
            cache[t['id']] = pose(t['utc'], model)
        pos, r = cache[t['id']]
        v = r @ (np.array(t['P']) - pos)
        out.append(np.array(CENTRE) + model['focalPx'] * v[:2] / v[2] - np.array(t['q']))
    return np.array(out)


def unpack(x, free, start):
    m = {'anglesDeg': list(start['anglesDeg']), 'focalPx': start['focalPx'], 'timeShiftS': start['timeShiftS']}
    for name, v in zip(free, x):
        if name in ('rx', 'ry', 'rz'):
            m['anglesDeg'][('rx', 'ry', 'rz').index(name)] = float(v)
        else:
            m[name] = float(v)
    return m


def fit(ties, free, start, scale=1.0):
    """Gauss-Newton with Cauchy weights (scale in px): wrong patch matches lose their pull."""
    get = {'rx': start['anglesDeg'][0], 'ry': start['anglesDeg'][1], 'rz': start['anglesDeg'][2],
           'focalPx': start['focalPx'], 'timeShiftS': start['timeShiftS']}
    x = np.array([get[n] for n in free], float)
    step = np.array([{'rx': 0.01, 'ry': 0.01, 'rz': 0.01, 'focalPx': 0.1, 'timeShiftS': 0.5}[n] for n in free])
    for _ in range(25):
        e = residuals(ties, unpack(x, free, start))
        w = np.repeat(1 / (1 + (np.linalg.norm(e, axis=1) / scale) ** 2), 2)
        J = np.empty((e.size, len(x)))
        for k in range(len(x)):
            d = np.zeros(len(x))
            d[k] = step[k]
            J[:, k] = (residuals(ties, unpack(x + d, free, start)) - e).ravel() / step[k]
        dx = np.linalg.solve(J.T @ (w[:, None] * J) + 1e-9 * np.eye(len(x)), -J.T @ (w * e.ravel()))
        x = x + dx
        if np.all(np.abs(dx) < step * 0.02):
            break
    e = residuals(ties, unpack(x, free, start))
    w = np.repeat(1 / (1 + (np.linalg.norm(e, axis=1) / scale) ** 2), 2)
    J = np.empty((e.size, len(x)))
    for k in range(len(x)):
        d = np.zeros(len(x))
        d[k] = step[k]
        J[:, k] = (residuals(ties, unpack(x + d, free, start)) - e).ravel() / step[k]
    cov = np.linalg.inv(J.T @ (w[:, None] * J)) * (w * e.ravel() ** 2).sum() / max(1, w.sum() - len(x))
    return unpack(x, free, start), dict(zip(free, np.sqrt(np.diag(cov)).round(3).tolist()))


def stats(e):
    d = np.linalg.norm(e, axis=1)
    return {'n': int(len(d)), 'medianPx': round(float(np.median(d)), 3), 'p90Px': round(float(np.percentile(d, 90)), 3),
            'meanShiftPx': [round(float(v), 2) for v in np.median(e, axis=0)]}


def paper_candidates():
    """The paper's angles (19.2434, 0.2743, 0.4251 deg) written as a correction to MEX_VMC, each sign of y and z."""
    et = sp.str2et('2025-11-15T00:00:00')
    sc = np.array(sp.pxform('IAU_MARS', 'MEX_SPACECRAFT', et))
    vmc = np.array(sp.pxform('IAU_MARS', 'MEX_VMC', et))
    base = np.array(sp.eul2m(0, 0, np.radians(19.2434), 3, 2, 1)).T
    out = {}
    for sy in (1, -1):
        for sz in (1, -1):
            mis = np.array(sp.eul2m(np.radians(sz * 0.4251), np.radians(sy * 0.2743), 0, 3, 2, 1))
            d = C @ (mis @ base @ sc) @ vmc.T @ C.T
            angles = np.degrees([np.arctan2(d[2, 1], d[2, 2]), -np.arcsin(d[2, 0]), np.arctan2(d[1, 0], d[0, 0])])
            out[f'paper y{sy:+d} z{sz:+d}'] = {'anglesDeg': angles.round(4).tolist(), 'focalPx': 1 / IFOV_PAPER, 'timeShiftS': -10.0}
    return out


def calibrate(ties):
    nominal = {'anglesDeg': [0.0, 0.0, 0.0], 'focalPx': 1 / IFOV_PAPER, 'timeShiftS': -10.0}
    fixed = {'kernel MEX_VMC, t+0': {**nominal, 'timeShiftS': 0.0}, 'kernel MEX_VMC, t-10': nominal, **paper_candidates(),
             'in use': MODEL}
    ids = sorted({t['id'] for t in ties})
    result = {'ties': len(ties), 'pictures': len(ids), 'fixed': {}, 'fits': {}}
    for name, m in fixed.items():
        result['fixed'][name] = {'model': m, **stats(residuals(ties, m))}
    for name, free, start in [
        ('angles, t-10', ['rx', 'ry', 'rz'], nominal),
        ('angles, t+0', ['rx', 'ry', 'rz'], {**nominal, 'timeShiftS': 0.0}),
        ('angles+f, t-10', ['rx', 'ry', 'rz', 'focalPx'], nominal),
        ('angles+f+time', ['rx', 'ry', 'rz', 'focalPx', 'timeShiftS'], nominal),
    ]:
        model, sigma = fit(ties, free, start)
        # leave one picture out: constants from the others, error on the one left out
        held, per = [], []
        for i in ids:
            m, _ = fit([t for t in ties if t['id'] != i], free, model)
            held.append(residuals(ties, m, lambda t: t['id'] == i))
            per.append([*m['anglesDeg'], m['focalPx'], m['timeShiftS']])
        result['fits'][name] = {'model': model, 'formalSigma': sigma, 'inSample': stats(residuals(ties, model)),
                                'heldOut': stats(np.concatenate(held)),
                                'spreadOverLeaveOneOut': (np.max(per, 0) - np.min(per, 0)).round(3).tolist()}
    return result


if __name__ == '__main__':
    mode, src, dst, folder = sys.argv[1:5]
    load(folder)
    data = json.load(open(src, encoding='utf-8'))
    out = poses(data) if mode == 'poses' else calibrate(data)
    json.dump(out, open(dst, 'w', encoding='utf-8'), indent=1)
