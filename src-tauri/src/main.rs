#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod runner;
mod state;

use std::sync::atomic::Ordering;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Manager, State, WindowEvent,
};
use crate::state::AppState;

fn show_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(state::AppState::default())
        .setup(|app| {
            let state: State<'_, AppState> = app.state();
            state.ensure_default_blocks();

            // Populate config directory and load persisted blocks
            if let Ok(dir) = app.path().config_dir() {
                let mut config_dir = state.config_dir.lock().unwrap();
                *config_dir = Some(dir.clone());
                drop(config_dir);

                match state::AppState::load_blocks(&dir) {
                    Ok(blocks) => {
                        let mut blocks_lock = state.blocks.lock().unwrap();
                        for block in blocks.values() {
                            blocks_lock.insert(block.id.clone(), block.clone());
                        }
                    }
                    Err(err) => {
                        eprintln!("Failed to load blocks.json: {err}");
                        *state.load_error.lock().unwrap() = Some(err);
                    }
                }

                // Auto-start blocks marked with auto_start
                let blocks = state.blocks.lock().unwrap();
                let auto_start_blocks: Vec<crate::state::Block> = blocks
                    .values()
                    .filter(|b| b.auto_start)
                    .cloned()
                    .collect();
                drop(blocks);

                for block in auto_start_blocks {
                    let _ = crate::commands::start_block_inner(&state, &block);
                }
            }

            let show_item = MenuItem::with_id(app, "tray_show", "Show AutoRun", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "tray_quit", "Quit AutoRun", true, None::<&str>)?;
            let tray_menu = Menu::with_items(app, &[&show_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::with_id("autorun-tray")
                .menu(&tray_menu)
                .tooltip("AutoRun — Process & automation launcher")
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "tray_show" => show_main_window(app),
                    "tray_quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main_window(tray.app_handle());
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }
            tray_builder.build(app)?;

            show_main_window(app.handle());

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let state: State<'_, AppState> = window.state();
                if state.minimize_to_tray.load(Ordering::Relaxed) {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_config_error,
            commands::list_blocks,
            commands::get_block,
            commands::create_block,
            commands::save_block,
            commands::update_block,
            commands::delete_block,
            commands::run_block,
            commands::stop_block,
            commands::check_block,
            commands::set_auto_start,
            commands::set_minimize_to_tray,
            commands::get_launch_at_startup,
            commands::set_launch_at_startup,
            commands::detect_stop_functions,
            commands::detect_start_functions,
            commands::run_function,
            commands::stop_function,
            commands::pick_ps1_file,
            commands::save_sample_ps1,
            commands::get_block_logs,
            commands::clear_block_logs,
            commands::export_blocks_json,
            commands::preview_import_blocks_json,
            commands::confirm_import_blocks,
            commands::reorder_blocks,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
