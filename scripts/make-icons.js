// Draws the app icon files with no dependencies: node scripts/make-icons.js
// The mark is the Tamil letter க ("Ka", for Kanakku) as even-width strokes with round ends, in the two
// strokes it is written with: the top bar with its left stem (gold), and one continuous curve (white).
const fs = require('fs');
const zlib = require('zlib');
const path = require('path');

// ---------- PNG writer ----------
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
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------- The mark, on a 1000 x 1000 grid (centre 500, 500) ----------
// Traced from the letter's shape: top bar, left stem down to the arch, the wide arch over a closed bowl
// on the left and a hook on the right, and the middle stem rising from the bowl to the top bar.
const STROKE = 62;
const P = (x, y) => [x, y];
const strokes = [
  {
    role: 'top', // top bar and left stem
    segs: [
      ['M', P(720, 308)],
      ['L', P(372, 308)],
      ['Q', P(338, 308), P(338, 342)],
      ['L', P(338, 492)],
    ],
  },
  {
    role: 'main', // from the hook's tail, round the right, along the arch, round the bowl, up the middle stem
    segs: [
      ['M', P(598, 690)],
      ['L', P(650, 690)],
      ['C', P(706, 690), P(752, 652), P(752, 598)],
      ['C', P(752, 538), P(708, 492), P(650, 492)],
      ['L', P(362, 492)],
      ['C', P(292, 492), P(248, 540), P(248, 598)],
      ['C', P(248, 656), P(292, 690), P(352, 690)],
      ['L', P(392, 690)],
      ['C', P(436, 690), P(462, 656), P(462, 612)],
      ['L', P(462, 339)],
    ],
    flatEnd: true, // the stem stops flush under the top bar, as in the letter
  },
];

// Bézier curves to short straight pieces.
function flatten(segs) {
  const pts = [];
  let cur = null;
  const N = 48;
  for (const [cmd, ...a] of segs) {
    if (cmd === 'M') { cur = a[0]; pts.push(cur); continue; }
    if (cmd === 'L') { cur = a[0]; pts.push(cur); continue; }
    for (let i = 1; i <= N; i++) {
      const t = i / N, u = 1 - t;
      let p;
      if (cmd === 'Q') {
        const [c, e] = a;
        p = [u * u * cur[0] + 2 * u * t * c[0] + t * t * e[0], u * u * cur[1] + 2 * u * t * c[1] + t * t * e[1]];
      } else {
        const [c1, c2, e] = a;
        p = [
          u * u * u * cur[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * e[0],
          u * u * u * cur[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * e[1],
        ];
      }
      pts.push(p);
    }
    cur = pts[pts.length - 1];
  }
  return pts;
}
const lines = strokes.map((s) => ({ role: s.role, pts: flatten(s.segs), flatEnd: !!s.flatEnd }));

// ---------- Renderer ----------
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// Paints one stroke into a coverage mask of side S (supersampled), with round caps and joins
// (or a square cut at the end when flatEnd is set).
function strokeMask(pts, S, scale, cx, cy, width, flatEnd = false) {
  const mask = new Uint8Array(S * S);
  const k = S / 1000;
  const tx = (x) => (cx + (x - 500) * scale) * k;
  const ty = (y) => (cy + (y - 500) * scale) * k;
  const r = (width * scale * k) / 2;
  for (let i = 0; i < pts.length - 1; i++) {
    const x1 = tx(pts[i][0]), y1 = ty(pts[i][1]), x2 = tx(pts[i + 1][0]), y2 = ty(pts[i + 1][1]);
    const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy;
    const minX = Math.max(0, Math.floor(Math.min(x1, x2) - r)), maxX = Math.min(S - 1, Math.ceil(Math.max(x1, x2) + r));
    const minY = Math.max(0, Math.floor(Math.min(y1, y2) - r)), maxY = Math.min(S - 1, Math.ceil(Math.max(y1, y2) + r));
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const o = y * S + x;
        if (mask[o]) continue;
        const px = x + 0.5, py = y + 0.5;
        let t = l2 ? ((px - x1) * dx + (py - y1) * dy) / l2 : 0;
        if (flatEnd && i === pts.length - 2 && t > 1) continue; // square end instead of a round cap
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = px - (x1 + t * dx), ey = py - (y1 + t * dy);
        if (ex * ex + ey * ey <= r * r) mask[o] = 1;
      }
    }
  }
  return mask;
}

