// Alat gambar pixel art sederhana di atas canvas resolusi rendah.
import { C } from '../palette.js';

export function rect(ctx) {
  return (x, y, w, h, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), w, h);
  };
}

// Kotak dengan garis luar 1px (khas sprite 16-bit).
export function outlined(ctx, outline = C.plum) {
  const r = rect(ctx);
  return (x, y, w, h, fill) => {
    r(x - 1, y - 1, w + 2, h + 2, outline);
    r(x, y, w, h, fill);
  };
}

// Lingkaran pixel padat.
export function disc(ctx, x, y, radius, color) {
  ctx.fillStyle = color;
  const rr = radius * radius + radius * 0.8;
  const n = Math.ceil(radius);
  for (let dy = -n; dy <= n; dy++) {
    let span = 0;
    while (span <= n && span * span + dy * dy <= rr) span++;
    if (span > 0) ctx.fillRect(Math.round(x - span + 1), Math.round(y + dy), span * 2 - 1, 1);
  }
}

// Bunga 5 kelopak seperti di palet.
export function flower(ctx, x, y, size, petal = C.pink, center = C.orange) {
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 - Math.PI / 2;
    disc(ctx, x + Math.cos(a) * size, y + Math.sin(a) * size, size * 0.7, petal);
  }
  disc(ctx, x, y, size * 0.55, center);
  if (size >= 3) disc(ctx, x, y, size * 0.2, C.yellow);
}

// Uap kopi yang naik dan memudar.
export function steam(ctx, x, y, now) {
  for (let i = 0; i < 3; i++) {
    const p = (now / 900 + i / 3) % 1;
    const px = x + Math.round(Math.sin(p * 6 + i * 2) * 1.5);
    const py = y - Math.round(p * 9);
    ctx.fillStyle = `rgba(255,246,240,${(1 - p) * 0.9})`;
    ctx.fillRect(px, py, 1, 1);
  }
}
