use tauri::State;
use tauri_plugin_dialog::DialogExt;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use serde::Deserialize;
use crate::runner::Runner;
use crate::state::{AppState, Block, BlockStatus, ServiceStatus};

fn ensure_script_exists(script_path: &str) -> Result<(), String> {
    let trimmed = script_path.trim();
    if trimmed.is_empty() {
        return Err("Script path is empty. Edit the block and select a valid .ps1 file.".to_string());
    }
    if !Path::new(trimmed).is_file() {
        return Err(format!(
            "Script file not found on disk: \"{}\". It may have been moved, renamed, or deleted.",
            trimmed
        ));
    }
    Ok(())
}

fn config_dir(state: &AppState) -> Result<PathBuf, String> {
    state
        .config_dir
        .lock()
        .unwrap()
        .clone()
        .ok_or_else(|| "Config directory not initialized".to_string())
}

fn persist_blocks(state: &AppState) -> Result<(), String> {
    let cd = config_dir(state)?;
    let blocks = state.blocks.lock().unwrap();
    AppState::save_blocks(&cd, &blocks)
}

pub fn start_block_inner(state: &AppState, block: &Block) -> Result<(), String> {
    if block.is_command() {
        let cmd = block.command.as_deref().unwrap_or("").trim();
        if cmd.is_empty() {
            return Err("Command is empty. Edit the block to enter a command.".to_string());
        }
        {
            let mut services = state.services.lock().unwrap();
            if let Some(h) = services.get(&block.id) {
                if Runner::is_running(h.pid) {
                    return Err(format!("\"{}\" is already running", block.name));
                }
                services.remove(&block.id);
            }
        }
        let log_key = block.log_key();
        state.append_log(&log_key, "Action", &format!("Running command: {}", cmd));
        let log_buf = state.log_buffer_for(&log_key);
        let status_arc = Arc::new(Mutex::new(ServiceStatus::Starting));
        let handle = Runner::spawn_shell_command(
            cmd,
            block.working_dir.as_deref(),
            status_arc,
            Some(log_buf),
        )?;
        let mut services = state.services.lock().unwrap();
        services.insert(block.id.clone(), handle);
        return Ok(());
    }

    ensure_script_exists(&block.script_path)?;

    // Check if script has any Start-* functions before attempting to run
    let detect_command = format!(
        "$File = '{}'; $AST = [System.Management.Automation.Language.Parser]::ParseFile($File,[ref]$null,[ref]$null); $Funcs = $AST.FindAll({{ param($Node) $Node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $Node.Name -match '^Start-.+' }}, $true); if ($Funcs.Count -gt 0) {{ 'HAS_START' }} else {{ 'NO_START' }}",
        block.script_path.replace("'", "''")
    );
    let detection = match Runner::execute_ps_command(&detect_command) {
        Ok(out) => out.trim().to_string(),
        Err(e) => return Err(format!("Failed to detect start functions in script {}: {}", block.script_path, e)),
    };
    if detection == "NO_START" {
        return Err(format!("No Start function found in script: {}", block.script_path));
    }

    state.append_log(&block.script_path, "Action", &format!("Running block \"{}\"", block.name));
    let log_buf = state.log_buffer_for(&block.script_path);
    let status_arc = Arc::new(Mutex::new(ServiceStatus::Starting));
    // Explicitly pass -Action Run for public-facing consistency
    let run_args = vec!["-Action".to_string(), "Run".to_string()];
    let handle = Runner::spawn_ps1_args(&block.script_path, &run_args, status_arc, Some(log_buf))?;

    let mut services = state.services.lock().unwrap();
    services.insert(block.id.clone(), handle);

    Ok(())
}

