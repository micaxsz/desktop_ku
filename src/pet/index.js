// Kucing peliharaan yang jalan-jalan di atas taskbar dan bisa dirawat.
//
// Cara kerja jendela:
// - Jendela transparan 240x200 yang selalu di atas. Bagian kosongnya tembus klik
//   (setIgnoreCursorEvents) supaya tidak menghalangi aplikasi di belakangnya.
// - Saat jalan-jalan, JENDELA yang bergerak mengikuti kucing.
// - Saat makan / main bola, jendela diam dan kucing bergerak di dalamnya.
import { getCurrentWindow, PhysicalPosition, cursorPosition } from '@tauri-apps/api/window';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { FRAMES, drawCat, SPRITE_W, SPRITE_H } from './sprites.js';
import { drawBowl, drawBall, drawHeart, BOWL_W, BOWL_H, BALL_R } from './props.js';
import { loadCare, saveCare, tickCare, bump } from './care.js';
import { CATS } from './cats.js';
import { meow, purr, chomp, happy } from '../lib/sound.js';
import './pet.css';

const W = 240; // ukuran jendela (pixel logis) — samakan dengan tauri.conf.json
const H = 200;
const SCALE = 4;
const CAT_W = SPRITE_W * SCALE; // 64
const CAT_H = SPRITE_H * SCALE; // 48
const BASE_Y = H - CAT_H;       // atas sprite saat berdiri di lantai
const HOME_X = (W - CAT_W) / 2; // posisi kucing di tengah jendela saat jalan-jalan
const TICK = 50;
const MENU_IDLE_MS = 12000;     // menu menutup sendiri kalau didiamkan

