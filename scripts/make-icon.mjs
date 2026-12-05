// Menggambar ikon kepala kucing pixel art → src-tauri/app-icon.png
// Setelah itu `tauri icon` mengubahnya menjadi semua ukuran ikon yang dibutuhkan.
import fs from 'node:fs';
import zlib from 'node:zlib';

const PAL = {
  k: [43, 29, 20],    // garis luar
  o: [244, 166, 64],  // bulu oranye
  w: [255, 244, 224], // moncong putih
  p: [255, 123, 156], // hidung & telinga dalam
  e: [26, 26, 46],    // mata
  b: [59, 42, 90],    // latar ungu
};

const CAT = [
  '................',
  '.kk..........kk.',
  '.kok........kok.',
  '.kopk......kpok.',
  '.koookkkkkkoook.',
  '.kooooooooooook.',
  'kooooooooooooook',
  'kooeeooooooeeook',
  'kooeeooooooeeook',
  'kooooowppwoooook',
  'kooooowwwwoooook',
  '.kooooowwoooook.',
  '..kkooooooookk..',
  '....kkkkkkkk....',
  '................',
  '................',
];

const GRID = 20;  // 16x16 kucing + bingkai latar
const SCALE = 52; // 20 * 52 = 1040 px
const SIZE = GRID * SCALE;
const OFFSET = { x: 2, y: 3 };

function cellColor(gx, gy) {
  const cx = gx - OFFSET.x;
  const cy = gy - OFFSET.y;
  const ch = CAT[cy]?.[cx];
  if (ch && PAL[ch]) return [...PAL[ch], 255];
  // Latar kotak dengan sudut "membulat" ala pixel.
  const edge = Math.min(gx, gy, GRID - 1 - gx, GRID - 1 - gy);
  const corner = Math.min(gx, GRID - 1 - gx) + Math.min(gy, GRID - 1 - gy);
  if (edge < 0 || corner < 2) return [0, 0, 0, 0];
  return [...PAL.b, 255];
}

const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE);
for (let y = 0; y < SIZE; y++) {
  const row = y * (SIZE * 4 + 1);
  raw[row] = 0; // filter: none
  for (let x = 0; x < SIZE; x++) {
    const [r, g, b, a] = cellColor(Math.floor(x / SCALE), Math.floor(y / SCALE));
    raw.set([r, g, b, a], row + 1 + x * 4);
  }
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(body));
  return Buffer.concat([len, body, crc]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);

fs.mkdirSync('src-tauri', { recursive: true });
fs.writeFileSync('src-tauri/app-icon.png', png);
console.log(`Ikon dibuat: src-tauri/app-icon.png (${SIZE}x${SIZE})`);
