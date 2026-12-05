// Palet "Psychedelic Pop" — 5 warna utama + turunan untuk bayangan/sorotan.
export const C = {
  pink: '#E754A1',
  orange: '#FF8C42',
  yellow: '#F6D743',
  purple: '#8E44AD',
  green: '#4CAF50',

  pinkDark: '#B8357C',
  pinkLight: '#F27BB6',
  orangeDark: '#D9692A',
  yellowDark: '#C9A92E',
  purpleDark: '#5E2775',
  purpleLight: '#A55BC4',
  greenDark: '#357A38',
  greenLight: '#6CCB70',

  cream: '#F8D9CF',      // dinding (krem-pink seperti latar palet)
  creamLight: '#FCE9E2',
  plum: '#2B1A2E',       // garis luar & teks gelap
  white: '#FFF6F0',
  skin: '#F2C09B',
  skinShade: '#D99A73',
  hair: '#3B1F2B',
  blush: '#FF9EC6',
  steel: '#CFC6DD',
  steelLight: '#E6DFF0',
  steelDark: '#9A8FB0',
};

// Urutan pita gelombang psikedelik.
export const WAVES = [C.pink, C.orange, C.yellow, C.green, C.purple];

// Warna langit di jendela per jam: [jam, atas, bawah, tingkat gelap 0..1]
const SKY = [
  [0, '#2B1446', '#5E2775', 1],
  [5, '#2B1446', '#5E2775', 1],
  [6.5, '#8E44AD', '#FF8C42', 0.5],
  [8, '#F7A8CF', '#FCE38A', 0],
  [16, '#F7A8CF', '#FCE38A', 0],
  [18, '#E754A1', '#FF8C42', 0.4],
  [19.5, '#2B1446', '#5E2775', 1],
  [24, '#2B1446', '#5E2775', 1],
];

export function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function mixRgb(a, b, t) {
  return a.map((v, i) => Math.round(v + (b[i] - v) * t));
}

export const css = ([r, g, b]) => `rgb(${r},${g},${b})`;

export function skyAt(hour) {
  let i = 0;
  while (i < SKY.length - 2 && hour >= SKY[i + 1][0]) i++;
  const [h0, top0, bot0, d0] = SKY[i];
  const [h1, top1, bot1, d1] = SKY[i + 1];
  const t = Math.min(1, Math.max(0, (hour - h0) / (h1 - h0)));
  return {
    top: mixRgb(hexToRgb(top0), hexToRgb(top1), t),
    bottom: mixRgb(hexToRgb(bot0), hexToRgb(bot1), t),
    dark: d0 + (d1 - d0) * t,
  };
}