const PET_LINES = ['Purrr~', 'Hehe~', '<3', 'Lagi dong~'];
const rand = (a, b) => a + Math.random() * (b - a);
const pickOne = (list) => list[Math.floor(Math.random() * list.length)];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export async function mountPet(root, id = 'spacy') {
  const cfg = CATS[id] ?? CATS.spacy;
  root.innerHTML = `
    <div class="pet">
      <canvas width="${W}" height="${H}"></canvas>
      <div class="bubble"></div>
      <div class="menu" hidden>
        <span class="menu-title">${cfg.name}</span>
        <button class="menu-close" title="Tutup">x</button>
        <div class="stat"><span>KENYANG</span><div class="bar" data-stat="kenyang"><i></i></div></div>
        <div class="stat"><span>SENANG</span><div class="bar" data-stat="senang"><i></i></div></div>
        <div class="stat"><span>ENERGI</span><div class="bar" data-stat="energi"><i></i></div></div>
        <div class="menu-actions">
          <button data-act="feed">MAKAN</button>
          <button data-act="play">MAIN</button>
          <button data-act="pet">ELUS</button>
        </div>
      </div>
    </div>`;

  const canvas = root.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const bubble = root.querySelector('.bubble');
  const menu = root.querySelector('.menu');

  const inTauri = '__TAURI_INTERNALS__' in window;
  const win = inTauri ? getCurrentWindow() : null;
  let sf = inTauri ? await win.scaleFactor() : 1;
  let area = inTauri ? await invoke('work_area') : { x: 0, y: 0, width: W, height: H };

  const floorY = () => area.y + area.height - Math.round(H * sf);
  const winMinX = () => area.x;
  const winMaxX = () => area.x + area.width - Math.round(W * sf);

  const care = loadCare(id);
  const paint = (rows, opts) => drawCat(ctx, rows, { palette: cfg.palette, scale: SCALE, ...opts });
  const cat = {
    sx: Math.round(area.x + area.width * cfg.startAt), // posisi layar kiri sprite (fisik)
    y: floorY(),                               // posisi y jendela (fisik)
    lx: HOME_X,                                // posisi sprite di dalam jendela (logis)
    ldy: 0,                                    // lompatan kecil di dalam jendela
    lvy: 0,
    dir: cfg.startDir,
    state: 'walk',
    until: performance.now() + 4000,
    vy: 0,
    frame: 0,
  };
  let winX = cat.sx - HOME_X * sf;
  let activity = null; // { type: 'feed' | 'play' | 'pet', ... }
  let hearts = [];
  let menuOpen = false;
  let menuTouched = 0;
  let bubbleTimer = 0;
  let blinkUntil = 0;
  let lastMood = performance.now();
  let lastSave = performance.now();
  let lastPos = '';

  // ---------- utilitas ----------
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

  function addHearts(n) {
    for (let i = 0; i < n; i++) {
      const headX = cat.dir > 0 ? cat.lx + CAT_W * 0.7 : cat.lx + CAT_W * 0.15;
      hearts.push({ x: headX + rand(-10, 10), y: BASE_Y + cat.ldy + rand(-4, 8), life: 1 });
    }
  }

  function moveWindow() {
    if (!inTauri) return;
    const key = `${Math.round(winX)},${Math.round(cat.y)}`;
    if (key === lastPos) return;
    lastPos = key;
    win.setPosition(new PhysicalPosition(Math.round(winX), Math.round(cat.y))).catch(() => {});
  }

  // ---------- menu perawatan ----------
  function refreshBars() {
    for (const bar of menu.querySelectorAll('.bar')) {
      const v = care[bar.dataset.stat];
      bar.querySelector('i').style.width = `${v}%`;
      bar.classList.toggle('low', v < 30);
    }
  }

  function openMenu() {
    menuOpen = true;
    menuTouched = performance.now();
    menu.hidden = false;
    refreshBars();
    if (!activity) setState('idle', 60_000);
  }

  function closeMenu() {
    menuOpen = false;
    menu.hidden = true;
    if (cat.state === 'idle') cat.until = performance.now() + 1500;
  }

  menu.querySelector('.menu-close').addEventListener('click', closeMenu);
  menu.querySelector('.menu-actions').addEventListener('click', (e) => {
    const act = e.target.closest('button')?.dataset.act;
    menuTouched = performance.now();
    if (act === 'feed') startFeed();
    if (act === 'play') startPlay();
    if (act === 'pet') petCat();
  });

  // ---------- kegiatan ----------
  function startFeed() {
    if (activity) return;
    if (care.kenyang > 90) return say('Udah kenyang!');
    closeMenu();
    const right = cat.lx + CAT_W + BOWL_W + 8 <= W;
    const bowlX = right ? cat.lx + CAT_W + 8 : Math.max(4, cat.lx - BOWL_W - 8);
    activity = {
      type: 'feed',
      phase: 'walk',
      bowlX,
      food: 1,
      t: 0,
      // posisikan kepala kucing tepat di atas mangkuk
      targetX: right ? bowlX + BOWL_W * 0.6 - CAT_W : bowlX + BOWL_W * 0.4,
    };
    cat.dir = right ? 1 : -1;
    setState('activity');
    say('Ada makanan?!', 1500);
  }

  function startPlay() {
    if (activity) return;
    if (care.energi < 15) return say('Ngantuk...');
    closeMenu();
    const dir = cat.lx + CAT_W / 2 < W / 2 ? 1 : -1;
    activity = {
      type: 'play',
      ballX: cat.lx + CAT_W / 2 + dir * 30,
      vx: dir * 6,
      rot: 0,
      catches: 0,
      t: 0,
    };
    setState('activity');
    say('Bola!!', 1200);
  }

  function petCat() {
    if (activity && activity.type !== 'pet') return;
    bump(care, 'senang', 5);
    addHearts(2);
    purr();
    if (!activity) {
      activity = { type: 'pet', t: 0 };
      setState('activity');
    }
    activity.t = 0;
    say(pickOne(PET_LINES), 1500);
    refreshBars();
  }

  function endActivity(text) {
    activity = null;
    cat.ldy = 0;
    cat.lvy = 0;
    setState('idle', 2500);
    if (text) say(text);
    saveCare(care);
    refreshBars();
  }

  function stepActivity() {
    const a = activity;
    a.t += TICK;

    if (a.type === 'feed') {
      if (a.phase === 'walk') {
        const d = a.targetX - cat.lx;
        if (Math.abs(d) <= 3) {
          cat.lx = a.targetX;
          a.phase = 'eat';
          a.t = 0;
        } else {
          cat.lx += Math.sign(d) * 3;
        }
      } else if (a.phase === 'eat') {
        if (a.t % 600 < TICK) {
          chomp();
          a.food = Math.max(0, a.food - 0.17);
        }
        if (a.food <= 0) {
          a.phase = 'done';
          a.t = 0;
          bump(care, 'kenyang', 35);
          bump(care, 'senang', 5);
          addHearts(3);
          happy();
          say('Nyam! Kenyang~');
        }
      } else if (a.t > 900) {
        endActivity();
      }
      return;
    }

    if (a.type === 'play') {
      // Bola menggelinding, memantul di tepi jendela, pelan-pelan melambat
      a.ballX += a.vx;
      a.rot += a.vx;
      a.vx *= 0.97;
      if (a.ballX < BALL_R + 2 || a.ballX > W - BALL_R - 2) {
        a.ballX = clamp(a.ballX, BALL_R + 2, W - BALL_R - 2);
        a.vx *= -0.8;
      }
      // Kucing mengejar
      const center = cat.lx + CAT_W / 2;
      const d = a.ballX - center;
      cat.dir = d >= 0 ? 1 : -1;
      const reach = CAT_W / 2 - 6;
      if (Math.abs(d) > reach) cat.lx = clamp(cat.lx + cat.dir * 4, 0, W - CAT_W);
      // Menerkam!
      else if (cat.ldy === 0 && Math.abs(a.vx) < 4) {
        cat.lvy = -5;
        a.vx = cat.dir * rand(5, 7);
        a.catches++;
        meow();
      }
      if (a.catches >= 4 || a.t > 15000) {
        bump(care, 'senang', 25);
        bump(care, 'energi', -15);
        bump(care, 'kenyang', -5);
        addHearts(3);
        happy();
        endActivity('Seru banget!');
      }
      return;
    }

    if (a.type === 'pet' && a.t > 2500) endActivity();
  }

  // ---------- jalan-jalan ----------
  function chooseNext() {
    const h = new Date().getHours();
    let sleepChance = h >= 23 || h < 6 ? 0.55 : 0.12;
    if (care.energi < 20) sleepChance = 0.7;
    const r = Math.random();
    if (r < sleepChance) {
      setState('sleep', rand(10000, 25000));
      say('Zzz...', 1800);
    } else if (r < 0.6) {
      cat.dir = Math.random() < 0.5 ? -1 : 1;
      setState('walk', rand(3000, 8000));
    } else {
      setState('idle', rand(2000, 5000));
    }
  }

  function moodTalk(now) {
    if (now - lastMood < 40_000 || menuOpen || activity) return;
    lastMood = now;
    if (care.kenyang < 30) say('Lapar...');
    else if (care.senang < 30) say('Main yuk?');
    else if (care.energi < 20) say('Hoaam...');
    else if (Math.random() < 0.3) say('Purr~');
  }

  function stepRoam(now) {
    const speed = (care.kenyang < 30 ? 1.2 : 2) * sf;
    const catMin = area.x;
    const catMax = area.x + area.width - CAT_W * sf;

    switch (cat.state) {
      case 'walk':
        cat.sx += cat.dir * speed;
        if (cat.sx <= catMin) { cat.sx = catMin; cat.dir = 1; }
        if (cat.sx >= catMax) { cat.sx = catMax; cat.dir = -1; }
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

    if (!menuOpen && ['walk', 'idle', 'sleep'].includes(cat.state) && now >= cat.until) chooseNext();
    if (cat.state === 'idle' && Math.random() < 0.02) blinkUntil = now + 150;

    // Jendela mengikuti kucing (tetap di dalam layar)
    if (cat.state !== 'held') {
      winX = clamp(cat.sx - HOME_X * sf, winMinX(), winMaxX());
      cat.lx = (cat.sx - winX) / sf;
    }
  }

  // ---------- langkah utama ----------
  function step() {
    const now = performance.now();
    cat.frame++;

    if (activity) {
      stepActivity();
      cat.sx = winX + cat.lx * sf; // jendela diam, kucing bergerak di dalamnya
    } else {
      stepRoam(now);
    }

    // Lompatan kecil di dalam jendela (menerkam / senang)
    if (cat.ldy < 0 || cat.lvy < 0) {
      cat.ldy += cat.lvy;
      cat.lvy += 0.6;
      if (cat.ldy >= 0) { cat.ldy = 0; cat.lvy = 0; }
    }

    hearts = hearts.filter((h) => (h.life -= 0.025) > 0);
    hearts.forEach((h) => (h.y -= 0.8));

    tickCare(care, TICK, cat.state === 'sleep');
    if (menuOpen) {
      refreshBars();
      if (now - menuTouched > MENU_IDLE_MS) closeMenu();
    }
    if (now - lastSave > 10_000) {
      saveCare(care);
      lastSave = now;
    }
    moodTalk(now);

    moveWindow();
    draw();
    layoutOverlays();
    updateClickThrough();
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    const flip = cat.dir < 0;
    const ox = cat.lx;
    const oy = BASE_Y + cat.ldy;
    const a = activity;

    if (a?.type === 'feed' && a.phase !== 'walk') {
      const bob = a.phase === 'eat' && cat.frame % 6 < 3 ? SCALE : 0;
      paint(FRAMES.idle[0], { flip, ox, oy: oy + bob });
    } else if (a?.type === 'feed' || a?.type === 'play' || cat.state === 'walk') {
      const running = a?.type === 'play' ? 2 : 3;
      paint(FRAMES.walk[Math.floor(cat.frame / running) % 2], { flip, ox, oy });
    } else if (a?.type === 'pet') {
      paint(FRAMES.blink, { flip, ox, oy });
    } else if (cat.state === 'sleep') {
      paint(FRAMES.sleep, { flip, ox, oy: oy + 2 * SCALE });
    } else if (['jump', 'fall', 'held'].includes(cat.state)) {
      paint(FRAMES.jump, { flip, ox, oy });
    } else {
      const rows = performance.now() < blinkUntil ? FRAMES.blink : FRAMES.idle[Math.floor(cat.frame / 12) % 2];
      paint(rows, { flip, ox, oy });
    }

    if (a?.type === 'feed') drawBowl(ctx, a.bowlX, H - BOWL_H, a.food);
    if (a?.type === 'play') drawBall(ctx, a.ballX, H - BALL_R - 1, a.rot);
    hearts.forEach((h) => drawHeart(ctx, h.x, h.y, h.life));
  }

  // Menu & balon kata mengikuti posisi kucing di dalam jendela.
  function layoutOverlays() {
    const catTop = BASE_Y + cat.ldy;
    const centerX = cat.lx + CAT_W / 2;
    let anchorTop = catTop;
    if (menuOpen) {
      const mw = menu.offsetWidth;
      const mh = menu.offsetHeight;
      menu.style.left = `${clamp(centerX - mw / 2, 2, W - mw - 2)}px`;
      menu.style.top = `${Math.max(2, catTop - mh - 6)}px`;
      anchorTop = Math.max(2, catTop - mh - 6);
    }
    const bw = bubble.offsetWidth;
    bubble.style.left = `${clamp(centerX - bw / 2, 2, W - bw - 2)}px`;
    bubble.style.top = `${Math.max(0, anchorTop - bubble.offsetHeight - 6)}px`;
  }

  // ---------- tembus klik ----------
  let ignoring = null;
  let checking = false;
  const inside = (x, y, r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

  async function updateClickThrough() {
    if (!inTauri || checking) return;
    checking = true;
    try {
      let interactive = Boolean(press);
      if (!interactive) {
        const c = await cursorPosition();
        const lx = (c.x - winX) / sf;
        const ly = (c.y - cat.y) / sf;
        const catRect = { x: cat.lx + 2, y: BASE_Y + cat.ldy + 2, w: CAT_W - 4, h: CAT_H - 2 };
        interactive = inside(lx, ly, catRect);
        if (!interactive && menuOpen) {
          const m = menu.getBoundingClientRect();
          interactive = inside(lx, ly, { x: m.left, y: m.top, w: m.width, h: m.height });
        }
      }
      const ignore = !interactive;
      if (ignore !== ignoring) {
        ignoring = ignore;
        await win.setIgnoreCursorEvents(ignore);
      }
    } catch {
      // abaikan; dicoba lagi di langkah berikutnya
    } finally {
      checking = false;
    }
  }

  // ---------- klik & seret kucing ----------
  let press = null;
  const overCat = (e) => {
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    return inside(x, y, { x: cat.lx + 2, y: BASE_Y + cat.ldy + 2, w: CAT_W - 4, h: CAT_H - 2 });
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (!overCat(e)) return;
    canvas.setPointerCapture(e.pointerId);
    const dpr = devicePixelRatio;
    press = {
      sx: e.screenX * dpr,
      sy: e.screenY * dpr,
      offX: e.screenX * dpr - winX,
      offY: e.screenY * dpr - cat.y,
      dragging: false,
    };
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!press) return;
    const dpr = devicePixelRatio;
    const px = e.screenX * dpr;
    const py = e.screenY * dpr;
    if (!press.dragging && Math.hypot(px - press.sx, py - press.sy) > 4 * dpr) {
      press.dragging = true;
      if (activity) {
        activity = null;
        cat.ldy = 0;
      }
      closeMenu();
      setState('held');
      say('Eh eh eh!', 1500);
    }
    if (press.dragging) {
      winX = px - press.offX;
      cat.y = py - press.offY;
      cat.sx = winX + cat.lx * sf;
      moveWindow();
    }
  });

  canvas.addEventListener('pointerup', () => {
    if (!press) return;
    const wasDrag = press.dragging;
    press = null;
    if (wasDrag) {
      cat.sx = clamp(cat.sx, area.x, area.x + area.width - CAT_W * sf);
      cat.vy = 0;
      setState('fall');
      return;
    }
    // Klik: buka menu; kalau menu sudah terbuka, klik = elus
    if (activity && activity.type !== 'pet') return meow();
    if (cat.state === 'sleep') {
      setState('idle', 3000);
      cat.lvy = -4;
      say('!?', 1200);
      meow();
      return;
    }
    if (menuOpen) {
      menuTouched = performance.now();
      petCat();
    } else {
      meow();
      cat.lvy = -4;
      openMenu();
    }
  });

  // Reaksi saat tugas di To-Do dicentang (dua kucing tidak bersamaan persis).
  function cheer(lines, heartCount, boost, ms = 2200) {
    if (activity || cat.state === 'held') return;
    setTimeout(() => {
      if (cat.state === 'sleep') setState('idle', 3000);
      bump(care, 'senang', boost);
      cat.lvy = -4;
      addHearts(heartCount);
      say(pickOne(lines), ms);
      refreshBars();
    }, rand(0, 700));
  }

  // Klik di luar (aplikasi lain) → jendela kehilangan fokus → tutup menu
  if (inTauri) {
    listen('todo-done', () => cheer(['Mantap!', 'Hebat!', 'Lanjut!', 'Keren!'], 2, 3));
    listen('todo-all-done', () => {
      happy();
      cheer(['Semua beres!', 'Kamu hebat!'], 4, 8);
    });
    // Pengingat acara dari widget Kalender (judul dipendekkan supaya muat di balon)
    listen('calendar-reminder', ({ payload }) => {
      const title = String(payload?.title ?? '');
      const short = title.length > 16 ? `${title.slice(0, 15)}~` : title;
      meow();
      cheer([`${payload?.time ?? ''} ${short}`], 1, 0, 8000);
    });
    listen('pomodoro-done', ({ payload }) => {
      if (payload?.finished === 'focus') cheer(['Waktunya istirahat!', 'Rehat dulu yuk!'], 3, 5);
      else cheer(['Ayo fokus lagi!', 'Semangat lagi!'], 1, 2);
    });
    win.onFocusChanged(({ payload: focused }) => {
      if (!focused) closeMenu();
    });
    // Ukuran taskbar / skala layar bisa berubah; segarkan sesekali.
    setInterval(async () => {
      area = await invoke('work_area');
      sf = await win.scaleFactor();
      if (!activity && ['walk', 'idle', 'sleep'].includes(cat.state)) cat.y = floorY();
    }, 30_000);
  }

  addEventListener('beforeunload', () => saveCare(care));
  setInterval(step, TICK);
  step();

  // Pratinjau di browser biasa: ?view=pet&demo=menu|feed|play|pet
  if (!inTauri) {
    const demo = new URLSearchParams(location.search).get('demo');
    ({ menu: openMenu, feed: startFeed, play: startPlay, pet: petCat })[demo]?.();
  }
}
