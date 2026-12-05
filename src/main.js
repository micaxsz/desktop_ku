import '@fontsource/press-start-2p';
import './style.css';
import { getCurrentWindow } from '@tauri-apps/api/window';

// Satu halaman untuk semua jendela; isi ditentukan dari label jendela Tauri.
// Di browser biasa (tanpa Tauri) pakai ?view=pet untuk pratinjau.
function currentView() {
  if ('__TAURI_INTERNALS__' in window) return getCurrentWindow().label;
  return new URLSearchParams(location.search).get('view') ?? 'wallpaper';
}

const view = currentView();
document.documentElement.dataset.view = view;
const root = document.getElementById('app');

if (view === 'pet') {
  import('./pet/index.js').then((m) => m.mountPet(root));
} else {
  import('./wallpaper/index.js').then((m) => m.mountWallpaper(root));
}
