// Just enough PNG to blank out the unexplored squares of a map, so that they are never sent.
import zlib from 'node:zlib';

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const HIDDEN = [16, 24, 27, 255];

export function decode(png) {
  if (!png.subarray(0, 8).equals(SIGNATURE)) throw new Error('not a PNG');
  let header;
  const parts = [];
  for (let at = 8; at < png.length;) {
    const length = png.readUInt32BE(at);
    const type = png.toString('latin1', at + 4, at + 8);
    const body = png.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') header = body;
    if (type === 'IDAT') parts.push(body);
    at += length + 12;
  }
  const width = header.readUInt32BE(0);
  const height = header.readUInt32BE(4);
  const bytes = { 2: 3, 6: 4 }[header[9]];
  if (header[8] !== 8 || !bytes || header[12]) throw new Error('unsupported kind of PNG');
  const packed = zlib.inflateSync(Buffer.concat(parts));
  const stride = width * bytes;
  const data = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = packed[y * (stride + 1)];
    const from = y * (stride + 1) + 1;
    const to = y * stride;
    for (let i = 0; i < stride; i++) {
      const left = i >= bytes ? data[to + i - bytes] : 0;
      const up = y ? data[to + i - stride] : 0;
      let guess = 0;
      if (filter === 1) guess = left;
      else if (filter === 2) guess = up;
      else if (filter === 3) guess = (left + up) >> 1;
      else if (filter === 4) {
        const corner = i >= bytes && y ? data[to + i - stride - bytes] : 0;
        const p = left + up - corner;
        const [a, b, c] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - corner)];
        guess = a <= b && a <= c ? left : b <= c ? up : corner;
      }
      data[to + i] = packed[from + i] + guess;
    }
  }
  return { width, height, bytes, data };
}

function chunk(type, body) {
  const out = Buffer.alloc(body.length + 12);
  out.writeUInt32BE(body.length, 0);
  out.write(type, 4, 'latin1');
  body.copy(out, 8);
  out.writeUInt32BE(zlib.crc32(out.subarray(4, body.length + 8)), body.length + 8);
  return out;
}

// shown: one string per row of squares, '1' where the picture may be seen.
export function encodeShown({ width, height, bytes, data }, shown) {
  const stride = width * bytes;
  const square = width / shown[0].length;
  const packed = Buffer.alloc((stride + 1) * height);
  const line = Buffer.alloc(stride);
  const dark = Buffer.alloc(stride);
  for (let i = 0; i < stride; i++) dark[i] = HIDDEN[i % bytes];
  for (let y = 0; y < height; y++) {
    dark.copy(line);
    const row = shown[Math.floor(y / square)];
    for (let x = 0; x < row.length; x++) {
      if (row[x] === '1') data.copy(line, x * square * bytes, y * stride + x * square * bytes, y * stride + (x + 1) * square * bytes);
    }
    const to = y * (stride + 1);
    packed[to] = 1;
    for (let i = 0; i < stride; i++) packed[to + 1 + i] = line[i] - (i >= bytes ? line[i - bytes] : 0);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, bytes === 4 ? 6 : 2, 0, 0, 0], 8);
  return Buffer.concat([SIGNATURE, chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(packed, { level: 2 })), chunk('IEND', Buffer.alloc(0))]);
}
