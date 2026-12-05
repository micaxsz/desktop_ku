// Widget To-Do List di kotak rak pink.
import { emit } from '@tauri-apps/api/event';
import { dockToSlot } from './dock.js';
import './widget.css';

const KEY = 'desktopku.todo.v1';
const inTauri = '__TAURI_INTERNALS__' in window;

function load() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function mountTodo(root) {
  root.innerHTML = `
    <section class="w w-todo">
      <header class="w-head">
        <span class="w-tag">TO-DO LIST</span>
        <span class="w-count"></span>
      </header>
      <div class="w-progress"><i></i></div>
      <form class="todo-form" autocomplete="off">
        <input class="w-input" maxlength="80" placeholder="Tambah tugas..." />
        <button class="w-btn" type="submit" title="Tambah">+</button>
      </form>
      <ul class="todo-list"></ul>
      <footer class="w-foot">
        <button class="w-btn w-btn-ghost todo-clear" type="button">HAPUS YANG SELESAI</button>
      </footer>
    </section>`;

  const $ = (s) => root.querySelector(s);
  const list = $('.todo-list');
  const input = $('.w-input');
  let todos = load();

  const save = () => localStorage.setItem(KEY, JSON.stringify(todos));
  const notify = (event) => inTauri && emit(event).catch(() => {});

  function render() {
    const done = todos.filter((t) => t.done).length;
    $('.w-count').textContent = `${done}/${todos.length}`;
    $('.w-progress i').style.width = todos.length ? `${(done / todos.length) * 100}%` : '0%';
    $('.todo-clear').hidden = done === 0;

    list.replaceChildren();
    if (!todos.length) {
      const empty = document.createElement('li');
      empty.className = 'todo-empty';
      empty.textContent = 'Belum ada tugas. Yuk tulis satu!';
      list.append(empty);
      return;
    }
    for (const t of todos) {
      const li = document.createElement('li');
      li.className = `todo-item${t.done ? ' done' : ''}`;
      li.dataset.id = t.id;

      const check = document.createElement('button');
      check.className = 'todo-check';
      check.type = 'button';
      check.title = t.done ? 'Tandai belum selesai' : 'Tandai selesai';

      const text = document.createElement('span');
      text.className = 'todo-text';
      text.textContent = t.text; // textContent: aman dari HTML

      const del = document.createElement('button');
      del.className = 'todo-del';
      del.type = 'button';
      del.title = 'Hapus';
      del.textContent = 'x';

      li.append(check, text, del);
      list.append(li);
    }
  }

  $('.todo-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    todos.push({ id: Date.now(), text, done: false });
    input.value = '';
    save();
    render();
    list.lastElementChild?.scrollIntoView({ block: 'nearest' });
  });

  list.addEventListener('click', (e) => {
    const li = e.target.closest('.todo-item');
    if (!li) return;
    const t = todos.find((x) => String(x.id) === li.dataset.id);
    if (!t) return;

    if (e.target.closest('.todo-del')) {
      todos = todos.filter((x) => x !== t);
    } else {
      t.done = !t.done;
      if (t.done) notify(todos.every((x) => x.done) ? 'todo-all-done' : 'todo-done');
    }
    save();
    render();
  });

  $('.todo-clear').addEventListener('click', () => {
    todos = todos.filter((t) => !t.done);
    save();
    render();
  });

  // Kalau diubah dari jendela lain (nanti), ikut segarkan.
  addEventListener('storage', (e) => {
    if (e.key === KEY) {
      todos = load();
      render();
    }
  });

  render();
  dockToSlot('todo');
}
