#[cfg(windows)]
mod desktop;

use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::TrayIconBuilder,
    AppHandle, Manager, WebviewWindow,
};

#[derive(serde::Serialize)]
struct WorkArea {
    x: i32,
    y: i32,
    width: i32,
    height: i32,
}

/// Area layar di atas taskbar (pixel fisik), dipakai kucing untuk tahu di mana "lantai".
#[tauri::command]
fn work_area() -> WorkArea {
    #[cfg(windows)]
    let (x, y, width, height) = desktop::work_area();
    #[cfg(not(windows))]
    let (x, y, width, height) = (0, 0, 1280, 720);
    WorkArea { x, y, width, height }
}

#[cfg(windows)]
fn raw_hwnd(win: &WebviewWindow) -> Option<isize> {
    match win.hwnd() {
        Ok(h) => Some(h.0 as isize),
        Err(e) => {
            eprintln!("[desktop-ku] HWND tidak didapat: {e}");
            None
        }
    }
}

/// Tanam jendela "wallpaper" ke belakang ikon desktop lalu tampilkan.
fn attach_wallpaper(app: &AppHandle) {
    let Some(win) = app.get_webview_window("wallpaper") else {
        return;
    };

    #[cfg(windows)]
    {
        let Some(raw) = raw_hwnd(&win) else { return };
        if let Err(e) = desktop::embed_wallpaper(raw) {
            // Jangan tampilkan sebagai jendela biasa: nanti menutupi seluruh layar.
            eprintln!("[desktop-ku] Gagal menanam wallpaper: {e}");
            return;
        }
    }

    let _ = win.show();
}

/// Tampilkan kucing (jendela kecil transparan yang selalu di atas).
fn show_pet(app: &AppHandle) {
    let Some(win) = app.get_webview_window("pet") else {
        return;
    };
    #[cfg(windows)]
    if let Some(raw) = raw_hwnd(&win) {
        desktop::make_tool_window(raw);
    }
    let _ = win.show();
}

fn toggle_pet(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("pet") {
        if win.is_visible().unwrap_or(false) {
            let _ = win.hide();
        } else {
            let _ = win.show();
        }
    }
}

fn quit(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("wallpaper") {
        let _ = win.destroy();
    }
    #[cfg(windows)]
    desktop::refresh_system_wallpaper();
    app.exit(0);
}

fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let pet = MenuItem::with_id(app, "pet", "Tampilkan/Sembunyikan Kucing", true, None::<&str>)?;
    let reattach = MenuItem::with_id(app, "reattach", "Pasang Ulang Wallpaper", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let exit = MenuItem::with_id(app, "quit", "Keluar", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&pet, &reattach, &sep, &exit])?;

    let mut tray = TrayIconBuilder::with_id("main")
        .tooltip("Desktop Ku")
        .menu(&menu)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "pet" => toggle_pet(app),
            "reattach" => attach_wallpaper(app),
            "quit" => quit(app),
            _ => {}
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![work_area])
        .setup(|app| {
            build_tray(app.handle())?;
            attach_wallpaper(app.handle());
            show_pet(app.handle());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("gagal menjalankan Desktop Ku");
}
