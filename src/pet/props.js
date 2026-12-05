// Properti pixel art untuk merawat kucing: mangkuk makanan, bola benang, hati.
import { C } from '../palette.js';

function painter(ctx, x, y, s) {
  return (px, py, w, h, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x + px * s), Math.round(y + py * s), w * s, h * s);
  };
}

const BOWL_PX = 3;                // 1 pixel mangkuk = 3 px layar
export const BOWL_W = 10 * BOWL_PX; // lebar mangkuk (px)
export const BOWL_H = 4 * BOWL_PX;

// x,y = pojok kiri-atas badan mangkuk. food: 0..1 sisa makanan.
export function drawBowl(ctx, x, y, food) {
  const r = painter(ctx, x, y, BOWL_PX);
  // Makanan (butiran ikan) di atas bibir mangkuk
  const bits = [
    [2, -1, C.orange], [4, -1, C.pink], [6, -1, C.orange],
    [3, -2, C.orangeDark], [5, -2, C.orange], [4, -3, C.pink],
  ];
  bits.slice(0, Math.ceil(food * bits.length)).forEach(([bx, by, c]) => r(bx, by, 2, 1, c));

  // Badan mangkuk ungu (trapesium)
  r(0, 0, 10, 2, C.plum);
  r(1, 2, 8, 1, C.plum);
  r(2, 3, 6, 1, C.plum);
  r(1, 0, 8, 1, C.purpleLight);
  r(1, 1, 8, 1, C.purple);
  r(2, 2, 6, 1, C.purple);
  r(4, 1, 2, 1, C.yellow); // gambar ikan kecil
}

export const BALL_R = 6;

// Bola benang pink. rot = berapa jauh bola sudah menggelinding (untuk garis benang).
export function drawBall(ctx, cx, cy, rot) {
  const R = BALL_R;
  for (let dy = -R; dy <= R; dy++) {
    const span = Math.floor(Math.sqrt(R * R - dy * dy + R * 0.6));
    ctx.fillStyle = C.plum;
    ctx.fillRect(Math.round(cx - span - 1), Math.round(cy + dy), span * 2 + 2, 1);
    ctx.fillStyle = C.pink;
    ctx.fillRect(Math.round(cx - span), Math.round(cy + dy), span * 2, 1);
  }
  // Garis benang yang berpindah saat bola menggelinding
  ctx.fillStyle = C.pinkDark;
  for (let i = 0; i < 3; i++) {
    const off = ((((rot * 0.6 + i * 5) % 14) + 14) % 14) - 7;
    const h = Math.floor(Math.sqrt(Math.max(0, R * R - off * off))) - 1;
    if (h > 0) ctx.fillRect(Math.round(cx + off), Math.round(cy - h), 1, h * 2);
  }
  ctx.fillStyle = C.pinkLight;
  ctx.fillRect(Math.round(cx - 3), Math.round(cy - 4), 2, 2);
}

const HEART = ['.pp.pp.', 'ppppppp', 'ppppppp', '.ppppp.', '..ppp..', '...p...'];

export function drawHeart(ctx, x, y, alpha = 1) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = C.pink;
  HEART.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) if (row[i] === 'p') ctx.fillRect(Math.round(x + i * 2), Math.round(y + j * 2), 2, 2);
  });
  ctx.globalAlpha = 1;
}
