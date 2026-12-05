//! Trik Win32 untuk menanam jendela di lapisan desktop (di belakang ikon),
//! seperti yang dilakukan Wallpaper Engine / Lively.
//!
//! Struktur desktop Windows:
//! - Windows 10 / 11 lama : Progman → (pesan 0x052C) → muncul WorkerW top-level
//!   di belakang jendela yang berisi SHELLDLL_DefView (ikon). Wallpaper jadi anak WorkerW itu.
//! - Windows 11 24H2+     : WorkerW dan SHELLDLL_DefView sama-sama anak Progman.
//!   Wallpaper jadi anak Progman, diselipkan di antara DefView (atas) dan WorkerW (bawah).

use std::ffi::c_void;

use windows::core::{w, PCWSTR};
use windows::Win32::Foundation::{COLORREF, HWND, LPARAM, RECT, WPARAM};
use windows::Win32::UI::WindowsAndMessaging::{
    FindWindowExW, FindWindowW, GetSystemMetrics, GetWindowLongW, SendMessageTimeoutW,
    SetLayeredWindowAttributes, SetParent, SetWindowLongPtrW, SetWindowLongW, SetWindowPos,
    SystemParametersInfoW, GWLP_HWNDPARENT, GWL_EXSTYLE, GWL_STYLE, LWA_ALPHA, SMTO_NORMAL, SM_CXSCREEN, SM_CYSCREEN, SM_XVIRTUALSCREEN,
    SM_YVIRTUALSCREEN, SPIF_UPDATEINIFILE, SPI_GETDESKWALLPAPER, SPI_GETWORKAREA, SPI_SETDESKWALLPAPER,
    SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER, SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS,
    WS_CAPTION, WS_CHILD, WS_EX_APPWINDOW, WS_EX_LAYERED, WS_EX_TOOLWINDOW, WS_MAXIMIZEBOX,
    WS_MINIMIZEBOX, WS_POPUP, WS_SYSMENU, WS_THICKFRAME,
};

/// Pesan tak resmi ke Progman yang menyuruh Explorer menyiapkan WorkerW.
const SPAWN_WORKERW: u32 = 0x052C;

fn hwnd(raw: isize) -> HWND {
    HWND(raw as *mut c_void)
}

fn find(parent: Option<HWND>, after: Option<HWND>, class: PCWSTR) -> Option<HWND> {
    unsafe { FindWindowExW(parent, after, class, PCWSTR::null()) }
        .ok()
        .filter(|h| !h.is_invalid())
}

struct Shell {
    progman: HWND,
    defview: Option<HWND>,
    workerw: Option<HWND>,
    /// true = tata letak Windows 11 24H2+ (WorkerW di dalam Progman).
    raised: bool,
}

fn locate_shell() -> Result<Shell, String> {
    let progman = unsafe { FindWindowW(w!("Progman"), PCWSTR::null()) }
        .map_err(|e| format!("Progman tidak ditemukan: {e}"))?;

    unsafe {
        let mut res = 0usize;
        let _ = SendMessageTimeoutW(progman, SPAWN_WORKERW, WPARAM(0xD), LPARAM(0x1), SMTO_NORMAL, 1000, Some(&mut res));
        let _ = SendMessageTimeoutW(progman, SPAWN_WORKERW, WPARAM(0), LPARAM(0), SMTO_NORMAL, 1000, Some(&mut res));
    }

    // Windows 11 24H2+
    if let Some(workerw) = find(Some(progman), None, w!("WorkerW")) {
        let defview = find(Some(progman), None, w!("SHELLDLL_DefView"));
        return Ok(Shell { progman, defview, workerw: Some(workerw), raised: true });
    }

    // Tata letak lama: cari jendela top-level yang memuat ikon, WorkerW tepat sesudahnya.
    let mut cur = None;
    while let Some(top) = find(None, cur, PCWSTR::null()) {
        if find(Some(top), None, w!("SHELLDLL_DefView")).is_some() {
            let workerw = find(None, Some(top), w!("WorkerW"));
            return Ok(Shell { progman, defview: None, workerw, raised: false });
        }
        cur = Some(top);
    }
    Err("Lapisan ikon desktop (SHELLDLL_DefView) tidak ditemukan".into())
}

/// Posisi layar utama, relatif terhadap pojok kiri-atas virtual screen (koordinat induk).
fn primary_rect() -> (i32, i32, i32, i32) {
    unsafe {
        (
            -GetSystemMetrics(SM_XVIRTUALSCREEN),
            -GetSystemMetrics(SM_YVIRTUALSCREEN),
            GetSystemMetrics(SM_CXSCREEN),
            GetSystemMetrics(SM_CYSCREEN),
        )
    }
}

