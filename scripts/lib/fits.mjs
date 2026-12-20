/**
 * Minimal FITS reader for image HDUs (and enough of binary tables to skip them).
 * Values come back as Float32Array with BSCALE/BZERO applied and BLANK -> NaN, in FITS order
 * (first row first; for map products that is usually the southernmost row).
 */
export function readFits(buf) {
  const hdus = [];
  let off = 0;
  while (off + 2880 <= buf.length) {
    const cards = {};
    let done = false;
    while (!done && off + 2880 <= buf.length) {
      const blk = buf.toString('latin1', off, off + 2880);
      off += 2880;
      for (let i = 0; i < 36; i++) {
        const c = blk.substr(i * 80, 80);
        const key = c.substr(0, 8).trim();
        if (key === 'END') {
          done = true;
          break;
        }
        if (c[8] !== '=' || key in cards) continue;
        const s = c.substr(10).trim();
        cards[key] = s.startsWith("'") ? s.slice(1, s.indexOf("'", 1)).trim() : s.split('/')[0].trim();
      }
    }
    const naxis = Number(cards.NAXIS || 0);
    const dims = [];
    for (let i = 1; i <= naxis; i++) dims.push(Number(cards[`NAXIS${i}`]));
    const bitpix = Number(cards.BITPIX);
    const n = naxis ? dims.reduce((a, b) => a * b, 1) : 0;
    const bytes = (Math.abs(bitpix) / 8) * n * Number(cards.GCOUNT || 1) + Number(cards.PCOUNT || 0);
    hdus.push({ name: cards.EXTNAME || 'PRIMARY', cards, dims, bitpix, dataOffset: off, buf });
    off += Math.ceil(bytes / 2880) * 2880;
  }
  return hdus;
}

export function hdu(hdus, name) {
  const h = hdus.find(x => x.name === name);
  if (!h) throw new Error(`FITS extension ${name} not found`);
  return h;
}

export function imageData(h) {
  const n = h.dims[0] * h.dims[1];
  const out = new Float32Array(n);
  const scale = Number(h.cards.BSCALE ?? 1);
  const zero = Number(h.cards.BZERO ?? 0);
  const blank = h.cards.BLANK !== undefined ? Number(h.cards.BLANK) : null;
  const { buf, dataOffset: o } = h;
  switch (h.bitpix) {
    case 8:
      for (let i = 0; i < n; i++) out[i] = buf[o + i] * scale + zero;
      break;
    case 16:
      for (let i = 0; i < n; i++) {
        const raw = buf.readInt16BE(o + i * 2);
        out[i] = raw === blank ? NaN : raw * scale + zero;
      }
      break;
    case 32:
      for (let i = 0; i < n; i++) {
        const raw = buf.readInt32BE(o + i * 4);
        out[i] = raw === blank ? NaN : raw * scale + zero;
      }
      break;
    case -32:
      for (let i = 0; i < n; i++) out[i] = buf.readFloatBE(o + i * 4) * scale + zero;
      break;
    case -64:
      for (let i = 0; i < n; i++) out[i] = buf.readDoubleBE(o + i * 8) * scale + zero;
      break;
    default:
      throw new Error(`unsupported BITPIX ${h.bitpix}`);
  }
  return out;
}

const TYPE_SIZE = { L: 1, B: 1, A: 1, I: 2, J: 4, K: 8, E: 4, D: 8 };

/**
 * Binary-table reader: column(name) returns { repeat, get(row, k) } for numeric columns
 * (big-endian, k = element index within the row's repeat count).
 */
export function bintable(h) {
  const rowBytes = Number(h.cards.NAXIS1);
  const rows = Number(h.cards.NAXIS2);
  const nf = Number(h.cards.TFIELDS);
  const cols = {};
  let off = 0;
  for (let i = 1; i <= nf; i++) {
    const m = /^(\d*)([LBAIJKED])/.exec(h.cards[`TFORM${i}`]);
    const repeat = m[1] === '' ? 1 : Number(m[1]);
    const type = m[2];
    cols[h.cards[`TTYPE${i}`]] = { off, repeat, type };
    off += repeat * TYPE_SIZE[type];
  }
  const { buf, dataOffset } = h;
  return {
    rows,
    column(name) {
      const c = cols[name];
      if (!c) throw new Error(`column ${name} not found`);
      const size = TYPE_SIZE[c.type];
      const read = {
        D: p => buf.readDoubleBE(p),
        E: p => buf.readFloatBE(p),
        I: p => buf.readInt16BE(p),
        J: p => buf.readInt32BE(p),
        K: p => Number(buf.readBigInt64BE(p)),
        B: p => buf[p],
        L: p => buf[p],
        A: p => buf[p]
      }[c.type];
      return { repeat: c.repeat, get: (row, k = 0) => read(dataOffset + row * rowBytes + c.off + k * size) };
    }
  };
}
