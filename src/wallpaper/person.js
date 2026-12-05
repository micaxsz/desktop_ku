// Teman belajar pixel art: duduk di meja menghadap kita, ngetik di laptop.
// Mode: 'focus' (kerja terus), 'break' (rehat), 'idle' (campuran, sebelum ada pomodoro).
import { C } from '../palette.js';
import { rect, outlined, steam } from './draw.js';

const PLANS = {
  focus: [['type', 30000, 60000]],
  break: [['sip', 4000, 7000], ['stretch', 3000, 5000], ['relax', 5000, 9000]],
  idle: [['type', 20000, 40000], ['type', 20000, 40000], ['sip', 4000, 6000], ['stretch', 3000, 4500]],
};

export const STATUS = {
  type: 'Lagi fokus ngerjain tugas...',
  sip: 'Rehat sebentar, minum kopi dulu.',
  stretch: 'Peregangan biar badan segar!',
  relax: 'Santai sejenak, tarik napas...',
};

export function createPerson() {
  let mode = 'idle';
  let action = 'type';
  let actionUntil = 0;
  let nextBlink = 0;
  let blinkUntil = 0;

  function pick(now) {
    const plan = PLANS[mode];
    const [name, min, max] = plan[Math.floor(Math.random() * plan.length)];
    action = name;
    actionUntil = now + min + Math.random() * (max - min);
  }

  function update(now) {
    if (now >= actionUntil) pick(now);
    if (now >= nextBlink) {
      blinkUntil = now + 140;
      nextBlink = now + 2500 + Math.random() * 3500;
    }
  }

  // Kursi, badan, lengan, kepala — digambar SEBELUM meja (meja menutupi badan bawah).
  function drawBehind(ctx, L, now, dark) {
    const { cx, deskY } = L;
    const r = rect(ctx);
    const box = outlined(ctx);
    const beat = Math.floor(now / 170) % 2;
    const bob = action === 'type' ? beat : action === 'relax' ? Math.floor(now / 1200) % 2 : 0;
    const top = deskY - 30 + bob; // ubun-ubun kepala
    const sy = deskY - 18 + bob;  // garis bahu

    // Kursi hijau
    box(cx - 11, deskY - 27, 22, 27, C.green);
    r(cx - 10, deskY - 27, 20, 2, C.greenLight);

    // Lengan (selain pose minum yang digambar paling akhir)
    if (action === 'stretch') {
      box(cx - 13, top - 7, 4, 21, C.pink);
      box(cx + 9, top - 7, 4, 21, C.pink);
      box(cx - 13, top - 10, 4, 3, C.skin);
      box(cx + 9, top - 10, 4, 3, C.skin);
    } else {
      const lift = action === 'type' ? beat : 0;
      box(cx - 12, sy + 2 + lift, 4, action === 'relax' ? 16 : 12, C.pink);
      if (action !== 'sip') box(cx + 8, sy + 3 - lift, 4, action === 'relax' ? 15 : 12, C.pink);
    }

    // Badan: hoodie pink
    box(cx - 8, sy, 16, deskY - sy, C.pink);
    r(cx - 5, sy, 10, 1, C.pinkDark);
    r(cx - 2, sy + 1, 1, 3, C.white);
    r(cx + 1, sy + 1, 1, 3, C.white);
    r(cx - 1, top + 11, 2, sy - (top + 11), C.skinShade); // leher

    // Kepala
    box(cx - 3, top - 4, 6, 3, C.hair);  // cepol rambut
    box(cx - 7, top - 1, 14, 12, C.hair);
    r(cx - 5, top + 3, 10, 8, C.skin);   // wajah
    r(cx - 5, top + 3, 10, 1, C.hair);   // poni
    r(cx - 5, top + 4, 2, 1, C.hair);
    r(cx + 3, top + 4, 2, 1, C.hair);
    r(cx - 5, top + 10, 10, 1, C.skinShade);

    // Headphone ungu
    r(cx - 7, top - 2, 14, 1, C.purple);
    box(cx - 9, top + 4, 2, 5, C.purple);
    box(cx + 7, top + 4, 2, 5, C.purple);

    // Cahaya layar laptop di wajah saat malam
    if (dark > 0 && action === 'type') {
      ctx.fillStyle = `rgba(200,230,255,${0.25 * dark})`;
      ctx.fillRect(cx - 5, top + 5, 10, 6);
    }

    // Mata
    const blinking = now < blinkUntil;
    if (action === 'stretch') {
      for (const ex of [cx - 4, cx + 1]) {
        r(ex, top + 7, 1, 1, C.plum);
        r(ex + 1, top + 6, 1, 1, C.plum);
        r(ex + 2, top + 7, 1, 1, C.plum);
      }
    } else if (blinking || action === 'type' || action === 'sip') {
      r(cx - 3, top + 7, 2, 1, C.plum); // menunduk ke layar / berkedip
      r(cx + 1, top + 7, 2, 1, C.plum);
    } else {
      r(cx - 3, top + 6, 1, 2, C.plum);
      r(cx + 2, top + 6, 1, 2, C.plum);
    }

    // Pipi merona
    r(cx - 4, top + 8, 1, 1, C.blush);
    r(cx + 3, top + 8, 1, 1, C.blush);

    // Mulut
    if (action === 'stretch') {
      r(cx - 1, top + 8, 2, 2, C.plum);
    } else if (action === 'relax') {
      r(cx - 2, top + 8, 1, 1, C.plum);
      r(cx - 1, top + 9, 2, 1, C.plum);
      r(cx + 1, top + 8, 1, 1, C.plum);
    } else {
      r(cx - 1, top + 9, 2, 1, C.skinShade);
    }

    // Pose minum: lengan kanan mengangkat mug ke mulut
    if (action === 'sip') {
      box(cx + 5, top + 9, 4, 11, C.pink);
      box(cx, top + 7, 5, 5, C.yellow);
      r(cx, top + 7, 5, 1, C.yellowDark);
      box(cx + 4, top + 8, 2, 3, C.skin);
      steam(ctx, cx + 2, top + 5, now);
    }
  }

  // Barang di atas meja milik si orang — digambar SETELAH meja.
  function drawFront(ctx, L, now) {
    const { cx, deskY } = L;
    const r = rect(ctx);
    const box = outlined(ctx);

    // Laptop (tutupnya menghadap kita) + stiker bunga
    box(cx - 10, deskY - 14, 20, 13, C.steel);
    r(cx - 10, deskY - 14, 20, 1, C.steelLight);
    r(cx - 3, deskY - 10, 6, 6, C.pink);
    r(cx - 2, deskY - 9, 4, 4, C.orange);
    r(cx - 1, deskY - 8, 2, 2, C.yellow);
    box(cx - 12, deskY - 1, 24, 1, C.steelDark);

    // Percikan kecil saat mengetik
    if (action === 'type') {
      const f = Math.floor(now / 120) % 4;
      r(cx - 13 - (f % 2), deskY - 4 - f, 1, 1, C.yellow);
      r(cx + 12 + ((f + 1) % 2), deskY - 3 - ((f + 2) % 4), 1, 1, C.pinkLight);
    }

    // Mug kopi di meja (kalau tidak sedang diminum)
    if (action !== 'sip') {
      box(cx + 15, deskY - 6, 5, 6, C.yellow);
      r(cx + 15, deskY - 6, 5, 1, C.yellowDark);
      r(cx + 21, deskY - 5, 1, 3, C.plum);
      steam(ctx, cx + 17, deskY - 8, now);
    }
  }

  return {
    update,
    drawBehind,
    drawFront,
    setMode(m) {
      if (PLANS[m]) {
        mode = m;
        actionUntil = 0;
      }
    },
    get mode() { return mode; },
    get action() { return action; },
  };
}