/// Tanam jendela (HWND mentah) sebagai wallpaper di belakang ikon desktop.
pub fn embed_wallpaper(raw: isize) -> Result<(), String> {
    let me = hwnd(raw);
    let shell = locate_shell()?;
    let (x, y, w, h) = primary_rect();

    unsafe {
        // Ubah jadi jendela anak tanpa bingkai.
        let strip = WS_POPUP.0 | WS_CAPTION.0 | WS_THICKFRAME.0 | WS_SYSMENU.0 | WS_MAXIMIZEBOX.0 | WS_MINIMIZEBOX.0;
        let style = (GetWindowLongW(me, GWL_STYLE) as u32 & !strip) | WS_CHILD.0;
        SetWindowLongW(me, GWL_STYLE, style as i32);

        let mut ex = (GetWindowLongW(me, GWL_EXSTYLE) as u32 | WS_EX_TOOLWINDOW.0) & !WS_EX_APPWINDOW.0;
        if shell.raised {
            ex |= WS_EX_LAYERED.0; // dibutuhkan agar tampil di bawah ikon pada 24H2+
        }
        SetWindowLongW(me, GWL_EXSTYLE, ex as i32);
        if shell.raised {
            let _ = SetLayeredWindowAttributes(me, COLORREF(0), 255, LWA_ALPHA);
        }

        // Catatan: SetParent mengembalikan induk lama (NULL untuk jendela top-level),
        // yang oleh crate `windows` dianggap error. Jadi hasilnya sengaja diabaikan.
        if shell.raised {
            let _ = SetParent(me, Some(shell.progman));
            SetWindowPos(me, shell.defview, x, y, w, h, SWP_NOACTIVATE)
                .map_err(|e| format!("SetWindowPos: {e}"))?;
            if let Some(workerw) = shell.workerw {
                let _ = SetWindowPos(workerw, Some(me), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
            }
        } else {
            let parent = shell.workerw.unwrap_or(shell.progman);
            let _ = SetParent(me, Some(parent));
            SetWindowPos(me, None, x, y, w, h, SWP_NOACTIVATE | SWP_NOZORDER)
                .map_err(|e| format!("SetWindowPos: {e}"))?;
        }
    }
    Ok(())
}

/// Area kerja layar utama (layar dikurangi taskbar), dalam pixel fisik: (x, y, lebar, tinggi).
pub fn work_area() -> (i32, i32, i32, i32) {
    let mut r = RECT::default();
    unsafe {
        let _ = SystemParametersInfoW(
            SPI_GETWORKAREA,
            0,
            Some(&mut r as *mut RECT as *mut c_void),
            SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0),
        );
    }
    (r.left, r.top, r.right - r.left, r.bottom - r.top)
}

/// Jadikan "tool window": tidak muncul di taskbar maupun Alt+Tab.
pub fn make_tool_window(raw: isize) {
    let me = hwnd(raw);
    unsafe {
        let ex = (GetWindowLongW(me, GWL_EXSTYLE) as u32 | WS_EX_TOOLWINDOW.0) & !WS_EX_APPWINDOW.0;
        SetWindowLongW(me, GWL_EXSTYLE, ex as i32);
    }
}

/// Tempelkan widget ke desktop: pemiliknya dijadikan Progman, sehingga jendela
/// selalu di atas wallpaper tapi di bawah aplikasi lain, dan tidak ikut hilang saat Win+D.
pub fn pin_to_desktop(raw: isize) {
    make_tool_window(raw);
    if let Ok(progman) = unsafe { FindWindowW(w!("Progman"), PCWSTR::null()) } {
        unsafe {
            SetWindowLongPtrW(hwnd(raw), GWLP_HWNDPARENT, progman.0 as isize);
        }
    }
}

/// Pasang ulang wallpaper bawaan Windows, supaya desktop tidak menyisakan
/// gambar lama/hitam setelah aplikasi ditutup.
pub fn refresh_system_wallpaper() {
    let mut buf = [0u16; 260];
    unsafe {
        if SystemParametersInfoW(
            SPI_GETDESKWALLPAPER,
            buf.len() as u32,
            Some(buf.as_mut_ptr() as *mut c_void),
            SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0),
        )
        .is_ok()
        {
            let _ = SystemParametersInfoW(SPI_SETDESKWALLPAPER, 0, Some(buf.as_mut_ptr() as *mut c_void), SPIF_UPDATEINIFILE);
        }
    }
}
