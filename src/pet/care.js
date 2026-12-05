// Status perawatan kucing: Kenyang, Senang, Energi (0..100).
// Disimpan di localStorage supaya tetap ada walau aplikasi ditutup.
const OLD_KEY = 'desktopku.cat.v1'; // dipakai saat masih satu kucing → diwariskan ke Spacy
const keyFor = (id) => `${OLD_KEY}.${id}`;

// Perubahan per menit.
const RATE = {
  kenyang: -0.33,     // habis dari 100 ke 0 dalam ±5 jam
  senang: -0.25,      // ±6,5 jam
  energiAwake: -0.2,  // berkurang pelan saat bangun
  energiSleep: 2,     // pulih cepat saat tidur
};
const MAX_OFFLINE_MIN = 240; // saat aplikasi mati, hitung maksimal 4 jam saja

const clamp = (v) => Math.max(0, Math.min(100, v));

export function loadCare(id) {
  let s = null;
  try {
    s = JSON.parse(localStorage.getItem(keyFor(id)) ?? (id === 'spacy' ? localStorage.getItem(OLD_KEY) : null));
  } catch {
    s = null;
  }
  s ??= { kenyang: 80, senang: 80, energi: 80, t: Date.now() };

  // Waktu saat aplikasi mati: lapar & bosan bertambah, tapi energi pulih (dianggap tidur).
  const mins = Math.min(Math.max(0, (Date.now() - s.t) / 60000), MAX_OFFLINE_MIN);
  s.kenyang = clamp(s.kenyang + RATE.kenyang * mins);
  s.senang = clamp(s.senang + RATE.senang * mins);
  s.energi = clamp(s.energi + RATE.energiSleep * mins);
  s.t = Date.now();
  s.id = id;
  return s;
}

export function saveCare(s) {
  s.t = Date.now();
  localStorage.setItem(keyFor(s.id), JSON.stringify(s));
}

export function tickCare(s, ms, sleeping) {
  const mins = ms / 60000;
  s.kenyang = clamp(s.kenyang + RATE.kenyang * mins);
  s.senang = clamp(s.senang + RATE.senang * mins);
  s.energi = clamp(s.energi + (sleeping ? RATE.energiSleep : RATE.energiAwake) * mins);
}

export function bump(s, key, amount) {
  s[key] = clamp(s[key] + amount);
}
