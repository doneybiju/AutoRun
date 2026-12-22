mod commands;
mod runner;
mod state;

use tauri::{Manager, State};
use crate::state::AppState;

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(state::AppState::default())
        .setup(|app| {
            let state: State<'_, AppState> = app.state();
            state.ensure_default_blocks();

            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::list_blocks,
            commands::get_block,
            commands::create_block,
            commands::save_block,
            commands::update_block,
            commands::delete_block,
            commands::run_block,
            commands::stop_block,
            commands::check_block,
            commands::detect_stop_functions,
            commands::detect_start_functions,
            commands::run_function,
            commands::stop_function,
            commands::pick_ps1_file,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
