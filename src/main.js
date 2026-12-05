import '@fontsource/press-start-2p';
import './style.css';
import { getCurrentWindow } from '@tauri-apps/api/window';

// Satu halaman untuk semua jendela; isi ditentukan dari label jendela Tauri.
// Di browser biasa (tanpa Tauri) pakai ?view=pet-spacy / ?view=pet-kitty untuk pratinjau.
function currentView() {
  if ('__TAURI_INTERNALS__' in window) return getCurrentWindow().label;
  return new URLSearchParams(location.search).get('view') ?? 'wallpaper';
}

const view = currentView();
const root = document.getElementById('app');

if (view.startsWith('pet-')) {
  document.documentElement.dataset.view = 'pet';
  import('./pet/index.js').then((m) => m.mountPet(root, view.slice(4)));
} else if (view === 'todo') {
  document.documentElement.dataset.view = 'widget';
  import('./widgets/todo.js').then((m) => m.mountTodo(root));
} else if (view === 'calendar') {
  document.documentElement.dataset.view = 'widget';
  import('./widgets/calendar.js').then((m) => m.mountCalendar(root));
} else if (view === 'notes') {
  document.documentElement.dataset.view = 'widget';
  import('./widgets/notes.js').then((m) => m.mountNotes(root));
} else if (view === 'pomodoro') {
  document.documentElement.dataset.view = 'widget';
  import('./widgets/pomodoro.js').then((m) => m.mountPomodoro(root));
} else {
  document.documentElement.dataset.view = view;
  import('./wallpaper/index.js').then((m) => m.mountWallpaper(root));
}
