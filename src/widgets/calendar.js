// Widget Kalender di kotak rak hijau, tersambung ke Google Calendar lewat OAuth.
// Semua urusan login & token ada di Rust (src-tauri/src/gcal.rs); di sini hanya tampilan.
import { invoke } from '@tauri-apps/api/core';
import { dockToSlot } from './dock.js';
import './widget.css';

const DAYS = ['S', 'S', 'R', 'K', 'J', 'S', 'M']; // Senin..Minggu
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MEI', 'JUN', 'JUL', 'AGU', 'SEP', 'OKT', 'NOV', 'DES'];
const SYNC_MS = 10 * 60_000;
const ERRORS = {
  NOT_CONNECTED: 'Belum terhubung ke Google.',
  LOGIN_EXPIRED: 'Login Google kedaluwarsa. Hubungkan ulang ya.',
};

const inTauri = '__TAURI_INTERNALS__' in window;
const pad = (n) => String(n).padStart(2, '0');
const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const errText = (e) => ERRORS[e] ?? String(e);
const sameDay = (a, b) => isoDate(a) === isoDate(b);

function parseLocalDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

// Waktu lokal dalam format RFC 3339 lengkap dengan zona waktu, mis. 2026-12-05T09:00:00+07:00
function rfc3339(d) {
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  const hh = pad(Math.floor(Math.abs(off) / 60));
  const mm = pad(Math.abs(off) % 60);
  return `${isoDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:00${sign}${hh}:${mm}`;
}

// Normalisasi acara dari Rust → { title, start: Date, end: Date, allDay }
function normalize(e) {
  if (e.all_day) return { title: e.title, start: parseLocalDate(e.start), end: parseLocalDate(e.end), allDay: true };
  return { title: e.title, start: new Date(e.start), end: new Date(e.end), allDay: false };
}

