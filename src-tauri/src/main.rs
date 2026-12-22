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

            // Populate config directory and load persisted blocks
            if let Ok(dir) = app.path().config_dir() {
                let mut config_dir = state.config_dir.lock().unwrap();
                *config_dir = Some(dir.clone());
                drop(config_dir);

                let blocks = state::AppState::load_blocks(&dir);
                let mut blocks_lock = state.blocks.lock().unwrap();
                for block in blocks.values() {
                    blocks_lock.insert(block.id.clone(), block.clone());
                }
                drop(blocks_lock);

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
            commands::reorder_blocks,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