#[tauri::command]
pub fn list_blocks(state: State<'_, AppState>) -> Result<Vec<BlockStatus>, String> {
    let mut blocks = {
        let b = state.blocks.lock().unwrap();
        b.values().cloned().collect::<Vec<Block>>()
    };
    // Sort by order field so the dashboard displays blocks in the user's chosen order
    blocks.sort_by_key(|b| b.order);

    let services = state.services.lock().unwrap();

    let mut result = Vec::new();
    for block in blocks {
        let is_cmd = block.is_command();
        let handle = services.get(&block.id);
        let status = if let Some(h) = handle {
            let st = h.status.lock().unwrap().clone();
            if (st == ServiceStatus::Running || st == ServiceStatus::Active) && Runner::is_running(h.pid) {
                if is_cmd { ServiceStatus::Active } else { ServiceStatus::Running }
            } else {
                if is_cmd { ServiceStatus::Inactive } else { ServiceStatus::Stopped }
            }
        } else if is_cmd {
            ServiceStatus::Inactive
        } else {
            ServiceStatus::Stopped
        };

        let check_output = if is_cmd {
            Some(if status == ServiceStatus::Active {
                "Command: Running".to_string()
            } else {
                "Command: Stopped".to_string()
            })
        } else {
            None
        };

        result.push(BlockStatus {
            id: block.id,
            name: block.name,
            script_path: block.script_path.clone(),
            kind: block.kind.clone(),
            command: block.command.clone(),
            working_dir: block.working_dir.clone(),
            status,
            check_output,
            auto_start: block.auto_start,
            order: block.order,
            script_exists: if is_cmd { true } else { Path::new(block.script_path.trim()).is_file() },
        });
    }

    Ok(result)
}

#[tauri::command]
pub fn get_block(state: State<'_, AppState>, id: String) -> Result<Option<Block>, String> {
    let blocks = state.blocks.lock().unwrap();
    Ok(blocks.get(&id).cloned())
}

#[tauri::command]
pub fn create_block(state: State<'_, AppState>, block: Block) -> Result<(), String> {
    let mut blocks = state.blocks.lock().unwrap();
    if blocks.contains_key(&block.id) {
        return Err(format!("Block {} already exists", block.id));
    }
    let block = block.clone();
    blocks.insert(block.id.clone(), block.clone());
    drop(blocks);
    persist_blocks(&state)?;
    Ok(())
}

#[tauri::command]
pub fn save_block(state: State<'_, AppState>, block: Block) -> Result<(), String> {
    let mut blocks = state.blocks.lock().unwrap();
    blocks.insert(block.id.clone(), block.clone());
    let block = block.clone();
    drop(blocks);
    persist_blocks(&state)?;
    Ok(())
}

#[tauri::command]
pub fn update_block(state: State<'_, AppState>, block: Block) -> Result<(), String> {
    let mut blocks = state.blocks.lock().unwrap();
    if !blocks.contains_key(&block.id) {
        return Err(format!("Block {} not found", block.id));
    }
    let block = block.clone();
    blocks.insert(block.id.clone(), block.clone());
    drop(blocks);
    persist_blocks(&state)?;
    Ok(())
}

#[tauri::command]
pub fn delete_block(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let mut blocks = state.blocks.lock().unwrap();
    blocks.remove(&id);
    drop(blocks);
    let mut services = state.services.lock().unwrap();
    if let Some(h) = services.remove(&id) {
        Runner::stop(h);
    }
    persist_blocks(&state)?;
    Ok(())
}

#[tauri::command]
pub fn run_block(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let block = {
        let blocks = state.blocks.lock().unwrap();
        blocks.get(&id).cloned().ok_or_else(|| format!("Block {} not found", id))?
    };
    start_block_inner(&state, &block)
}

#[tauri::command]
pub fn set_auto_start(state: State<'_, AppState>, id: String, auto_start: bool) -> Result<(), String> {
    let mut blocks = state.blocks.lock().unwrap();
    let block = blocks
        .get_mut(&id)
        .ok_or_else(|| format!("Block {} not found", id))?;
    block.auto_start = auto_start;
    let block = block.clone();
    drop(blocks);
    persist_blocks(&state)?;
    Ok(())
}

