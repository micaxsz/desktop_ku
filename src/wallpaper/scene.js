// Pemandangan kamar pixel art bergaya Psychedelic Pop.
// Digambar di canvas resolusi rendah (lebar 320 px) lalu diperbesar tajam via CSS.
import { C, WAVES, hexToRgb, mixRgb, css, skyAt } from '../palette.js';
import { rect, outlined, disc, flower } from './draw.js';
import { createPerson } from './person.js';

const BASE_W = 320;
const WAVE_RGB = WAVES.map(hexToRgb);

// Angka acak tetap (biar bintang tidak lompat-lompat tiap frame).
const seeded = (n) => {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
};
const STARS = Array.from({ length: 16 }, (_, i) => ({ x: seeded(i + 1), y: seeded(i + 50), p: seeded(i + 99) * 6 }));

export function createScene(canvas) {
  const ctx = canvas.getContext('2d');
  const bg = document.createElement('canvas');
  const bgx = bg.getContext('2d');
  const person = createPerson();
  let W = BASE_W;
  let H = 180;
  let L = null;

  function resize() {
    W = BASE_W;
    H = Math.max(150, Math.round((W * innerHeight) / innerWidth));
    canvas.width = bg.width = W;
    canvas.height = bg.height = H;
    const deskY = H - 52;
    const floorY = H - 16;
    const shelf = { x: 8, y: 54, w: 150, h: floorY - 54 };
    L = { cx: Math.round(W * 0.76), deskY, floorY, shelf, slots: layoutSlots(shelf) };
    paintBackground();
  }

  // Rak 2x2 di kiri: tiap kotak nanti diisi widget.
  function layoutSlots(s) {
    const pad = 4;
    const sw = Math.floor((s.w - pad * 3) / 2);
    const sh = Math.floor((s.h - pad * 3 - 3) / 2);
    const at = (col, row) => ({ x: s.x + pad + col * (sw + pad), y: s.y + pad + row * (sh + pad), w: sw, h: sh });
    return [
      { id: 'todo', label: 'TO-DO LIST', color: C.pink, ...at(0, 0) },
      { id: 'calendar', label: 'KALENDER', color: C.green, ...at(1, 0) },
      { id: 'notes', label: 'CATATAN', color: C.yellow, ...at(0, 1) },
      { id: 'pomodoro', label: 'POMODORO', color: C.purple, ...at(1, 1) },
    ];
  }

  function paintShelf() {
    const r = rect(bgx);
    const box = outlined(bgx);
    const { x, y, w, h } = L.shelf;

    r(x + 3, y + 3, w, h - 3, 'rgba(43,26,46,0.18)'); // bayangan di dinding
    box(x, y, w, h, C.orange);
    r(x, y, w, 1, '#FFB37A');
    r(x, y + h - 3, w, 3, C.orangeDark); // alas rak

    for (const s of L.slots) {
      r(s.x - 1, s.y - 1, s.w + 2, s.h + 2, C.orangeDark);
      r(s.x, s.y, s.w, s.h, C.creamLight);
      r(s.x, s.y, s.w, 2, '#EBC9BE'); // bayangan papan atas
      // Garis putus-putus = "tempat widget"
      for (let i = s.x + 3; i < s.x + s.w - 3; i += 3) {
        r(i, s.y + 4, 1, 1, s.color);
        r(i, s.y + s.h - 4, 1, 1, s.color);
      }
      for (let j = s.y + 4; j < s.y + s.h - 3; j += 3) {
        r(s.x + 3, j, 1, 1, s.color);
        r(s.x + s.w - 4, j, 1, 1, s.color);
      }
    }

    // Hiasan di atas rak (di sisi kanan, supaya tidak menabrak teks kutipan)
    box(x + w - 34, y - 6, 4, 6, C.purple);
    box(x + w - 29, y - 7, 4, 7, C.green);
    box(x + w - 24, y - 5, 3, 5, C.pink);
    box(x + w - 14, y - 4, 7, 4, C.pink);
    r(x + w - 15, y - 5, 9, 1, C.pinkDark);
    flower(bgx, x + w - 11, y - 8, 2, C.yellow, C.orange);
  }

  // Gelombang pelangi melengkung dari sudut (bagian statis, dihitung sekali).
  function paintArcs(img, ox, oy, rMin, band) {
    const { data } = img;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const dx = x - ox;
        const dy = y - oy;
        const d = Math.hypot(dx, dy) + Math.sin(Math.atan2(dy, dx) * 10) * 1.2;
        const k = d - rMin;
        if (k < 0 || k >= band * WAVES.length || k % band < 1.2) continue;
        const [r, g, b] = WAVE_RGB[Math.floor(k / band)];
        const i = (y * W + x) * 4;
        data[i] = r;
        data[i + 1] = g;
        data[i + 2] = b;
        data[i + 3] = 255;
      }
    }
  }

  function paintBackground() {
    const r = rect(bgx);
    const box = outlined(bgx);
    const { cx, deskY, floorY } = L;

    // Dinding krem-pink bertitik
    r(0, 0, W, H, C.cream);
    for (let y = 2; y < floorY; y += 8) {
      for (let x = (y / 8) % 2 ? 6 : 2; x < W; x += 8) r(x, y, 1, 1, C.creamLight);
    }

    const img = bgx.getImageData(0, 0, W, H);
    paintArcs(img, W + 8, -8, 34, 7);
    bgx.putImageData(img, 0, 0);

    // Lantai kotak-kotak
    for (let y = floorY; y < H; y += 4) {
      for (let x = 0; x < W; x += 8) {
        r(x, y, 8, 4, (x / 8 + (y - floorY) / 4) % 2 ? '#F4B6B0' : C.creamLight);
      }
    }
    r(0, floorY - 2, W, 2, C.pinkDark);

    paintShelf();

    // Poster bunga di dinding (kanan jendela)
    const px = cx + 30;
    const py = deskY - 74;
    box(px, py, 30, 40, C.creamLight);
    r(px + 2, py + 2, 26, 22, C.pink);
    flower(bgx, px + 15, py + 13, 5, C.yellow, C.orange);
    r(px + 4, py + 27, 22, 2, C.purple);
    r(px + 4, py + 31, 16, 2, C.orange);
    r(px + 4, py + 35, 19, 2, C.green);
    r(px + 12, py - 2, 6, 3, 'rgba(246,215,67,0.85)'); // selotip
  }

  function drawWindow(now, hour, sky) {
    const r = rect(ctx);
    const box = outlined(ctx);
    const { cx, deskY } = L;
    const wx = cx - 40;
    const wy = deskY - 86;
    const ww = 48;
    const wh = 40;

    // Langit bergradasi bertingkat
    const bands = 8;
    for (let i = 0; i < bands; i++) {
      r(wx, wy + Math.floor((i * wh) / bands), ww, Math.ceil(wh / bands) + 1, css(mixRgb(sky.top, sky.bottom, i / (bands - 1))));
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(wx, wy, ww, wh);
    ctx.clip();

    if (sky.dark > 0.3) {
      for (const s of STARS) {
        if (Math.sin(now / 600 + s.p) > -0.2) r(wx + s.x * ww, wy + s.y * wh * 0.7, 1, 1, C.yellow);
      }
    }

    if (hour >= 6 && hour <= 18) {
      const t = (hour - 6) / 12;
      disc(ctx, wx + 5 + t * (ww - 10), wy + wh - 6 - Math.sin(Math.PI * t) * (wh - 14), 4, C.yellow);
    } else {
      const t = ((hour + 6) % 24) / 12;
      const mx = wx + 5 + t * (ww - 10);
      const my = wy + wh - 6 - Math.sin(Math.PI * t) * (wh - 14);
      disc(ctx, mx, my, 4, C.creamLight);
      r(mx - 1, my - 1, 2, 2, C.steel);
      r(mx + 1, my + 1, 1, 1, C.steel);
    }

    // Awan melintas pelan
    const cxl = wx - 12 + ((now / 350) % (ww + 24));
    const cloud = sky.dark > 0.5 ? 'rgba(165,91,196,0.8)' : 'rgba(255,246,240,0.95)';
    disc(ctx, cxl, wy + 12, 3, cloud);
    disc(ctx, cxl + 4, wy + 10, 4, cloud);
    disc(ctx, cxl + 8, wy + 12, 3, cloud);
    ctx.restore();

    // Kusen & tirai
    ctx.fillStyle = C.plum;
    ctx.fillRect(wx - 3, wy - 3, ww + 6, 3);
    ctx.fillRect(wx - 3, wy + wh, ww + 6, 3);
    ctx.fillRect(wx - 3, wy, 3, wh);
    ctx.fillRect(wx + ww, wy, 3, wh);
    r(wx - 2, wy - 2, ww + 4, 1, C.white);
    r(wx - 2, wy + wh + 1, ww + 4, 1, C.white);
    r(wx + ww / 2 - 1, wy, 2, wh, C.white);
    r(wx, wy + wh / 2 - 1, ww, 2, C.white);
    box(wx - 5, wy + wh + 3, ww + 10, 3, C.purple);

    r(wx - 10, wy - 7, ww + 20, 2, C.plum);
    r(wx - 12, wy - 8, 3, 4, C.orange);
    r(wx + ww + 9, wy - 8, 3, 4, C.orange);
    for (const side of [wx - 9, wx + ww + 2]) {
      box(side, wy - 5, 7, wh + 8, C.pink);
      r(side + 2, wy - 5, 1, wh + 8, C.pinkDark);
      r(side + 5, wy - 5, 1, wh + 8, C.pinkLight);
      r(side, wy + wh / 2, 7, 2, C.orange);
    }
  }

  function drawDesk(now) {
    const r = rect(ctx);
    const box = outlined(ctx);
    const { cx, deskY, floorY } = L;

    // Meja ungu
    box(cx - 64, deskY, 128, 5, C.purple);
    r(cx - 64, deskY, 128, 1, C.purpleLight);
    box(cx - 62, deskY + 6, 8, floorY - deskY - 6, C.purpleDark);
    box(cx + 54, deskY + 6, 8, floorY - deskY - 6, C.purpleDark);
    box(cx - 50, deskY + 6, 40, 10, C.purpleDark);
    r(cx - 32, deskY + 10, 4, 2, C.yellow);

    // Lampu meja oranye
    box(cx - 52, deskY - 3, 10, 3, C.orange);
    r(cx - 48, deskY - 22, 2, 19, C.plum);
    box(cx - 55, deskY - 28, 14, 6, C.orange);
    r(cx - 55, deskY - 28, 14, 1, '#FFB37A');
    r(cx - 52, deskY - 21, 8, 1, C.yellow);

    // Tumpukan buku
    box(cx + 26, deskY - 3, 16, 3, C.green);
    box(cx + 27, deskY - 7, 14, 3, C.orange);
    box(cx + 25, deskY - 11, 15, 3, C.pink);
    r(cx + 30, deskY - 10, 6, 1, C.white);

    // Tanaman dalam pot (daunnya bergoyang pelan)
    const sway = Math.round(Math.sin(now / 1400));
    box(cx + 46, deskY - 8, 9, 8, C.orange);
    r(cx + 45, deskY - 9, 11, 2, C.orangeDark);
    box(cx + 44 + sway, deskY - 17, 4, 8, C.green);
    box(cx + 49 + sway, deskY - 21, 4, 12, C.green);
    box(cx + 53 + sway, deskY - 16, 4, 7, C.green);
    r(cx + 50 + sway, deskY - 20, 1, 9, C.greenLight);
    flower(ctx, cx + 51 + sway, deskY - 23, 2, C.pink, C.yellow);
  }

  function drawNight(dark) {
    if (dark <= 0) return;
    const { cx, deskY } = L;
    ctx.fillStyle = `rgba(43,20,70,${0.42 * dark})`;
    ctx.fillRect(0, 0, W, H);

    // Sorot lampu meja
    ctx.fillStyle = `rgba(246,215,67,${0.22 * dark})`;
    ctx.beginPath();
    ctx.moveTo(cx - 54, deskY - 22);
    ctx.lineTo(cx - 42, deskY - 22);
    ctx.lineTo(cx - 20, deskY);
    ctx.lineTo(cx - 76, deskY);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = C.yellow;
    ctx.fillRect(cx - 52, deskY - 22, 8, 2);
  }

  function frame(date) {
    if (!L) resize();
    const now = performance.now();
    const hour = date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;
    const sky = skyAt(hour);

    person.update(now);
    ctx.drawImage(bg, 0, 0);
    drawWindow(now, hour, sky);
    person.drawBehind(ctx, L, now, sky.dark);
    drawDesk(now);
    person.drawFront(ctx, L, now);
    drawNight(sky.dark);
  }

  return {
    resize,
    frame,
    person,
    // Ukuran canvas (pixel logis) dan kotak-kotak rak, untuk menaruh label/widget di atasnya.
    get size() { return { w: W, h: H }; },
    get slots() { return L ? L.slots : []; },
  };
}
