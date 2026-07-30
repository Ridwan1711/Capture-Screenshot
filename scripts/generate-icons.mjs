/**
 * Generates the extension icon PNGs from code so the repo carries no binary
 * blobs that nobody can regenerate. Run with: pnpm run icons
 *
 * Draws a rounded-square badge with a camera aperture ring and a record dot,
 * rasterised with 4x supersampling for clean edges, then encoded as PNG using
 * Node's built-in zlib (no image dependencies).
 */
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../src/public/icon');
const SIZES = [16, 32, 48, 96, 128];
const SS = 4; // supersampling factor

/** @typedef {{r:number,g:number,b:number,a:number}} RGBA */

/** Linear interpolation between two colours. */
const mix = (a, b, t) => ({
  r: a.r + (b.r - a.r) * t,
  g: a.g + (b.g - a.g) * t,
  b: a.b + (b.b - a.b) * t,
  a: a.a + (b.a - a.a) * t,
});

/** Source-over compositing of `src` onto `dst`, both straight (non-premultiplied). */
function over(dst, src) {
  const outA = src.a + dst.a * (1 - src.a);
  if (outA === 0) return { r: 0, g: 0, b: 0, a: 0 };
  const f = (s, d) => (s * src.a + d * dst.a * (1 - src.a)) / outA;
  return { r: f(src.r, dst.r), g: f(src.g, dst.g), b: f(src.b, dst.b), a: outA };
}

/** Signed distance to a rounded rectangle centred on (cx, cy). */
function sdRoundedRect(x, y, cx, cy, halfW, halfH, radius) {
  const qx = Math.abs(x - cx) - (halfW - radius);
  const qy = Math.abs(y - cy) - (halfH - radius);
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  return outside + Math.min(Math.max(qx, qy), 0) - radius;
}

/** Renders one icon at `size` px and returns straight RGBA bytes. */
function render(size) {
  const N = size * SS;
  const px = new Float64Array(N * N * 4);

  // Brand gradient (indigo -> violet), matching the UI accent.
  const c1 = { r: 79, g: 70, b: 229, a: 1 }; // indigo-600
  const c2 = { r: 147, g: 51, b: 234, a: 1 }; // purple-600
  const white = { r: 255, g: 255, b: 255, a: 1 };
  const rec = { r: 244, g: 63, b: 94, a: 1 }; // rose-500

  const c = N / 2;
  const badgeHalf = N * 0.46;
  const badgeRadius = N * 0.22;

  // Lens ring geometry. Kept chunky so it survives downscaling to 16px.
  const ringR = N * 0.235;
  const ringW = N * 0.105;

  // Record dot, tucked into the lower-right of the lens.
  const dotCx = c + N * 0.205;
  const dotCy = c + N * 0.205;
  const dotR = N * 0.115;

  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const sx = x + 0.5;
      const sy = y + 0.5;
      let out = { r: 0, g: 0, b: 0, a: 0 };

      // Badge background with a diagonal gradient.
      if (sdRoundedRect(sx, sy, c, c, badgeHalf, badgeHalf, badgeRadius) <= 0) {
        const t = Math.min(1, Math.max(0, (sx + sy) / (2 * N)));
        out = over(out, mix(c1, c2, t));
      }

      // Lens ring.
      const dLens = Math.abs(Math.hypot(sx - c, sy - c) - ringR) - ringW / 2;
      if (dLens <= 0) out = over(out, white);

      // Record dot, with a small knock-out gap so it reads as a separate mark.
      const dDot = Math.hypot(sx - dotCx, sy - dotCy) - dotR;
      if (dDot - N * 0.045 <= 0 && dDot > 0) out = { r: 0, g: 0, b: 0, a: 0 };
      if (dDot <= 0) out = over(out, rec);

      const i = (y * N + x) * 4;
      px[i] = out.r;
      px[i + 1] = out.g;
      px[i + 2] = out.b;
      px[i + 3] = out.a;
    }
  }

  // Box-filter the supersampled buffer down to the target size. Colours are
  // averaged weighted by alpha so transparent pixels don't darken the edges.
  const out = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let dy = 0; dy < SS; dy++) {
        for (let dx = 0; dx < SS; dx++) {
          const i = ((y * SS + dy) * N + (x * SS + dx)) * 4;
          const pa = px[i + 3];
          r += px[i] * pa;
          g += px[i + 1] * pa;
          b += px[i + 2] * pa;
          a += pa;
        }
      }
      const o = (y * size + x) * 4;
      if (a > 0) {
        out[o] = Math.round(r / a);
        out[o + 1] = Math.round(g / a);
        out[o + 2] = Math.round(b / a);
      }
      out[o + 3] = Math.round((a / (SS * SS)) * 255);
    }
  }
  return out;
}

const crcTable = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePng(rgba, size) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type: RGBA
  // bytes 10-12: deflate compression, adaptive filtering, no interlace (all 0)

  // One scanline per row, each prefixed with filter type 0 (None).
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync(OUT_DIR, { recursive: true });
for (const size of SIZES) {
  const file = resolve(OUT_DIR, `${size}.png`);
  writeFileSync(file, encodePng(render(size), size));
  console.log(`wrote ${file}`);
}