#[tauri::command]
pub async fn stop_block(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let block = {
        let blocks = state.blocks.lock().unwrap();
        blocks.get(&id).cloned().ok_or_else(|| format!("Block {} not found", id))?
    };

    let log_key = block.log_key();
    state.append_log(&log_key, "Action", &format!("Stopping block \"{}\"", block.name));
    let log_buf = state.log_buffer_for(&log_key);

    if !block.is_command() {
        let script_path = block.script_path.clone();
        tauri::async_runtime::spawn_blocking(move || {
            if let Err(err) = ensure_script_exists(&script_path) {
                for line in err.lines() {
                    let t = line.trim_end();
                    if !t.is_empty() {
                        AppState::push_log_line(&log_buf, format!("[stderr] {t}"));
                    }
                }
            } else {
                // Dynamically detect and invoke all Stop-* functions in the script, plus Invoke-Stopper if present
                let command_text = format!(
                    r#"$File = '{}'; if (Test-Path $File) {{ . $File; $AST = [System.Management.Automation.Language.Parser]::ParseFile($File,[ref]$null,[ref]$null); $Funcs = $AST.FindAll({{ param($Node) $Node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $Node.Name -match '^Stop-.+' }}, $true); foreach ($f in $Funcs) {{ & $f.Name }}; if (Get-Command Invoke-Stopper -ErrorAction SilentlyContinue) {{ Invoke-Stopper }} }}"#,
                    script_path.replace("'", "''")
                );
                match Runner::execute_ps_command(&command_text) {
                    Ok(out) => {
                        for line in out.lines() {
                            let t = line.trim_end();
                            if !t.is_empty() {
                                AppState::push_log_line(&log_buf, format!("[stdout] {t}"));
                            }
                        }
                    }
                    Err(err) => {
                        for line in err.lines() {
                            let t = line.trim_end();
                            if !t.is_empty() {
                                AppState::push_log_line(&log_buf, format!("[stderr] {t}"));
                            }
                        }
                    }
                }
            }
        })
        .await
        .map_err(|e| format!("Task join error: {e}"))?;
    }

    let mut services = state.services.lock().unwrap();
    if let Some(h) = services.remove(&id) {
        Runner::stop(h);
    }

    Ok(())
}

