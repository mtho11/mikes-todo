// Draws the PNG app icons (same shape as public/icon.svg) with no image libraries.
import { writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

const toSegment = (px, py, [ax, ay], [bx, by]) => {
  const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
  return Math.hypot(px - ax - t * (bx - ax), py - ay - t * (by - ay));
};

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

for (const size of [192, 512]) {
  const rows = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Work in the SVG's 512-unit space.
      const unit = 512 / size;
      const px = (x + 0.5) * unit;
      const py = (y + 0.5) * unit;
      const cover = (d) => Math.max(0, Math.min(1, 0.5 - d / unit));
      // Full-bleed background so the icon can also be masked.
      const mark = cover(Math.min(toSegment(px, py, [128, 268], [216, 356]), toSegment(px, py, [216, 356], [388, 168])) - 28);
      const at = y * (size * 4 + 1) + 1 + x * 4;
      [47, 124, 246].forEach((c, i) => (rows[at + i] = Math.round(c + (255 - c) * mark)));
      rows[at + 3] = 255;
    }
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 6, 0, 0, 0], 8);
  writeFileSync(
    new URL(`../public/icon-${size}.png`, import.meta.url),
    Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]),
  );
}
