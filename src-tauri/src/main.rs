// Sembunyikan jendela konsol di build release.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    desktop_ku_lib::run()
}