#[tauri::command]
pub async fn check_block(state: State<'_, AppState>, id: String) -> Result<BlockStatus, String> {
    let block = {
        let blocks = state.blocks.lock().unwrap();
        blocks.get(&id).cloned().ok_or_else(|| format!("Block {} not found", id))?
    };

    if block.is_command() {
        let is_alive = {
            let mut services = state.services.lock().unwrap();
            if let Some(h) = services.get(&block.id) {
                if Runner::is_running(h.pid) {
                    true
                } else {
                    services.remove(&block.id);
                    false
                }
            } else {
                false
            }
        };
        return Ok(BlockStatus {
            id: block.id,
            name: block.name,
            script_path: block.script_path.clone(),
            kind: block.kind.clone(),
            command: block.command.clone(),
            working_dir: block.working_dir.clone(),
            status: if is_alive { ServiceStatus::Active } else { ServiceStatus::Inactive },
            check_output: Some(if is_alive { "Command: Running".to_string() } else { "Command: Stopped".to_string() }),
            auto_start: block.auto_start,
            order: block.order,
            script_exists: true,
        });
    }

    let script_exists = Path::new(block.script_path.trim()).is_file();
    if !script_exists {
        let msg = format!(
            "Error: Script file not found on disk: \"{}\". It may have been moved, renamed, or deleted.",
            block.script_path
        );
        state.append_log(&block.script_path, "stderr", &msg);
        return Ok(BlockStatus {
            id: block.id,
            name: block.name,
            script_path: block.script_path.clone(),
            kind: block.kind.clone(),
            command: block.command.clone(),
            working_dir: block.working_dir.clone(),
            status: ServiceStatus::Failed,
            check_output: Some(msg),
            auto_start: block.auto_start,
            order: block.order,
            script_exists: false,
        });
    }

    let log_buf = state.log_buffer_for(&block.script_path);
    let script_path = block.script_path.clone();
    let output = tauri::async_runtime::spawn_blocking(move || {
        let check_args = vec!["-Action".to_string(), "status".to_string()];
        match Runner::execute_sync_ps1(&script_path, &check_args) {
            Ok(out) => out,
            Err(e) => {
                AppState::push_log_line(&log_buf, format!("[stderr] Check error: {e}"));
                format!("Error: {e}")
            }
        }
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?;

    // Robust status parsing for public release
    let lower = output.to_lowercase();

    // 1. Check for explicit JSON status if the user wants to be structured
    // Expected: { "status": "Active" }
    #[derive(Deserialize)]
    struct StatusJson { status: String }
    let status = if let Ok(json) = serde_json::from_str::<StatusJson>(&output) {
        match json.status.to_lowercase().as_str() {
            "active" | "running" | "online" | "up" => ServiceStatus::Active,
            "semi" | "semiactive" | "partial" | "degraded" | "starting" => ServiceStatus::SemiActive,
            "failed" | "error" => ServiceStatus::Failed,
            _ => ServiceStatus::Inactive,
        }
    } else {
        // 2. Fallback to broad keyword scanning
        let mut lines = lower.lines().map(|s| s.trim());

        // Scan for "Active", "Running", etc. as standalone words or status lines
        if lines.clone().any(|l| {
            l == "active" || l == "running" || l == "online" || l == "up" ||
                l.starts_with("status: active") || l.starts_with("status: running")
        }) {
            ServiceStatus::Active
        } else if lines.clone().any(|l| {
            l.contains("semi") || l.contains("partial") || l.contains("degraded") || l.contains("starting") ||
                l.starts_with("status: semi") || l.starts_with("status: partial")
        }) {
            ServiceStatus::SemiActive
        } else if lines.any(|l| l == "failed" || l.contains("error:") || l.starts_with("status: failed")) {
            ServiceStatus::Failed
        } else {
            ServiceStatus::Inactive
        }
    };

    Ok(BlockStatus {
        id: block.id,
        name: block.name,
        script_path: block.script_path.clone(),
        kind: block.kind.clone(),
        command: block.command.clone(),
        working_dir: block.working_dir.clone(),
        status,
        check_output: Some(output),
        auto_start: block.auto_start,
        order: block.order,
        script_exists: true,
    })
}

#[tauri::command]
pub async fn detect_start_functions(script_path: String) -> Result<Vec<String>, String> {
    ensure_script_exists(&script_path)?;
    tauri::async_runtime::spawn_blocking(move || {
        let command_text = format!(
            "$File = '{}'; $AST = [System.Management.Automation.Language.Parser]::ParseFile($File,[ref]$null,[ref]$null); $Funcs = $AST.FindAll({{ param($Node) $Node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $Node.Name -match '^Start-.+' }}, $true); $Names = @($Funcs | ForEach-Object {{ $_.Name -replace '^Start-', '' }}); $Names | ConvertTo-Json",
            script_path.replace("'", "''")
        );
        let output = Runner::execute_ps_command(&command_text)?;
        let names: Vec<String> = serde_json::from_str(&output).unwrap_or_default();
        Ok(names)
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

#[tauri::command]
pub async fn detect_stop_functions(script_path: String) -> Result<Vec<String>, String> {
    ensure_script_exists(&script_path)?;
    tauri::async_runtime::spawn_blocking(move || {
        let command_text = format!(
            "$File = '{}'; $AST = [System.Management.Automation.Language.Parser]::ParseFile($File,[ref]$null,[ref]$null); $Funcs = $AST.FindAll({{ param($Node) $Node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $Node.Name -match '^Stop-.+' }}, $true); $Names = @($Funcs | ForEach-Object {{ $_.Name }}); $Names | ConvertTo-Json",
            script_path.replace("'", "''")
        );
        let output = Runner::execute_ps_command(&command_text)?;
        let names: Vec<String> = serde_json::from_str(&output).unwrap_or_default();
        Ok(names)
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

#[tauri::command]
pub fn run_function(state: State<'_, AppState>, script_path: String, function_name: String) -> Result<(), String> {
    ensure_script_exists(&script_path)?;
    // Check if this specific start function is already running
    let key = format!("{}::{}", script_path, function_name);
    {
        let mut started = state.started_functions.lock().unwrap();
        // Clean up dead processes so the key can be reused (e.g. VM failed to start)
        started.retain(|_, handle| handle.is_alive());
        if started.contains_key(&key) {
            return Err(format!("{} is already running", function_name));
        }
    }

    // Dot-source the PS1 file then call the specific Start-* function directly.
    // detect_start_functions strips the "Start-" prefix from names, so re-add it here
    // so the dot-sourced call resolves to the actual function defined in the script.
    let prefixed_name = if function_name.starts_with("Start-") {
        function_name.clone()
    } else {
        format!("Start-{}", function_name)
    };
    let command_text = format!(
        ". '{}'; {}",
        script_path.replace("'", "''"),
        prefixed_name.replace("'", "''")
    );

    state.append_log(&script_path, "Action", &format!("Running {prefixed_name}"));
    let log_buf = state.log_buffer_for(&script_path);
    let status_arc = Arc::new(Mutex::new(ServiceStatus::Running));
    let handle = Runner::spawn_ps_command(&command_text, status_arc, Some(log_buf))?;

    let mut started = state.started_functions.lock().unwrap();
    started.insert(key, handle);

    Ok(())
}

#[tauri::command]
pub async fn stop_function(state: State<'_, AppState>, script_path: String, function_name: String) -> Result<(), String> {
    ensure_script_exists(&script_path)?;
    state.append_log(&script_path, "Action", &format!("Running {function_name}"));
    let log_buf = state.log_buffer_for(&script_path);
    tauri::async_runtime::spawn_blocking(move || {
        // Dot-source the PS1 file then call the specific Stop-* function
        let command_text = format!(
            ". '{}'; {}",
            script_path.replace("'", "''"),
            function_name.replace("'", "''")
        );
        match Runner::execute_ps_command(&command_text) {
            Ok(out) => {
                for line in out.lines() {
                    let t = line.trim_end();
                    if !t.is_empty() {
                        AppState::push_log_line(&log_buf, format!("[stdout] {t}"));
                    }
                }
                Ok(())
            }
            Err(err) => {
                for line in err.lines() {
                    let t = line.trim_end();
                    if !t.is_empty() {
                        AppState::push_log_line(&log_buf, format!("[stderr] {t}"));
                    }
                }
                Err(err)
            }
        }
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

#[tauri::command]
pub fn get_block_logs(state: State<'_, AppState>, script_path: String) -> Result<Vec<String>, String> {
    Ok(state.get_logs(&script_path))
}

#[tauri::command]
pub fn clear_block_logs(state: State<'_, AppState>, script_path: String) -> Result<(), String> {
    state.clear_logs(&script_path);
    Ok(())
}

#[tauri::command]
pub fn reorder_blocks(state: State<'_, AppState>, ordered_ids: Vec<String>) -> Result<(), String> {
    let mut blocks = state.blocks.lock().unwrap();
    for (index, id) in ordered_ids.iter().enumerate() {
        if let Some(block) = blocks.get_mut(id) {
            block.order = index as u32;
        }
    }
    drop(blocks);
    persist_blocks(&state)?;
    Ok(())
}

#[tauri::command]
pub async fn pick_ps1_file(window: tauri::Window) -> Result<String, String> {
    let (tx, rx) = tokio::sync::oneshot::channel::<Result<String, String>>();
    let _ = window
        .dialog()
        .file()
        .add_filter("PowerShell Script", &["ps1"])
        .pick_file(move |result| {
            let path = result
                .map(|p| p.to_string())
                .ok_or_else(|| "No file selected".to_string());
            let _ = tx.send(path);
        });
    rx.await.map_err(|_| "Dialog channel closed".to_string())?
}

#[tauri::command]
pub async fn save_sample_ps1(window: tauri::Window, content: String) -> Result<String, String> {
    let (tx, rx) = tokio::sync::oneshot::channel::<Result<String, String>>();
    let _ = window
        .dialog()
        .file()
        .set_file_name("sample-autorun.ps1")
        .add_filter("PowerShell Script", &["ps1"])
        .save_file(move |result| {
            let path = result
                .map(|p| p.to_string())
                .ok_or_else(|| "Save canceled".to_string());
            let _ = tx.send(path);
        });
    let file_path = rx.await.map_err(|_| "Dialog channel closed".to_string())??;
    std::fs::write(&file_path, content).map_err(|e| format!("Failed to write file: {e}"))?;
    Ok(file_path)
}

#[tauri::command]
pub fn set_minimize_to_tray(state: State<'_, AppState>, enabled: bool) -> Result<(), String> {
    state
        .minimize_to_tray
        .store(enabled, std::sync::atomic::Ordering::Relaxed);
    Ok(())
}

#[tauri::command]
pub fn get_launch_at_startup() -> Result<bool, String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x08000000;
    let output = std::process::Command::new("reg")
        .args([
            "query",
            r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
            "/v",
            "AutoRun",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Failed to query Windows startup entry: {e}"))?;
    Ok(output.status.success())
}

#[tauri::command]
pub fn set_launch_at_startup(enabled: bool) -> Result<bool, String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x08000000;

    if enabled {
        let exe_path = std::env::current_exe()
            .map_err(|e| format!("Failed to resolve executable path: {e}"))?;
        let quoted_path = format!("\"{}\"", exe_path.display());
        let output = std::process::Command::new("reg")
            .args([
                "add",
                r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
                "/v",
                "AutoRun",
                "/t",
                "REG_SZ",
                "/d",
                &quoted_path,
                "/f",
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("Failed to enable Windows startup: {e}"))?;
        if !output.status.success() {
            let err = String::from_utf8_lossy(&output.stderr).to_string();
            return Err(format!("Failed to add Windows startup entry: {err}"));
        }
        Ok(true)
    } else {
        let _ = std::process::Command::new("reg")
            .args([
                "delete",
                r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
                "/v",
                "AutoRun",
                "/f",
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output();
        Ok(false)
    }
}

#[tauri::command]
pub async fn export_blocks_json(window: tauri::Window, state: State<'_, AppState>) -> Result<String, String> {
    let json = {
        let blocks = state.blocks.lock().unwrap();
        let mut sorted: Vec<Block> = blocks.values().cloned().collect();
        sorted.sort_by_key(|b| b.order);
        serde_json::to_string_pretty(&sorted).map_err(|e| e.to_string())?
    };

    let (tx, rx) = tokio::sync::oneshot::channel::<Result<String, String>>();
    let _ = window
        .dialog()
        .file()
        .set_file_name("blocks.json")
        .add_filter("JSON File", &["json"])
        .save_file(move |result| {
            let path = result
                .map(|p| p.to_string())
                .ok_or_else(|| "Export canceled".to_string());
            let _ = tx.send(path);
        });

    let file_path = rx.await.map_err(|_| "Dialog channel closed".to_string())??;
    std::fs::write(&file_path, json).map_err(|e| format!("Failed to write export file: {e}"))?;
    Ok(file_path)
}

#[tauri::command]
pub async fn import_blocks_json(window: tauri::Window, state: State<'_, AppState>) -> Result<usize, String> {
    let (tx, rx) = tokio::sync::oneshot::channel::<Result<String, String>>();
    let _ = window
        .dialog()
        .file()
        .add_filter("JSON File", &["json"])
        .pick_file(move |result| {
            let path = result
                .map(|p| p.to_string())
                .ok_or_else(|| "Import canceled".to_string());
            let _ = tx.send(path);
        });

    let file_path = rx.await.map_err(|_| "Dialog channel closed".to_string())??;
    let raw = std::fs::read_to_string(&file_path).map_err(|e| format!("Failed to read file: {e}"))?;

    let imported_list: Vec<Block> = if let Ok(list) = serde_json::from_str::<Vec<Block>>(&raw) {
        list
    } else if let Ok(map) = serde_json::from_str::<HashMap<String, Block>>(&raw) {
        let mut vals: Vec<Block> = map.into_values().collect();
        vals.sort_by_key(|b| b.order);
        vals
    } else {
        return Err("Invalid blocks.json format. Expected a JSON array or object map of blocks.".to_string());
    };

    if imported_list.is_empty() {
        return Err("The selected JSON file contains no blocks.".to_string());
    }

    let count = {
        let mut blocks = state.blocks.lock().unwrap();
        let mut added_or_updated = 0usize;
        for (idx, mut blk) in imported_list.into_iter().enumerate() {
            if blk.id.trim().is_empty() || blk.name.trim().is_empty() {
                continue;
            }
            if !blocks.contains_key(&blk.id) {
                blk.order = (blocks.len() + idx) as u32;
            }
            blocks.insert(blk.id.clone(), blk);
            added_or_updated += 1;
        }
        added_or_updated
    };

    if count == 0 {
        return Err("No valid blocks found in the selected JSON file.".to_string());
    }

    persist_blocks(&state)?;
    Ok(count)
}
