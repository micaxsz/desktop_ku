// Menempatkan jendela widget tepat di kotak rak wallpaper.
// Wallpaper mengirim event "wallpaper-slots" berisi posisi tiap kotak (pixel fisik).
import { getCurrentWindow, PhysicalPosition, PhysicalSize } from '@tauri-apps/api/window';
import { emit, listen } from '@tauri-apps/api/event';

export async function dockToSlot(slotId) {
  if (!('__TAURI_INTERNALS__' in window)) return;
  const win = getCurrentWindow();
  let shown = false;

  const show = () => {
    if (shown) return;
    shown = true;
    win.show();
  };

  await listen('wallpaper-slots', async ({ payload }) => {
    const r = payload?.[slotId];
    if (!r) return;
    await win.setSize(new PhysicalSize(r.w, r.h));
    await win.setPosition(new PhysicalPosition(r.x, r.y));
    show();
  });

  // Minta posisi (kalau wallpaper sudah siap duluan), dan tetap tampil
  // walau wallpaper tidak menjawab (misalnya gagal ditanam).
  await emit('wallpaper-slots-request');
  setTimeout(show, 4000);
}
