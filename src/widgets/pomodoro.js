// Widget Pomodoro di kotak rak ungu.
// Mengumumkan keadaannya lewat event:
// - "pomodoro-state" { mode, running, endAt, remaining } → si orang di wallpaper ikut fokus/istirahat
// - "pomodoro-done"  { finished, next }                 → kucing memberi tahu
import { emit, listen } from '@tauri-apps/api/event';
import { dockToSlot } from './dock.js';
import { chip } from '../lib/sound.js';
import { C } from '../palette.js';
import './widget.css';

const KEY = 'desktopku.pomo.v1';
const TICK = 250;
const LONG_EVERY = 4; // istirahat panjang setiap 4 sesi fokus
const MODES = {
  focus: { label: 'FOKUS', min: 25 },
  short: { label: 'ISTIRAHAT', min: 5 },
  long: { label: 'PANJANG', min: 15 },
};

const TOMATO = [
  '....g..g....',
  '.....gg.....',
  '...kkggkk...',
  '..krrrrrrk..',
  '.krrwrrrrrk.',
  '.krwrrrrrrk.',
  '.krrrrrrrrk.',
  '.krrrrrrrrk.',
  '.krrrrrrrrk.',
  '..krrrrrrk..',
  '...kkkkkk...',
];
const TOMATO_PAL = { k: C.plum, r: C.pink, w: C.pinkLight, g: C.green };

const inTauri = '__TAURI_INTERNALS__' in window;
const duration = (mode) => MODES[mode].min * 60_000;
const fmt = (ms) => {
  const s = Math.ceil(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

function loadState() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && MODES[s.mode]) return s;
  } catch {
    // data rusak → mulai baru
  }
  return { mode: 'focus', running: false, endAt: 0, remaining: duration('focus'), count: 0 };
}

export function mountPomodoro(root) {
  root.innerHTML = `
    <section class="w w-pomo">
      <header class="w-head">
        <span class="w-tag">POMODORO</span>
        <span class="pomo-dots" title="Sesi fokus"></span>
      </header>
      <div class="pomo-modes">
        ${Object.entries(MODES).map(([id, m]) => `<button type="button" data-mode="${id}">${m.label}</button>`).join('')}
      </div>
      <div class="pomo-main">
        <canvas class="pomo-tomato" width="48" height="44"></canvas>
        <div class="pomo-time">25:00</div>
      </div>
      <div class="w-progress"><i></i></div>
      <div class="pomo-actions">
        <button type="button" class="w-btn pomo-start">MULAI</button>
        <button type="button" class="w-btn w-btn-alt pomo-reset">ULANG</button>
        <button type="button" class="w-btn w-btn-alt pomo-skip">LEWATI</button>
      </div>
    </section>`;

  const $ = (s) => root.querySelector(s);
  const ctx = $('.pomo-tomato').getContext('2d');
  let state = loadState();

  const save = () => localStorage.setItem(KEY, JSON.stringify(state));
  const remaining = () => (state.running ? Math.max(0, state.endAt - Date.now()) : state.remaining);

  function broadcast() {
    if (!inTauri) return;
    emit('pomodoro-state', {
      mode: state.mode,
      running: state.running,
      endAt: state.running ? state.endAt : null,
      remaining: remaining(),
    }).catch(() => {});
  }

  function commit() {
    save();
    broadcast();
    render();
  }

  function start() {
    state.endAt = Date.now() + state.remaining;
    state.running = true;
    chip([[523, 0.06], [784, 0.08]]);
    commit();
  }

  function pause() {
    state.remaining = remaining();
    state.running = false;
    commit();
  }

  function setMode(mode) {
    state.mode = mode;
    state.running = false;
    state.remaining = duration(mode);
    commit();
  }

  function nextMode() {
    if (state.mode !== 'focus') return 'focus';
    return state.count > 0 && state.count % LONG_EVERY === 0 ? 'long' : 'short';
  }

  function finish() {
    const finished = state.mode;
    if (finished === 'focus') state.count++;
    const next = nextMode();
    chip([[784, 0.12], [988, 0.12], [1175, 0.12], [1568, 0.3]]);
    if (inTauri) emit('pomodoro-done', { finished, next }).catch(() => {});
    setMode(next);
  }

  function drawTomato() {
    ctx.clearRect(0, 0, 48, 44);
    const bob = state.running && Math.floor(Date.now() / 500) % 2 ? 1 : 0;
    TOMATO.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const color = TOMATO_PAL[row[x]];
        if (!color) continue;
        ctx.fillStyle = color;
        ctx.fillRect(x * 4, (y - bob) * 4 + 4, 4, 4);
      }
    });
  }

  function render() {
    const rem = remaining();
    const total = duration(state.mode);
    $('.pomo-time').textContent = fmt(rem);
    $('.w-progress i').style.width = `${((total - rem) / total) * 100}%`;
    $('.w-pomo').classList.toggle('running', state.running);

    const startBtn = $('.pomo-start');
    startBtn.textContent = state.running ? 'JEDA' : rem < total ? 'LANJUT' : 'MULAI';

    for (const b of root.querySelectorAll('.pomo-modes button')) {
      b.classList.toggle('active', b.dataset.mode === state.mode);
    }

    // Titik sesi: berapa sesi fokus yang sudah selesai dalam putaran ini
    const filled = state.count % LONG_EVERY === 0 && state.count > 0 && state.mode === 'long' ? LONG_EVERY : state.count % LONG_EVERY;
    $('.pomo-dots').innerHTML = Array.from({ length: LONG_EVERY }, (_, i) => `<i class="${i < filled ? 'on' : ''}"></i>`).join('');

    drawTomato();
  }

  $('.pomo-start').addEventListener('click', () => (state.running ? pause() : start()));
  $('.pomo-reset').addEventListener('click', () => setMode(state.mode));
  $('.pomo-skip').addEventListener('click', () => setMode(nextMode()));
  $('.pomo-modes').addEventListener('click', (e) => {
    const mode = e.target.closest('button')?.dataset.mode;
    if (mode) setMode(mode);
  });

  setInterval(() => {
    if (state.running && remaining() <= 0) finish();
    else render();
  }, TICK);

  if (inTauri) listen('pomodoro-state-request', broadcast);

  // Kalau waktunya sudah habis saat aplikasi mati, selesaikan sekarang.
  if (state.running && remaining() <= 0) finish();
  else commit();

  dockToSlot('pomodoro');
}
