use tauri::State;
use tauri_plugin_dialog::DialogExt;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use serde::Deserialize;
use crate::runner::Runner;
use crate::state::{AppState, Block, BlockStatus, ServiceStatus};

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

    let status_arc = Arc::new(Mutex::new(ServiceStatus::Starting));
    // Explicitly pass -Action Run for public-facing consistency
    let run_args = vec!["-Action".to_string(), "Run".to_string()];
    let handle = Runner::spawn_ps1_args(&block.script_path, &run_args, status_arc)?;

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
        let handle = services.get(&block.id);
        let status = if let Some(h) = handle {
            let st = h.status.lock().unwrap().clone();
            if st == ServiceStatus::Running && Runner::is_running(h.pid) {
                ServiceStatus::Running
            } else {
                ServiceStatus::Stopped
            }
        } else {
            ServiceStatus::Stopped
        };

        result.push(BlockStatus {
            id: block.id,
            name: block.name,
            script_path: block.script_path.clone(),
            status,
            check_output: None,
            auto_start: block.auto_start,
            order: block.order,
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
pub fn stop_block(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let block = {
        let blocks = state.blocks.lock().unwrap();
        blocks.get(&id).cloned().ok_or_else(|| format!("Block {} not found", id))?
    };

    // Dynamically detect and invoke all Stop-* functions in the script, plus Invoke-Stopper if present
    let command_text = format!(
        r#"$File = '{}'; if (Test-Path $File) {{ . $File; $AST = [System.Management.Automation.Language.Parser]::ParseFile($File,[ref]$null,[ref]$null); $Funcs = $AST.FindAll({{ param($Node) $Node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $Node.Name -match '^Stop-.+' }}, $true); foreach ($f in $Funcs) {{ & $f.Name }}; if (Get-Command Invoke-Stopper -ErrorAction SilentlyContinue) {{ Invoke-Stopper }} }}"#,
        block.script_path.replace("'", "''")
    );
    let _ = Runner::execute_ps_command(&command_text);

    let mut services = state.services.lock().unwrap();
    if let Some(h) = services.remove(&id) {
        Runner::stop(h);
    }

    Ok(())
}

#[tauri::command]
pub fn check_block(state: State<'_, AppState>, id: String) -> Result<BlockStatus, String> {
    let block = {
        let blocks = state.blocks.lock().unwrap();
        blocks.get(&id).cloned().ok_or_else(|| format!("Block {} not found", id))?
    };

    let check_args = vec!["-Action".to_string(), "status".to_string()];
    let output = match Runner::execute_sync_ps1(&block.script_path, &check_args) {
        Ok(out) => out,
        Err(e) => format!("Error: {e}"),
    };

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
        status,
        check_output: Some(output),
        auto_start: block.auto_start,
        order: block.order,
    })
}

#[tauri::command]
pub fn detect_start_functions(script_path: String) -> Result<Vec<String>, String> {
    let command_text = format!(
        "$File = '{}'; $AST = [System.Management.Automation.Language.Parser]::ParseFile($File,[ref]$null,[ref]$null); $Funcs = $AST.FindAll({{ param($Node) $Node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $Node.Name -match '^Start-.+' }}, $true); $Names = @($Funcs | ForEach-Object {{ $_.Name -replace '^Start-', '' }}); $Names | ConvertTo-Json",
        script_path.replace("'", "''")
    );
    let output = Runner::execute_ps_command(&command_text)?;
    let names: Vec<String> = serde_json::from_str(&output).unwrap_or_default();
    Ok(names)
}

#[tauri::command]
pub fn detect_stop_functions(script_path: String) -> Result<Vec<String>, String> {
    let command_text = format!(
        "$File = '{}'; $AST = [System.Management.Automation.Language.Parser]::ParseFile($File,[ref]$null,[ref]$null); $Funcs = $AST.FindAll({{ param($Node) $Node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $Node.Name -match '^Stop-.+' }}, $true); $Names = @($Funcs | ForEach-Object {{ $_.Name }}); $Names | ConvertTo-Json",
        script_path.replace("'", "''")
    );
    let output = Runner::execute_ps_command(&command_text)?;
    let names: Vec<String> = serde_json::from_str(&output).unwrap_or_default();
    Ok(names)
}

#[tauri::command]
pub fn run_function(state: State<'_, AppState>, script_path: String, function_name: String) -> Result<(), String> {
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

    let status_arc = Arc::new(Mutex::new(ServiceStatus::Running));
    let handle = Runner::spawn_ps_command(&command_text, status_arc)?;

    let mut started = state.started_functions.lock().unwrap();
    started.insert(key, handle);

    Ok(())
}

#[tauri::command]
pub fn stop_function(script_path: String, function_name: String) -> Result<(), String> {
    // Dot-source the PS1 file then call the specific Stop-* function
    let command_text = format!(
        ". '{}'; {}",
        script_path.replace("'", "''"),
        function_name.replace("'", "''")
    );
    Runner::execute_ps_command(&command_text)?;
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
