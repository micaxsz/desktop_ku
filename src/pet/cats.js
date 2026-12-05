// Data kucing-kucingku. Label jendela Tauri = "pet-<id>" (lihat tauri.conf.json).
import { C } from '../palette.js';

const CREAM = {
  k: C.plum,     // garis luar
  o: '#F3DDB8',  // bulu krem
  s: '#DDBD8C',  // belang krem tua
  w: C.white,    // dada & moncong
  p: C.pink,     // hidung & telinga dalam
  e: C.plum,     // mata
};

const ORANGE = {
  ...CREAM,
  o: C.orange,     // bulu oranye
  s: C.orangeDark, // belang oranye tua
};

export const CATS = {
  spacy: {
    name: 'SPACY',
    palette: { ...ORANGE, c: C.purple, t: C.yellow }, // kalung ungu, liontin bintang kuning
    startAt: 0.4, // posisi awal (bagian dari lebar layar)
    startDir: 1,
  },
  kitty: {
    name: 'KITTY',
    palette: { ...CREAM, c: C.pink, t: C.yellow }, // kalung pink, lonceng kuning
    startAt: 0.7,
    startDir: -1,
  },
};