// Hari-hari yang tercakup sebuah acara (untuk titik di kalender).
function* daysOf(ev) {
  const d = new Date(ev.start.getFullYear(), ev.start.getMonth(), ev.start.getDate());
  const last = ev.allDay ? new Date(ev.end.getTime() - 1) : ev.start;
  while (d <= last) {
    yield isoDate(d);
    d.setDate(d.getDate() + 1);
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
            <button type="button" class="w-btn cal-add" title="Tambah acara" hidden>+</button>
          </div>
          <ul class="cal-list"></ul>
          <div class="cal-status"></div>
        </div>
      </div>
      <form class="cal-panel cal-connect" hidden autocomplete="off">
        <b>HUBUNGKAN GOOGLE</b>
        <label>Client ID<input class="w-input" name="clientId" spellcheck="false" /></label>
        <label>Client Secret<input class="w-input" name="clientSecret" type="password" spellcheck="false" /></label>
        <small>Login Google akan terbuka di browser. Data login disimpan di Windows Credential Manager.</small>
        <div class="cal-panel-actions">
          <button type="submit" class="w-btn">HUBUNGKAN</button>
          <button type="button" class="w-btn w-btn-alt cal-cancel">BATAL</button>
        </div>
      </form>
      <form class="cal-panel cal-new" hidden autocomplete="off">
        <b>ACARA BARU</b>
        <label>Judul<input class="w-input" name="title" maxlength="100" /></label>
        <div class="cal-row">
          <label>Tanggal<input class="w-input" name="date" type="date" /></label>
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
  const connectForm = $('.cal-connect');
  const newForm = $('.cal-new');

  const today = new Date();
  let view = new Date(today.getFullYear(), today.getMonth(), 1);
  let selected = null; // 'YYYY-MM-DD' atau null (= agenda mendatang)
  let events = [];
  let connected = false;
  let lastSync = null;
  let statusMsg = '';

  // ---------- tampilan ----------
  function renderGrid() {
    $('.cal-month').textContent = `${MONTHS[view.getMonth()]} ${view.getFullYear()}`;
    const marked = new Set(events.flatMap((ev) => [...daysOf(ev)]));
    const offset = (view.getDay() + 6) % 7; // Senin = kolom pertama
    const start = new Date(view.getFullYear(), view.getMonth(), 1 - offset);

    const cells = DAYS.map((d, i) => `<span class="cal-dow${i === 6 ? ' sun' : ''}">${d}</span>`);
    for (let i = 0; i < 42; i++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const iso = isoDate(d);
      const cls = [
        'cal-day',
        d.getMonth() !== view.getMonth() && 'other',
        sameDay(d, today) && 'today',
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
    $('.cal-add').hidden = !connected;

    if (!connected) {
      const li = document.createElement('li');
      li.className = 'cal-empty';
      li.innerHTML = '<button type="button" class="w-btn cal-open-connect">HUBUNGKAN GOOGLE</button>';
      list.append(li);
      return;
    }

    let shown;
    if (selected) {
      $('.cal-side-title').textContent = parseLocalDate(selected)
        .toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
        .toUpperCase();
      shown = events.filter((ev) => [...daysOf(ev)].includes(selected));
    } else {
      $('.cal-side-title').textContent = 'AGENDA';
      const now = new Date();
      shown = events.filter((ev) => ev.end > now).slice(0, 20);
    }

    if (!shown.length) {
      const li = document.createElement('li');
      li.className = 'cal-empty';
      li.textContent = selected ? 'Tidak ada acara.' : 'Belum ada agenda.';
      list.append(li);
      return;
    }

    for (const ev of shown) {
      const li = document.createElement('li');
      li.className = 'cal-item';
      const when = document.createElement('span');
      when.className = 'cal-when';
      const day = ev.start.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
      const time = ev.allDay ? 'Seharian' : `${pad(ev.start.getHours())}:${pad(ev.start.getMinutes())}`;
      when.textContent = selected ? time : `${day} - ${time}`;
      const title = document.createElement('span');
      title.className = 'cal-title';
      title.textContent = ev.title; // textContent: aman dari HTML
      li.append(when, title);
      list.append(li);
    }
  }

  function renderStatus() {
    const el = $('.cal-status');
    el.replaceChildren();
    const text = document.createElement('span');
    text.textContent = statusMsg || (lastSync ? `Sinkron ${pad(lastSync.getHours())}:${pad(lastSync.getMinutes())}` : '');
    el.append(text);
    if (connected) {
      const off = document.createElement('button');
      off.type = 'button';
      off.className = 'cal-disconnect';
      off.textContent = 'PUTUSKAN';
      el.append(off);
    }
  }

  function render() {
    renderGrid();
    renderList();
    renderStatus();
  }

  // ---------- data ----------
  async function sync() {
    if (!inTauri || !connected) return render();
    const from = new Date(view.getFullYear(), view.getMonth() - 1, 1);
    const later = new Date(today.getFullYear(), today.getMonth() + 2, 1);
    const viewEnd = new Date(view.getFullYear(), view.getMonth() + 2, 1);
    const to = viewEnd > later ? viewEnd : later;
    try {
      const raw = await invoke('gcal_events', { timeMin: from.toISOString(), timeMax: to.toISOString() });
      events = raw.map(normalize).sort((a, b) => a.start - b.start);
      lastSync = new Date();
      statusMsg = '';
    } catch (e) {
      statusMsg = errText(e);
      if (e === 'NOT_CONNECTED' || e === 'LOGIN_EXPIRED') connected = false;
    }
    render();
  }

  async function init() {
    if (inTauri) {
      try {
        connected = (await invoke('gcal_status')).connected;
      } catch {
        connected = false;
      }
    }
    await sync();
  }

  // ---------- panel ----------
  function openPanel(form) {
    connectForm.hidden = form !== connectForm;
    newForm.hidden = form !== newForm;
    form.querySelector('input')?.focus();
  }

  function closePanels() {
    connectForm.hidden = true;
    newForm.hidden = true;
  }

  function toggleTimes() {
    $('.cal-times').hidden = newForm.allDay.checked;
  }

  connectForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = connectForm.querySelector('[type=submit]');
    btn.disabled = true;
    statusMsg = 'Menunggu login di browser...';
    renderStatus();
    try {
      await invoke('gcal_connect', {
        clientId: connectForm.clientId.value,
        clientSecret: connectForm.clientSecret.value,
      });
      connectForm.reset(); // jangan biarkan kredensial tertinggal di form
      connected = true;
      statusMsg = '';
      closePanels();
      await sync();
    } catch (err) {
      statusMsg = errText(err);
      renderStatus();
    } finally {
      btn.disabled = false;
    }
  });

  newForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = newForm;
    const date = f.date.value || isoDate(today);
    let start;
    let end;
    if (f.allDay.checked) {
      const next = parseLocalDate(date);
      next.setDate(next.getDate() + 1);
      start = date;
      end = isoDate(next); // tanggal selesai di Google bersifat eksklusif
    } else {
      const s = new Date(`${date}T${f.from.value || '09:00'}`);
      let t = new Date(`${date}T${f.to.value || '10:00'}`);
      if (t <= s) t = new Date(s.getTime() + 60 * 60_000);
      start = rfc3339(s);
      end = rfc3339(t);
    }
    const btn = f.querySelector('[type=submit]');
    btn.disabled = true;
    try {
      await invoke('gcal_add_event', { title: f.title.value, allDay: f.allDay.checked, start, end });
      f.title.value = '';
      closePanels();
      await sync();
    } catch (err) {
      statusMsg = errText(err);
      renderStatus();
    } finally {
      btn.disabled = false;
    }
  });

  newForm.allDay.addEventListener('change', toggleTimes);
  root.querySelectorAll('.cal-cancel').forEach((b) => b.addEventListener('click', closePanels));

  root.addEventListener('click', async (e) => {
    if (e.target.closest('.cal-open-connect')) return openPanel(connectForm);
    if (e.target.closest('.cal-add')) {
      newForm.date.value = selected ?? isoDate(today);
      toggleTimes();
      return openPanel(newForm);
    }
    if (e.target.closest('.cal-disconnect')) {
      await invoke('gcal_disconnect').catch(() => {});
      connected = false;
      events = [];
      lastSync = null;
      statusMsg = 'Terputus dari Google.';
      return render();
    }
    const day = e.target.closest('.cal-day');
    if (day) {
      selected = selected === day.dataset.date ? null : day.dataset.date;
      return render();
    }
  });

  $('.cal-prev').addEventListener('click', () => {
    view = new Date(view.getFullYear(), view.getMonth() - 1, 1);
    sync();
  });
  $('.cal-next').addEventListener('click', () => {
    view = new Date(view.getFullYear(), view.getMonth() + 1, 1);
    sync();
  });

  setInterval(sync, SYNC_MS);
  render();
  init();
  dockToSlot('calendar');
}