// opts: bg ('gradient' | colour | null), colours per role, mark: false for no letter, scale of the mark, corner radius (0..500) for a rounded tile.
function render(size, opts) {
  const SS = 4, S = size * SS;
  const scale = opts.scale ?? 1;
  const masks = opts.mark === false ? [] : lines.map((l) => ({ role: l.role, mask: strokeMask(l.pts, S, scale, 500, 500, opts.stroke ?? STROKE, l.flatEnd) }));
  const out = Buffer.alloc(size * size * 4);
  const rr = (opts.rounded ?? 0) * (S / 1000);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let R = 0, G = 0, B = 0, A = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const X = x * SS + sx, Y = y * SS + sy;
          if (rr) {
            const qx = Math.min(Math.max(X + 0.5, rr), S - rr), qy = Math.min(Math.max(Y + 0.5, rr), S - rr);
            if ((X + 0.5 - qx) ** 2 + (Y + 0.5 - qy) ** 2 > rr * rr) continue;
          }
          let col = null;
          if (opts.bg === 'gradient') {
            // diagonal: bright blue at the top left to violet at the bottom right, with a soft light at the top
            const t = (X + Y) / (2 * S);
            col = mix(GRAD_A, GRAD_B, t);
            const glow = Math.max(0, 1 - Math.hypot(X / S - 0.25, Y / S - 0.15) / 0.75) * 0.18;
            col = mix(col, [255, 255, 255], glow);
          } else if (opts.bg) col = opts.bg;
          for (const m of masks) if (m.mask[Y * S + X]) col = opts.colors[m.role];
          if (col) { R += col[0]; G += col[1]; B += col[2]; A += 255; }
        }
      }
      const o = (y * size + x) * 4, n = SS * SS;
      if (A) {
        out[o] = Math.round(R / (A / 255));
        out[o + 1] = Math.round(G / (A / 255));
        out[o + 2] = Math.round(B / (A / 255));
      }
      out[o + 3] = Math.round(A / n);
    }
  }
  return png(size, size, out);
}

const GRAD_A = [52, 104, 245]; // #3468f5
const GRAD_B = [99, 49, 214]; // #6331d6
const WHITE = [255, 255, 255];
const GOLD = [255, 196, 87]; // #ffc457
const onTile = { top: GOLD, main: WHITE };
const black = { top: [0, 0, 0], main: [0, 0, 0] };

const out = path.join(__dirname, '..', 'assets');
const write = (name, data) => fs.writeFileSync(path.join(out, name), data);

// The launcher icon (full square; Android and iOS round it themselves).
write('icon.png', render(1024, { bg: 'gradient', colors: onTile, scale: 1.05 }));
// Android adaptive icon: the mark kept inside the 66% safe circle, over the gradient layer.
write('android-icon-background.png', render(1024, { bg: 'gradient', colors: onTile, mark: false }));
write('android-icon-foreground.png', render(1024, { bg: null, colors: onTile, scale: 0.78 }));
write('android-icon-monochrome.png', render(1024, { bg: null, colors: black, scale: 0.78 }));
// Splash and web: the rounded tile, which reads well on both the light and the dark splash background.
const tile = render(1024, { bg: 'gradient', colors: onTile, scale: 0.92, rounded: 230 });
write('splash-icon.png', tile);
write('splash-icon-dark.png', tile);
write('favicon.png', render(96, { bg: 'gradient', colors: onTile, scale: 0.95, rounded: 230 }));
console.log('icons written');
