// Widget Kalender di kotak rak hijau. Acara disimpan lokal di laptop (localStorage).
// 10 menit sebelum acara berjam dimulai, kirim event "calendar-reminder" → kucing mengingatkan.
import { emit } from '@tauri-apps/api/event';
import { dockToSlot } from './dock.js';
import './widget.css';

const KEY = 'desktopku.calendar.v1';
const REMINDED_KEY = 'desktopku.calendar.reminded';
const REMIND_BEFORE_MIN = 10;
const DAYS = ['S', 'S', 'R', 'K', 'J', 'S', 'M']; // Senin..Minggu
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MEI', 'JUN', 'JUL', 'AGU', 'SEP', 'OKT', 'NOV', 'DES'];

const inTauri = '__TAURI_INTERNALS__' in window;
const pad = (n) => String(n).padStart(2, '0');
const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function parseLocalDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

// Acara: { id, title, date: 'YYYY-MM-DD', allDay, from: 'HH:MM', to: 'HH:MM' }
const startOf = (ev) => (ev.allDay ? parseLocalDate(ev.date) : new Date(`${ev.date}T${ev.from}`));
function endOf(ev) {
  if (!ev.allDay) return new Date(`${ev.date}T${ev.to}`);
  const d = parseLocalDate(ev.date);
  d.setDate(d.getDate() + 1);
  return d;
}

function loadJson(key, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem(key));
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

