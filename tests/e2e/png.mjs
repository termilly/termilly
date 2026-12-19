// @ts-check
// Reads a PNG (8-bit grey, RGB, palette or RGBA, not interlaced) into RGB pixels, for tests that check where things
// are drawn in a screenshot. Node has inflate but no image decoder, and the tests take no dependencies.
import { readFile } from 'node:fs/promises';
import { inflateSync } from 'node:zlib';

const SIGNATURE_BYTES = 8;
const CHUNK_OVERHEAD = 12;
const COLOR = Object.freeze({ grey: 0, rgb: 2, palette: 3, greyAlpha: 4, rgba: 6 });
const CHANNELS = Object.freeze({ [COLOR.grey]: 1, [COLOR.rgb]: 3, [COLOR.palette]: 1, [COLOR.greyAlpha]: 2, [COLOR.rgba]: 4 });
const FILTER = Object.freeze({ sub: 1, up: 2, average: 3, paeth: 4 });

/** @typedef {{ width: number, height: number, rgb: (x: number, y: number) => [number, number, number] }} Picture */

/** @param {number} a @param {number} b @param {number} c */
function paeth(a, b, c) {
  const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/** Undoes the PNG row filters. @param {Buffer} raw @param {number} height @param {number} stride @param {number} bpp */
function unfilter(raw, height, stride, bpp) {
  const out = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)], row = y * (stride + 1) + 1, o = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[o + x - bpp] : 0, b = y ? out[o - stride + x] : 0, c = x >= bpp && y ? out[o - stride + x - bpp] : 0;
      const add = filter === FILTER.sub ? a : filter === FILTER.up ? b : filter === FILTER.average ? (a + b) >> 1 : filter === FILTER.paeth ? paeth(a, b, c) : 0;
      out[o + x] = (raw[row + x] + add) & 0xff;
    }
  }
  return out;
}

/** @param {string} file @returns {Promise<Picture>} */
export async function readPng(file) {
  const buf = await readFile(file);
  let at = SIGNATURE_BYTES, width = 0, height = 0, color = 0, depth = 0, palette = Buffer.alloc(0);
  const data = [];
  while (at < buf.length) {
    const length = buf.readUInt32BE(at), type = buf.toString('ascii', at + 4, at + 8), body = buf.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]; color = body[9]; }
    else if (type === 'PLTE') palette = body;
    else if (type === 'IDAT') data.push(body);
    at += CHUNK_OVERHEAD + length;
  }
  if (depth !== 8) throw new Error(`${file}: ${depth}-bit PNGs aren't read here`);
  const bpp = CHANNELS[color], stride = width * bpp;
  const px = unfilter(inflateSync(Buffer.concat(data)), height, stride, bpp);
  return {
    width, height,
    rgb(x, y) {
      const o = y * stride + x * bpp;
      if (color === COLOR.palette) { const i = px[o] * 3; return [palette[i], palette[i + 1], palette[i + 2]]; }
      if (color === COLOR.grey || color === COLOR.greyAlpha) return [px[o], px[o], px[o]];
      return [px[o], px[o + 1], px[o + 2]];
    },
  };
}
