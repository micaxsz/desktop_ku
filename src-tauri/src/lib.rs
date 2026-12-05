#[cfg(windows)]
mod desktop;
mod gcal;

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

/// Label jendela kucing-kucingku (lihat tauri.conf.json).
const PETS: [&str; 2] = ["pet-spacy", "pet-kitty"];

/// Tampilkan semua kucing (jendela kecil transparan yang selalu di atas).
fn show_pets(app: &AppHandle) {
    for label in PETS {
        let Some(win) = app.get_webview_window(label) else {
            continue;
        };
        #[cfg(windows)]
        if let Some(raw) = raw_hwnd(&win) {
            desktop::make_tool_window(raw);
        }
        let _ = win.show();
    }
}

/// Widget di rak wallpaper. Jendelanya menampilkan diri sendiri setelah
/// tahu posisi kotak raknya (lihat src/widgets/dock.js).
const WIDGETS: [&str; 4] = ["todo", "calendar", "notes", "pomodoro"];

fn pin_widgets(app: &AppHandle) {
    for label in WIDGETS {
        let Some(win) = app.get_webview_window(label) else {
            continue;
        };
        #[cfg(windows)]
        if let Some(raw) = raw_hwnd(&win) {
            desktop::pin_to_desktop(raw);
        }
        #[cfg(not(windows))]
        let _ = win;
    }
}

fn toggle(app: &AppHandle, labels: &[&str]) {
    let visible = labels
        .iter()
        .filter_map(|l| app.get_webview_window(l))
        .any(|w| w.is_visible().unwrap_or(false));
    for label in labels {
        if let Some(win) = app.get_webview_window(label) {
            let _ = if visible { win.hide() } else { win.show() };
        }
    }
}

fn toggle_pet(app: &AppHandle, label: &str) {
    toggle(app, &[label]);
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
    let spacy = MenuItem::with_id(app, "pet-spacy", "Tampilkan/Sembunyikan Spacy", true, None::<&str>)?;
    let kitty = MenuItem::with_id(app, "pet-kitty", "Tampilkan/Sembunyikan Kitty", true, None::<&str>)?;
    let widgets = MenuItem::with_id(app, "widgets", "Tampilkan/Sembunyikan Widget", true, None::<&str>)?;
    let reattach = MenuItem::with_id(app, "reattach", "Pasang Ulang Wallpaper", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let exit = MenuItem::with_id(app, "quit", "Keluar", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&spacy, &kitty, &widgets, &reattach, &sep, &exit])?;

    let mut tray = TrayIconBuilder::with_id("main")
        .tooltip("Desktop Ku")
        .menu(&menu)
        .on_menu_event(|app, event| match event.id.as_ref() {
            id @ ("pet-spacy" | "pet-kitty") => toggle_pet(app, id),
            "widgets" => toggle(app, &WIDGETS),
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
        .invoke_handler(tauri::generate_handler![
            work_area,
            gcal::gcal_status,
            gcal::gcal_connect,
            gcal::gcal_disconnect,
            gcal::gcal_events,
            gcal::gcal_add_event,
        ])
        // Alt+F4 jangan sampai menghancurkan jendela; cukup disembunyikan.
        // Keluar sungguhan lewat menu tray.
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .setup(|app| {
            build_tray(app.handle())?;
            attach_wallpaper(app.handle());
            pin_widgets(app.handle());
            show_pets(app.handle());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("gagal menjalankan Desktop Ku");
}