export function mountCalendar(root) {
  root.innerHTML = `
    <section class="w w-cal">
      <header class="w-head">
        <span class="w-tag">KALENDER</span>
        <div class="cal-nav">
          <button type="button" class="cal-prev" title="Bulan sebelumnya">&lt;</button>
          <span class="cal-month"></span>
          <button type="button" class="cal-next" title="Bulan berikutnya">&gt;</button>
        </div>
      </header>
      <div class="cal-body">
        <div class="cal-grid"></div>
        <div class="cal-side">
          <div class="cal-side-head">
            <span class="cal-side-title">AGENDA</span>
            <button type="button" class="w-btn cal-add" title="Tambah acara">+</button>
          </div>
          <ul class="cal-list"></ul>
        </div>
      </div>
      <form class="cal-panel cal-new" hidden autocomplete="off">
        <b>ACARA BARU</b>
        <label>Judul<input class="w-input" name="title" maxlength="60" required /></label>
        <div class="cal-row">
          <label>Tanggal<input class="w-input" name="date" type="date" required /></label>
          <label class="cal-check"><input type="checkbox" name="allDay" /> Seharian</label>
        </div>
        <div class="cal-row cal-times">
          <label>Mulai<input class="w-input" name="from" type="time" value="09:00" /></label>
          <label>Selesai<input class="w-input" name="to" type="time" value="10:00" /></label>
        </div>
        <div class="cal-panel-actions">
          <button type="submit" class="w-btn">SIMPAN</button>
          <button type="button" class="w-btn w-btn-alt cal-cancel">BATAL</button>
        </div>
      </form>
    </section>`;

  const $ = (s) => root.querySelector(s);
  const form = $('.cal-new');

  let events = loadJson(KEY, []);
  const today = () => new Date();
  let view = new Date(today().getFullYear(), today().getMonth(), 1);
  let selected = null; // 'YYYY-MM-DD' atau null (= agenda mendatang)

  const save = () => localStorage.setItem(KEY, JSON.stringify(events));
  const sorted = () => [...events].sort((a, b) => startOf(a) - startOf(b));

  // ---------- tampilan ----------
  function renderGrid() {
    $('.cal-month').textContent = `${MONTHS[view.getMonth()]} ${view.getFullYear()}`;
    const marked = new Set(events.map((ev) => ev.date));
    const todayIso = isoDate(today());
    const offset = (view.getDay() + 6) % 7; // Senin = kolom pertama
    const start = new Date(view.getFullYear(), view.getMonth(), 1 - offset);

    const cells = DAYS.map((d, i) => `<span class="cal-dow${i === 6 ? ' sun' : ''}">${d}</span>`);
    for (let i = 0; i < 42; i++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const iso = isoDate(d);
      const cls = [
        'cal-day',
        d.getMonth() !== view.getMonth() && 'other',
        iso === todayIso && 'today',
        iso === selected && 'selected',
        marked.has(iso) && 'has',
        i % 7 === 6 && 'sun',
      ]
        .filter(Boolean)
        .join(' ');
      cells.push(`<button type="button" class="${cls}" data-date="${iso}">${d.getDate()}</button>`);
    }
    $('.cal-grid').innerHTML = cells.join('');
  }

  function renderList() {
    const list = $('.cal-list');
    list.replaceChildren();

    let shown;
    if (selected) {
      $('.cal-side-title').textContent = parseLocalDate(selected)
        .toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
        .toUpperCase();
      shown = sorted().filter((ev) => ev.date === selected);
    } else {
      $('.cal-side-title').textContent = 'AGENDA';
      const now = today();
      shown = sorted().filter((ev) => endOf(ev) > now);
    }

    if (!shown.length) {
      const li = document.createElement('li');
      li.className = 'cal-empty';
      li.textContent = selected ? 'Tidak ada acara.' : 'Belum ada agenda. Klik +';
      list.append(li);
      return;
    }

    for (const ev of shown) {
      const li = document.createElement('li');
      li.className = 'cal-item';
      li.dataset.id = ev.id;

      const when = document.createElement('span');
      when.className = 'cal-when';
      const day = parseLocalDate(ev.date).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
      const time = ev.allDay ? 'Seharian' : `${ev.from}-${ev.to}`;
      when.textContent = selected ? time : `${day} - ${time}`;

      const title = document.createElement('span');
      title.className = 'cal-title';
      title.textContent = ev.title; // textContent: aman dari HTML

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'cal-del';
      del.title = 'Hapus acara';
      del.textContent = 'x';

      li.append(when, title, del);
      list.append(li);
    }
  }

  function render() {
    renderGrid();
    renderList();
  }

  // ---------- tambah acara ----------
  function toggleTimes() {
    $('.cal-times').hidden = form.allDay.checked;
  }

  function openForm() {
    form.reset();
    form.date.value = selected ?? isoDate(today());
    toggleTimes();
    form.hidden = false;
    form.title.focus();
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const title = form.title.value.trim();
    if (!title) return;
    let from = form.from.value || '09:00';
    let to = form.to.value || '10:00';
    if (to <= from) {
      // Selesai minimal 1 jam setelah mulai (maks. 23:59)
      const [h, m] = from.split(':').map(Number);
      to = h >= 23 ? '23:59' : `${pad(h + 1)}:${pad(m)}`;
    }
    events.push({ id: Date.now(), title, date: form.date.value, allDay: form.allDay.checked, from, to });
    save();
    form.hidden = true;
    selected = form.date.value;
    const d = parseLocalDate(selected);
    view = new Date(d.getFullYear(), d.getMonth(), 1);
    render();
  });

  form.allDay.addEventListener('change', toggleTimes);
  $('.cal-cancel').addEventListener('click', () => (form.hidden = true));

  // ---------- klik ----------
  root.addEventListener('click', (e) => {
    if (e.target.closest('.cal-add')) return openForm();

    const del = e.target.closest('.cal-del');
    if (del) {
      const id = del.closest('.cal-item').dataset.id;
      events = events.filter((ev) => String(ev.id) !== id);
      save();
      return render();
    }

    const day = e.target.closest('.cal-day');
    if (day) {
      selected = selected === day.dataset.date ? null : day.dataset.date;
      render();
    }
  });

  $('.cal-prev').addEventListener('click', () => {
    view = new Date(view.getFullYear(), view.getMonth() - 1, 1);
    render();
  });
  $('.cal-next').addEventListener('click', () => {
    view = new Date(view.getFullYear(), view.getMonth() + 1, 1);
    render();
  });

  // ---------- pengingat lewat kucing ----------
  function checkReminders() {
    if (!inTauri) return;
    const now = Date.now();
    const reminded = new Set(loadJson(REMINDED_KEY, []));
    let changed = false;
    for (const ev of events) {
      if (ev.allDay || reminded.has(ev.id)) continue;
      const diff = startOf(ev).getTime() - now;
      if (diff <= REMIND_BEFORE_MIN * 60_000 && diff > -60_000) {
        emit('calendar-reminder', { title: ev.title, time: ev.from }).catch(() => {});
        reminded.add(ev.id);
        changed = true;
      }
    }
    if (changed) {
      // Simpan hanya id acara yang masih ada
      const alive = new Set(events.map((ev) => ev.id));
      localStorage.setItem(REMINDED_KEY, JSON.stringify([...reminded].filter((id) => alive.has(id))));
    }
  }

  // Ganti hari (lewat tengah malam) → segarkan tampilan
  let lastDay = isoDate(today());
  setInterval(() => {
    checkReminders();
    if (isoDate(today()) !== lastDay) {
      lastDay = isoDate(today());
      render();
    }
  }, 30_000);

  addEventListener('storage', (e) => {
    if (e.key === KEY) {
      events = loadJson(KEY, []);
      render();
    }
  });

  render();
  checkReminders();
  dockToSlot('calendar');
}
