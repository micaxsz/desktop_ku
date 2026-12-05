// Merakit wallpaper: canvas pemandangan + HUD (jam, tanggal, status, kutipan).
import { emit, listen } from '@tauri-apps/api/event';
import { createScene } from './scene.js';
import { STATUS } from './person.js';

const inTauri = '__TAURI_INTERNALS__' in window;

const QUOTES = [
  'Sedikit demi sedikit, lama-lama menjadi bukit.',
  'Selesaikan satu hal dulu. Satu saja.',
  'Progres kecil tetap progres.',
  'Kerjakan sekarang, santai kemudian.',
  'Kamu nggak sendirian, aku juga lagi ngerjain.',
  'Mulai aja dulu, semangatnya nyusul.',
  'Jangan lupa minum air putih ya.',
  'Capek boleh, menyerah jangan.',
];

const MODE_LABEL = { idle: 'Mode bebas', focus: 'Mode fokus', break: 'Mode istirahat' };

function greeting(h) {
  if (h < 11) return 'Selamat pagi';
  if (h < 15) return 'Selamat siang';
  if (h < 18) return 'Selamat sore';
  return 'Selamat malam';
}

export function mountWallpaper(root) {
  root.innerHTML = `
    <canvas class="scene"></canvas>
    <div class="slots"></div>
    <div class="hud">
      <div class="clock"><span class="hh">00</span><span class="colon">:</span><span class="mm">00</span></div>
      <div class="date"></div>
      <div class="status"><span class="dot"></span><span class="status-text"></span></div>
      <div class="quote"></div>
    </div>
    <div class="toast"></div>
  `;

  const $ = (s) => root.querySelector(s);
  const scene = createScene($('.scene'));
  let hourOffset = 0; // hanya untuk pratinjau (tombol panah)
  let quoteIdx = Math.floor(Math.random() * QUOTES.length);
  let toastTimer = 0;

  function fitHud() {
    // Satuan pixel = ukuran 1 pixel canvas di layar, supaya teks ikut skala pixel art.
    const px = Math.max(2, Math.round(innerWidth / 320));
    root.style.setProperty('--px', `${px}px`);
    scene.resize();
    placeSlots();
  }

  // Label kotak rak, diposisikan mengikuti skala canvas.
  function placeSlots() {
    const { w, h } = scene.size;
    const sx = innerWidth / w;
    const sy = innerHeight / h;
    $('.slots').innerHTML = scene.slots
      .map(
        (s) => `
        <div class="slot" data-id="${s.id}" style="left:${s.x * sx}px;top:${s.y * sy}px;width:${s.w * sx}px;height:${s.h * sy}px;--slot:${s.color};--slot-ink:${s.color === '#8E44AD' ? '#FFF6F0' : '#2B1A2E'}">
          <span class="slot-label">${s.label}</span>
          <span class="slot-hint">segera hadir</span>
        </div>`,
      )
      .join('');
    announceSlots();
  }

  // Beri tahu widget posisi kotak rak dalam pixel layar fisik.
  // Wallpaper menutupi layar utama, yang pojok kiri-atasnya selalu (0,0).
  function announceSlots() {
    if (!inTauri) return;
    const { w, h } = scene.size;
    const kx = (innerWidth / w) * devicePixelRatio;
    const ky = (innerHeight / h) * devicePixelRatio;
    const rects = {};
    for (const s of scene.slots) {
      rects[s.id] = {
        x: Math.round(s.x * kx),
        y: Math.round(s.y * ky),
        w: Math.round(s.w * kx),
        h: Math.round(s.h * ky),
      };
    }
    emit('wallpaper-slots', rects);
  }
  if (inTauri) listen('wallpaper-slots-request', announceSlots);

  addEventListener('resize', fitHud);
  fitHud();

  function toast(text) {
    const el = $('.toast');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 1500);
  }

  function updateHud(date) {
    const h = date.getHours();
    $('.hh').textContent = String(h).padStart(2, '0');
    $('.mm').textContent = String(date.getMinutes()).padStart(2, '0');
    $('.colon').style.visibility = date.getSeconds() % 2 ? 'hidden' : 'visible';
    const tanggal = date.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    $('.date').textContent = `${greeting(h)}! ${tanggal}`;
    $('.status-text').textContent = pomoPrefix() + STATUS[scene.person.action];
    $('.quote').textContent = `"${QUOTES[quoteIdx]}"`;
  }

  setInterval(() => (quoteIdx = (quoteIdx + 1) % QUOTES.length), 60_000);

  // ---- Sinkron dengan Pomodoro: si orang ikut fokus / istirahat ----
  let pomo = null;
  const POMO_LABEL = { focus: 'FOKUS', short: 'ISTIRAHAT', long: 'ISTIRAHAT' };

  function pomoPrefix() {
    if (!pomo?.running) return '';
    const s = Math.max(0, Math.ceil((pomo.endAt - Date.now()) / 1000));
    const mmss = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    return `${POMO_LABEL[pomo.mode]} ${mmss} - `;
  }

  if (inTauri) {
    listen('pomodoro-state', ({ payload }) => {
      pomo = payload;
      const mode = !payload.running ? 'idle' : payload.mode === 'focus' ? 'focus' : 'break';
      if (scene.person.mode !== mode) scene.person.setMode(mode);
    });
    emit('pomodoro-state-request');
  }

  // Pratinjau: 1/2/3 ganti mode orang, panah kiri/kanan geser jam.
  addEventListener('keydown', (e) => {
    const modes = { 1: 'idle', 2: 'focus', 3: 'break' };
    if (modes[e.key]) {
      scene.person.setMode(modes[e.key]);
      toast(MODE_LABEL[modes[e.key]]);
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      hourOffset += e.key === 'ArrowRight' ? 1 : -1;
      toast(`Jam ${hourOffset >= 0 ? '+' : ''}${hourOffset}`);
    } else if (e.key === '0') {
      hourOffset = 0;
      toast('Jam asli');
    }
  });

  const startOffset = Number(new URLSearchParams(location.search).get('hour'));
  if (!Number.isNaN(startOffset) && location.search.includes('hour=')) {
    hourOffset = startOffset - new Date().getHours();
  }

  let last = 0;
  function loop(t) {
    requestAnimationFrame(loop);
    if (t - last < 66) return; // ~15 fps sudah cukup untuk pixel art & hemat CPU
    last = t;
    const date = new Date(Date.now() + hourOffset * 3_600_000);
    scene.frame(date);
    updateHud(date);
  }
  requestAnimationFrame(loop);
}
