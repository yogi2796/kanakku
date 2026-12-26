// Draws the app icon files (a rupee sign) with no dependencies: node scripts/make-icons.js
const fs = require('fs');
const zlib = require('zlib');
const path = require('path');

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// The rupee mark on a 1000x1000 design grid, as thick strokes: [x1,y1,x2,y2] lines and arcs.
const W = 70; // stroke width
const lines = [
  [300, 300, 720, 300], // top bar
  [300, 420, 720, 420], // second bar
  [300, 300, 300, 300],
  [330, 560, 640, 840], // leg
];
// bowl: right half circle, centre (470, 430), radius 130 -> from y=300 to y=560
const arc = { cx: 470, cy: 430, r: 130 };
function distSeg(px, py, [x1, y1, x2, y2]) {
  const dx = x2 - x1, dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - x1) * dx + (py - y1) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}
function inGlyph(px, py) {
  for (const s of lines) if (distSeg(px, py, s) <= W / 2) return true;
  // bowl arc (x >= cx)
  if (px >= arc.cx - W / 2) {
    const d = Math.hypot(px - arc.cx, py - arc.cy);
    if (Math.abs(d - arc.r) <= W / 2 && px >= arc.cx) return true;
  }
  // bowl closing stroke back to the left at the bottom
  if (distSeg(px, py, [300, 560, 470, 560]) <= W / 2) return true;
  return false;
}

// Renders a size x size image. scale shrinks the glyph around the centre (for the adaptive safe zone).
function render(size, { bg, fg, scale = 1, glyph = true, rounded = 0 }) {
  const buf = Buffer.alloc(size * size * 4);
  const SS = 3;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const gx = ((x + (sx + 0.5) / SS) / size) * 1000, gy = ((y + (sy + 0.5) / SS) / size) * 1000;
        let col = null;
        if (rounded) {
          const cx = Math.min(Math.max(gx, rounded), 1000 - rounded), cy = Math.min(Math.max(gy, rounded), 1000 - rounded);
          if (Math.hypot(gx - cx, gy - cy) > rounded) { continue; }
        }
        if (bg) col = bg;
        if (glyph && inGlyph(500 + (gx - 500) / scale, 540 + (gy - 540) / scale)) col = fg;
        if (col) { r += col[0]; g += col[1]; b += col[2]; a += col[3] ?? 255; }
      }
      const n = SS * SS, o = (y * size + x) * 4;
      const aa = a / n;
      buf[o] = aa ? r / (a / 255) : 0; buf[o + 1] = aa ? g / (a / 255) : 0; buf[o + 2] = aa ? b / (a / 255) : 0; buf[o + 3] = Math.round(aa);
    }
  }
  return png(size, size, buf);
}

const BLUE = [47, 91, 234, 255], DEEP = [30, 64, 175, 255], WHITE = [255, 255, 255, 255], BLACK = [0, 0, 0, 255];
const out = path.join(__dirname, '..', 'assets');
const write = (name, data) => fs.writeFileSync(path.join(out, name), data);
write('icon.png', render(1024, { bg: BLUE, fg: WHITE, scale: 1 }));
write('android-icon-background.png', render(1024, { bg: BLUE, glyph: false }));
write('android-icon-foreground.png', render(1024, { fg: WHITE, scale: 0.72 }));
write('android-icon-monochrome.png', render(1024, { fg: BLACK, scale: 0.72 }));
write('splash-icon.png', render(1024, { fg: BLUE, scale: 1 }));
write('splash-icon-dark.png', render(1024, { fg: [147, 197, 253, 255], scale: 1 }));
write('favicon.png', render(96, { bg: BLUE, fg: WHITE, rounded: 200 }));
void DEEP;
console.log('icons written');
