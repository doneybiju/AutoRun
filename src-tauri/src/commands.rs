use tauri::State;
use tauri_plugin_dialog::DialogExt;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use serde::{Deserialize, Serialize};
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
    if let Some(err) = state.load_error.lock().unwrap().as_ref() {
        return Err(format!(
            "Saving is disabled because blocks.json failed to load: {err}"
        ));
    }
    let cd = config_dir(state)?;
    let blocks = state.blocks.lock().unwrap();
    AppState::save_blocks(&cd, &blocks)
}

#[tauri::command]
pub fn get_config_error(state: State<'_, AppState>) -> Option<String> {
    state.load_error.lock().unwrap().clone()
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
                // Call Invoke-Stopper if defined; otherwise call each Stop-* function once (never both)
                let command_text = format!(
                    r#"$File = '{}'; if (Test-Path $File) {{ . $File; $AST = [System.Management.Automation.Language.Parser]::ParseFile($File,[ref]$null,[ref]$null); $HasStopper = $AST.FindAll({{ param($Node) $Node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $Node.Name -eq 'Invoke-Stopper' }}, $true); if ($HasStopper.Count -gt 0 -and (Get-Command Invoke-Stopper -ErrorAction SilentlyContinue)) {{ Write-Host '[Stop Path] Calling Invoke-Stopper'; Invoke-Stopper }} else {{ $Funcs = $AST.FindAll({{ param($Node) $Node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $Node.Name -match '^Stop-.+' }}, $true); $Names = ($Funcs | ForEach-Object {{ $_.Name }}) -join ', '; Write-Host "[Stop Path] Calling Stop-* functions: $Names"; foreach ($f in $Funcs) {{ & $f.Name }} }} }}"#,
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

fn is_running_keyword(val: &str) -> bool {
    matches!(
        val.trim().to_lowercase().as_str(),
        "running" | "active" | "online" | "up" | "ready" | "1" | "true"
    )
}

fn is_stopped_keyword(val: &str) -> bool {
    matches!(
        val.trim().to_lowercase().as_str(),
        "stopped" | "inactive" | "offline" | "down" | "0" | "false"
    )
}

fn map_status_word(word: &str) -> Option<ServiceStatus> {
    match word.trim().to_lowercase().as_str() {
        "active" | "running" | "online" | "up" => Some(ServiceStatus::Active),
        "semi" | "semiactive" | "semi-active" | "partial" | "degraded" | "starting" => {
            Some(ServiceStatus::SemiActive)
        }
        "failed" | "error" => Some(ServiceStatus::Failed),
        "inactive" | "stopped" | "offline" | "down" => Some(ServiceStatus::Inactive),
        _ => None,
    }
}

fn parse_status_output(output: &str) -> Result<ServiceStatus, String> {
    let trimmed = output.trim();
    if trimmed.is_empty() {
        return Err("Status output was empty.".to_string());
    }

    if trimmed.to_lowercase().starts_with("error:") {
        return Ok(ServiceStatus::Failed);
    }

    // 1. Try parsing as JSON (supports either { "status": "Active" } or per-service { "SvcA": "Running", ... })
    if let Ok(serde_json::Value::Object(map)) = serde_json::from_str::<serde_json::Value>(trimmed) {
        if let Some(serde_json::Value::String(s)) = map.get("status") {
            if let Some(parsed) = map_status_word(s) {
                return Ok(parsed);
            }
        }

        let mut total = 0usize;
        let mut running = 0usize;
        for (k, v) in &map {
            if k.eq_ignore_ascii_case("status") {
                continue;
            }
            let is_run = match v {
                serde_json::Value::Bool(b) => Some(*b),
                serde_json::Value::Number(n) => Some(n.as_i64().unwrap_or(0) == 1),
                serde_json::Value::String(s) => {
                    if is_running_keyword(s) {
                        Some(true)
                    } else if is_stopped_keyword(s) {
                        Some(false)
                    } else {
                        None
                    }
                }
                _ => None,
            };
            if let Some(r) = is_run {
                total += 1;
                if r {
                    running += 1;
                }
            }
        }
        if total > 0 {
            return Ok(if running == total {
                ServiceStatus::Active
            } else if running > 0 {
                ServiceStatus::SemiActive
            } else {
                ServiceStatus::Inactive
            });
        }
    }

    // 2. Strict line-based fallback (only lines starting with "status:", exact standalone status words, or "Service: Status" pairs)
    let mut service_total = 0usize;
    let mut service_running = 0usize;

    for raw_line in trimmed.lines() {
        let line = raw_line.trim();
        if line.is_empty() {
            continue;
        }
        let lower = line.to_lowercase();
        if let Some(rest) = lower.strip_prefix("status:") {
            if let Some(parsed) = map_status_word(rest) {
                return Ok(parsed);
            }
        }
        if let Some(parsed) = map_status_word(&lower) {
            return Ok(parsed);
        }
        if let Some((_, val)) = line.split_once(':') {
            let v = val.trim();
            if is_running_keyword(v) {
                service_total += 1;
                service_running += 1;
            } else if is_stopped_keyword(v) {
                service_total += 1;
            }
        }
    }

    if service_total > 0 {
        return Ok(if service_running == service_total {
            ServiceStatus::Active
        } else if service_running > 0 {
            ServiceStatus::SemiActive
        } else {
            ServiceStatus::Inactive
        });
    }

    Err("Status output not understood.".to_string())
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

    let (status, final_output) = match parse_status_output(&output) {
        Ok(st) => (st, output),
        Err(reason) => (
            ServiceStatus::Failed,
            format!("Error: {reason}\n{output}"),
        ),
    };

    Ok(BlockStatus {
        id: block.id,
        name: block.name,
        script_path: block.script_path.clone(),
        kind: block.kind.clone(),
        command: block.command.clone(),
        working_dir: block.working_dir.clone(),
        status,
        check_output: Some(final_output),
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

fn is_safe_ps_function_name(name: &str, expected_prefix: &str) -> bool {
    let Some(suffix) = name.strip_prefix(expected_prefix) else {
        return false;
    };
    !suffix.is_empty() && suffix.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
}

fn validate_ps_function_name(
    prefixed_name: &str,
    expected_prefix: &str,
    script_path: &str,
) -> Result<(), String> {
    if !is_safe_ps_function_name(prefixed_name, expected_prefix) {
        return Err(format!(
            "Invalid function name \"{}\": must match ^{}[A-Za-z0-9_]+$.",
            prefixed_name, expected_prefix
        ));
    }

    let defined = if expected_prefix == "Start-" {
        detect_ps_functions_sync(script_path, "^Start-.+", true)
            .into_iter()
            .map(|n| format!("Start-{n}"))
            .collect::<Vec<_>>()
    } else {
        detect_ps_functions_sync(script_path, "^Stop-.+", false)
    };

    if !defined.iter().any(|f| f == prefixed_name) {
        return Err(format!(
            "Function \"{}\" is not defined in \"{}\".",
            prefixed_name, script_path
        ));
    }

    Ok(())
}

#[tauri::command]
pub fn run_function(state: State<'_, AppState>, script_path: String, function_name: String) -> Result<(), String> {
    ensure_script_exists(&script_path)?;

    // Dot-source the PS1 file then call the specific Start-* function directly.
    // detect_start_functions strips the "Start-" prefix from names, so re-add it here
    // so the dot-sourced call resolves to the actual function defined in the script.
    let prefixed_name = if function_name.starts_with("Start-") {
        function_name.clone()
    } else {
        format!("Start-{}", function_name)
    };
    validate_ps_function_name(&prefixed_name, "Start-", &script_path)?;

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

    let command_text = format!(
        ". '{}'; {}",
        script_path.replace("'", "''"),
        prefixed_name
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
    let log_buf = state.log_buffer_for(&script_path);
    let fn_for_log = function_name.clone();
    tauri::async_runtime::spawn_blocking(move || {
        validate_ps_function_name(&function_name, "Stop-", &script_path)?;
        AppState::push_log_line(&log_buf, format!("[Action] Running {fn_for_log}"));

        // Dot-source the PS1 file then call the specific Stop-* function
        let command_text = format!(
            ". '{}'; {}",
            script_path.replace("'", "''"),
            function_name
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

static IMPORT_ID_SEQ: AtomicU64 = AtomicU64::new(1);

fn generate_fresh_block_id() -> String {
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let seq = IMPORT_ID_SEQ.fetch_add(1, Ordering::Relaxed);
    format!("blk-{nanos}-{seq}")
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImportBlockPreview {
    pub name: String,
    pub kind: String,
    pub script_path: String,
    pub command: Option<String>,
    pub working_dir: Option<String>,
    pub requested_auto_start: bool,
    pub script_exists: bool,
    pub start_functions: Vec<String>,
    pub stop_functions: Vec<String>,
}

fn detect_ps_functions_sync(script_path: &str, pattern: &str, strip_start: bool) -> Vec<String> {
    let replace_expr = if strip_start { " -replace '^Start-', ''" } else { "" };
    let command_text = format!(
        "$File = '{}'; $AST = [System.Management.Automation.Language.Parser]::ParseFile($File,[ref]$null,[ref]$null); $Funcs = $AST.FindAll({{ param($Node) $Node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $Node.Name -match '{}' }}, $true); $Names = @($Funcs | ForEach-Object {{ $_.Name{} }}); $Names | ConvertTo-Json",
        script_path.replace("'", "''"),
        pattern,
        replace_expr
    );
    let output = match Runner::execute_ps_command(&command_text) {
        Ok(out) => out,
        Err(_) => return Vec::new(),
    };
    serde_json::from_str(&output).unwrap_or_default()
}

#[tauri::command]
pub async fn preview_import_blocks_json(window: tauri::Window) -> Result<Vec<ImportBlockPreview>, String> {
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

    let valid_blocks: Vec<Block> = imported_list
        .into_iter()
        .filter(|b| !b.name.trim().is_empty())
        .collect();

    if valid_blocks.is_empty() {
        return Err("No valid blocks found in the selected JSON file.".to_string());
    }

    let previews = tauri::async_runtime::spawn_blocking(move || {
        valid_blocks
            .into_iter()
            .map(|blk| {
                let is_cmd = blk.is_command();
                let script_exists = !is_cmd && Path::new(blk.script_path.trim()).is_file();
                let (start_functions, stop_functions) = if !is_cmd && script_exists {
                    (
                        detect_ps_functions_sync(&blk.script_path, "^Start-.+", true),
                        detect_ps_functions_sync(&blk.script_path, "^Stop-.+", false),
                    )
                } else {
                    (Vec::new(), Vec::new())
                };
                ImportBlockPreview {
                    name: blk.name,
                    kind: if is_cmd { "command".to_string() } else { "script".to_string() },
                    script_path: blk.script_path,
                    command: blk.command,
                    working_dir: blk.working_dir,
                    requested_auto_start: blk.auto_start,
                    script_exists,
                    start_functions,
                    stop_functions,
                }
            })
            .collect::<Vec<ImportBlockPreview>>()
    })
    .await
    .map_err(|e| format!("Failed to inspect import blocks: {e}"))?;

    Ok(previews)
}

#[tauri::command]
pub fn confirm_import_blocks(state: State<'_, AppState>, blocks_to_import: Vec<Block>) -> Result<usize, String> {
    if blocks_to_import.is_empty() {
        return Err("No blocks selected to import.".to_string());
    }

    let count = {
        let mut blocks = state.blocks.lock().unwrap();
        let mut added = 0usize;
        for mut blk in blocks_to_import {
            if blk.name.trim().is_empty() {
                continue;
            }
            // Security: always assign a fresh unique ID and force auto_start off on import
            blk.id = generate_fresh_block_id();
            blk.auto_start = false;
            blk.order = blocks.len() as u32;
            blocks.insert(blk.id.clone(), blk);
            added += 1;
        }
        added
    };

    if count == 0 {
        return Err("No valid blocks found to import.".to_string());
    }

    persist_blocks(&state)?;
    Ok(count)
}

#[cfg(test)]
mod tests {
    use super::{is_safe_ps_function_name, parse_status_output};
    use crate::state::ServiceStatus;

    #[test]
    fn parses_status_json_and_service_json_without_log_false_positives() {
        assert_eq!(
            parse_status_output(r#"{"status": "Active"}"#).unwrap(),
            ServiceStatus::Active
        );
        assert_eq!(
            parse_status_output(
                r#"{"status": "Active", "DemoApp": "Running", "BackgroundWorker": "Running"}"#
            )
            .unwrap(),
            ServiceStatus::Active
        );
        assert_eq!(
            parse_status_output(r#"{"DemoApp": "Running", "BackgroundWorker": "Stopped"}"#).unwrap(),
            ServiceStatus::SemiActive
        );
        assert_eq!(
            parse_status_output("Starting Omniroute...\nstatus: Active").unwrap(),
            ServiceStatus::Active
        );
        assert!(parse_status_output("Starting something harmless...").is_err());
    }

    #[test]
    fn accepts_valid_start_and_stop_names() {
        assert!(is_safe_ps_function_name("Start-Omniroute", "Start-"));
        assert!(is_safe_ps_function_name("Start-Worker_1", "Start-"));
        assert!(is_safe_ps_function_name("Stop-DemoApp", "Stop-"));
    }

    #[test]
    fn rejects_injected_or_malformed_names() {
        assert!(!is_safe_ps_function_name("Start-x; calc", "Start-"));
        assert!(!is_safe_ps_function_name("Stop-x; calc", "Stop-"));
        assert!(!is_safe_ps_function_name("Start-", "Start-"));
        assert!(!is_safe_ps_function_name("Stop-Foo|Bar", "Stop-"));
        assert!(!is_safe_ps_function_name("Invoke-Expression", "Start-"));
        assert!(!is_safe_ps_function_name("Start-Foo`ncalc", "Start-"));
    }
}
