// Sprite kucing pixel original (16x12, menghadap kanan).
// Huruf = warna dari palet kucing: k garis, o bulu, s belang, w putih, p pink, e mata,
// c kalung, t liontin/lonceng.

const BODY = [
  '.........k....k.',
  '........kpk..kpk',
  '........kooooook',
  'k.......koeooeok',
  '.k......koeooeok',
  '..k.....kowppwok',
  '..kkkkkcccowwook',
  '..koosoosctowwok',
  '..kooooooooowwok',
  '...kkkkkkkkkkkk.',
];

// Ekor tegak (dipakai bergantian saat diam, kesannya ekor bergoyang).
const TAIL_UP = { 2: '.k......kooooook', 3: '..k.....koeooeok', 4: '..k.....koeooeok' };

const LEGS = {
  a: ['..ok..ok..ok..ok', '..kk..kk..kk..kk'], // kaki terbuka
  b: ['....okok....okok', '....kkkk....kkkk'], // kaki rapat
  stand: ['...ok......okok.', '...kk......kkkk.'],
  none: ['................', '................'],
};

const withRows = (rows, patch) => rows.map((r, i) => patch[i] ?? r);
// Mata terpejam: baris atas mata jadi bulu, baris bawah jadi garis.
const closeEyes = (rows) =>
  rows.map((r, i) => (i === 3 ? r.replace(/e/g, 'o') : i === 4 ? r.replace(/e/g, 'k') : r));

export const FRAMES = {
  walk: [[...BODY, ...LEGS.a], [...BODY, ...LEGS.b]],
  idle: [[...BODY, ...LEGS.stand], [...withRows(BODY, TAIL_UP), ...LEGS.stand]],
  blink: [...closeEyes(BODY), ...LEGS.stand],
  sleep: [...closeEyes(BODY), ...LEGS.none],
  jump: [...withRows(BODY, TAIL_UP), ...LEGS.b],
};

export const SPRITE_W = 16;
export const SPRITE_H = 12;

export function drawCat(ctx, rows, { palette, scale = 4, flip = false, ox = 0, oy = 0 }) {
  const x0 = Math.round(ox);
  const y0 = Math.round(oy);
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const color = palette[row[x]];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(x0 + (flip ? SPRITE_W - 1 - x : x) * scale, y0 + y * scale, scale, scale);
    }
  });
}
