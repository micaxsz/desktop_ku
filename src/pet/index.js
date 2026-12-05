// Kucing yang jalan-jalan di atas taskbar.
// Jendelanya kecil (96x96) dan selalu di atas; yang bergerak adalah jendelanya.
import { getCurrentWindow, PhysicalPosition } from '@tauri-apps/api/window';
import { invoke } from '@tauri-apps/api/core';
import { FRAMES, drawCat } from './sprites.js';
import { meow } from '../lib/sound.js';
import './pet.css';

const WIN_SIZE = 96; // ukuran jendela (pixel logis), samakan dengan tauri.conf.json
const SCALE = 4;     // 1 pixel sprite = 4 pixel layar
const TICK = 50;     // ms per langkah
const CLICK_LINES = ['Meong!', 'Purr~', 'Nyan!', 'Miaw?', 'Semangat!'];

const rand = (a, b) => a + Math.random() * (b - a);
const pickOne = (list) => list[Math.floor(Math.random() * list.length)];

export async function mountPet(root) {
  root.innerHTML = `
    <div class="pet">
      <div class="bubble"></div>
      <canvas width="64" height="48"></canvas>
    </div>`;
  const canvas = root.querySelector('canvas');
  const bubble = root.querySelector('.bubble');
  const ctx = canvas.getContext('2d');

  const inTauri = '__TAURI_INTERNALS__' in window;
  const win = inTauri ? getCurrentWindow() : null;
  let sf = inTauri ? await win.scaleFactor() : 1;
  let area = inTauri ? await invoke('work_area') : { x: 0, y: 0, width: innerWidth, height: innerHeight };

  const size = () => Math.round(WIN_SIZE * sf);
  const floorY = () => area.y + area.height - size();
  const minX = () => area.x;
  const maxX = () => area.x + area.width - size();

  const cat = {
    x: Math.round(area.x + area.width * 0.6),
    y: floorY(),
    dir: -1,
    state: 'walk',
    until: performance.now() + 4000,
    vy: 0,
    frame: 0,
  };
  let lastPos = '';
  let bubbleTimer = 0;
  let blinkUntil = 0;

  function moveWindow() {
    if (!inTauri) return;
    const key = `${Math.round(cat.x)},${Math.round(cat.y)}`;
    if (key === lastPos) return;
    lastPos = key;
    win.setPosition(new PhysicalPosition(Math.round(cat.x), Math.round(cat.y))).catch(() => {});
  }

  function say(text, ms = 2200) {
    bubble.textContent = text;
    bubble.classList.add('show');
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => bubble.classList.remove('show'), ms);
  }

  function setState(state, ms = 0) {
    cat.state = state;
    cat.until = performance.now() + ms;
  }

  // Pilih kegiatan berikutnya. Lewat jam 11 malam kucing lebih sering tidur.
  function chooseNext() {
    const h = new Date().getHours();
    const sleepy = h >= 23 || h < 6;
    const r = Math.random();
    if (r < (sleepy ? 0.55 : 0.12)) {
      setState('sleep', rand(10000, 25000));
      say('Zzz...', 1800);
    } else if (r < 0.6) {
      cat.dir = Math.random() < 0.5 ? -1 : 1;
      setState('walk', rand(3000, 8000));
    } else {
      setState('idle', rand(2000, 5000));
    }
  }

  function jump(text) {
    if (cat.state === 'held') return;
    cat.vy = -9 * sf;
    setState('jump');
    if (text) say(text);
  }

  function step() {
    const now = performance.now();
    cat.frame++;

    switch (cat.state) {
      case 'walk':
        cat.x += cat.dir * 2 * sf;
        if (cat.x <= minX()) { cat.x = minX(); cat.dir = 1; }
        if (cat.x >= maxX()) { cat.x = maxX(); cat.dir = -1; }
        break;
      case 'jump':
      case 'fall':
        cat.vy += 1.2 * sf;
        cat.y += cat.vy;
        if (cat.y >= floorY()) {
          cat.y = floorY();
          cat.vy = 0;
          setState('idle', 1500);
        }
        break;
      default:
        break;
    }

    if (['walk', 'idle', 'sleep'].includes(cat.state) && now >= cat.until) chooseNext();
    if (cat.state === 'idle' && Math.random() < 0.02) blinkUntil = now + 150;

    moveWindow();
    draw(now);
  }

  function draw(now) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const flip = cat.dir < 0;
    switch (cat.state) {
      case 'walk':
        drawCat(ctx, FRAMES.walk[Math.floor(cat.frame / 3) % 2], { scale: SCALE, flip });
        break;
      case 'sleep':
        drawCat(ctx, FRAMES.sleep, { scale: SCALE, flip, oy: 2 * SCALE });
        break;
      case 'jump':
      case 'fall':
      case 'held':
        drawCat(ctx, FRAMES.jump, { scale: SCALE, flip });
        break;
      default:
        drawCat(ctx, now < blinkUntil ? FRAMES.blink : FRAMES.idle[Math.floor(cat.frame / 12) % 2], { scale: SCALE, flip });
    }
  }

  // --- Interaksi: klik = lompat, seret = pindah lalu jatuh ke lantai ---
  let press = null;
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    const dpr = devicePixelRatio;
    press = { sx: e.screenX * dpr, sy: e.screenY * dpr, offX: e.screenX * dpr - cat.x, offY: e.screenY * dpr - cat.y, dragging: false };
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!press) return;
    const dpr = devicePixelRatio;
    const px = e.screenX * dpr;
    const py = e.screenY * dpr;
    if (!press.dragging && Math.hypot(px - press.sx, py - press.sy) > 4 * dpr) {
      press.dragging = true;
      setState('held');
      say('Eh eh eh!', 1500);
    }
    if (press.dragging) {
      cat.x = px - press.offX;
      cat.y = py - press.offY;
      moveWindow();
    }
  });

  canvas.addEventListener('pointerup', () => {
    if (!press) return;
    const wasDrag = press.dragging;
    press = null;
    if (wasDrag) {
      cat.x = Math.min(Math.max(cat.x, minX()), maxX());
      cat.vy = 0;
      setState('fall');
      return;
    }
    meow();
    if (cat.state === 'sleep') jump('!?');
    else jump(pickOne(CLICK_LINES));
  });

  // Ukuran taskbar / skala layar bisa berubah; segarkan sesekali.
  if (inTauri) {
    setInterval(async () => {
      area = await invoke('work_area');
      sf = await win.scaleFactor();
      if (['walk', 'idle', 'sleep'].includes(cat.state)) cat.y = floorY();
    }, 30_000);
  }

  setInterval(step, TICK);
  step();
}
