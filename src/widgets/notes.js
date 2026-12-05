// Widget Catatan: papan berisi sticky note kecil warna-warni di kotak rak kuning.
import { dockToSlot } from './dock.js';
import './widget.css';

const KEY = 'desktopku.notes.v1';
const MAX_CHARS = 90;
const COLORS = ['#F9E57A', '#F59AC8', '#8FD392', '#C79BE0', '#FFB37A']; // kuning, pink, hijau, ungu, oranye

function load() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function mountNotes(root) {
  root.innerHTML = `
    <section class="w w-notes">
      <header class="w-head">
        <span class="w-tag">CATATAN</span>
        <button type="button" class="w-btn notes-add" title="Tempel catatan baru">+</button>
      </header>
      <div class="notes-board"></div>
    </section>`;

  const board = root.querySelector('.notes-board');
  let notes = load();
  let saveTimer = 0;

  const saveNow = () => localStorage.setItem(KEY, JSON.stringify(notes));
  const saveSoon = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 300);
  };

  function render(focusId) {
    board.replaceChildren();
    if (!notes.length) {
      const empty = document.createElement('p');
      empty.className = 'notes-empty';
      empty.textContent = 'Klik + untuk menempel catatan';
      board.append(empty);
      return;
    }
    notes.forEach((n, i) => {
      const card = document.createElement('div');
      card.className = 'sticky';
      card.dataset.id = n.id;
      card.style.setProperty('--paper', COLORS[n.color % COLORS.length]);
      card.style.setProperty('--tilt', `${[-2, 1.5, -1, 2, -1.5, 1][i % 6]}deg`);

      const pin = document.createElement('span');
      pin.className = 'sticky-pin';

      const text = document.createElement('textarea');
      text.className = 'sticky-text';
      text.maxLength = MAX_CHARS;
      text.spellcheck = false;
      text.placeholder = 'Tulis...';
      text.value = n.text;

      const tools = document.createElement('div');
      tools.className = 'sticky-tools';
      tools.innerHTML = `
        <button type="button" class="sticky-color" title="Ganti warna"></button>
        <button type="button" class="sticky-del" title="Hapus">x</button>`;

      card.append(pin, text, tools);
      board.append(card);
      if (n.id === focusId) text.focus();
    });
  }

  const noteOf = (el) => notes.find((n) => String(n.id) === el.closest('.sticky')?.dataset.id);

  root.querySelector('.notes-add').addEventListener('click', () => {
    const color = notes.length ? (notes[notes.length - 1].color + 1) % COLORS.length : 0;
    const note = { id: Date.now(), text: '', color };
    notes.push(note);
    saveNow();
    render(note.id);
    board.lastElementChild?.scrollIntoView({ block: 'nearest' });
  });

  board.addEventListener('input', (e) => {
    const note = e.target.classList.contains('sticky-text') && noteOf(e.target);
    if (!note) return;
    note.text = e.target.value;
    saveSoon();
  });

  board.addEventListener('click', (e) => {
    const note = noteOf(e.target);
    if (!note) return;

    if (e.target.closest('.sticky-color')) {
      note.color = (note.color + 1) % COLORS.length;
      e.target.closest('.sticky').style.setProperty('--paper', COLORS[note.color]);
      saveNow();
    }

    if (e.target.closest('.sticky-del')) {
      const btn = e.target.closest('.sticky-del');
      // Catatan berisi teks perlu klik dua kali supaya tidak terhapus tak sengaja.
      if (note.text.trim() && !btn.classList.contains('confirm')) {
        btn.classList.add('confirm');
        btn.textContent = '?';
        btn.title = 'Klik lagi untuk menghapus';
        setTimeout(() => {
          btn.classList.remove('confirm');
          btn.textContent = 'x';
          btn.title = 'Hapus';
        }, 2000);
        return;
      }
      notes = notes.filter((n) => n !== note);
      saveNow();
      render();
    }
  });

  addEventListener('beforeunload', saveNow);
  render();
  dockToSlot('notes');
}
