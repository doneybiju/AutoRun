use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;

use crate::runner::ServiceHandle;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Block {
    pub id: String,
    pub name: String,
    pub script_path: String,
    #[serde(default)]
    pub auto_start: bool,
    #[serde(default)]
    pub order: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub enum ServiceStatus {
    Stopped,
    Starting,
    Running,
    Failed,
    Active,
    Inactive,
    SemiActive,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BlockStatus {
    pub id: String,
    pub name: String,
    pub script_path: String,
    pub status: ServiceStatus,
    pub check_output: Option<String>,
    #[serde(default)]
    pub auto_start: bool,
    #[serde(default)]
    pub order: u32,
}

#[derive(Default)]
pub struct AppState {
    pub blocks: Mutex<HashMap<String, Block>>,
    pub services: std::sync::Arc<Mutex<HashMap<String, ServiceHandle>>>,
    pub started_functions: std::sync::Arc<Mutex<HashMap<String, ServiceHandle>>>,
    pub config_dir: Mutex<Option<PathBuf>>,
}

impl AppState {
    pub fn load_blocks(config_dir: &PathBuf) -> HashMap<String, Block> {
        let path = config_dir.join("blocks.json");
        match std::fs::read_to_string(&path) {
            Ok(content) => serde_json::from_str(&content).unwrap_or_default(),
            Err(_) => HashMap::new(),
        }
    }

    pub fn save_blocks(config_dir: &PathBuf, blocks: &HashMap<String, Block>) -> Result<(), String> {
        let path = config_dir.join("blocks.json");
        if let Some(parent) = path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        let json = serde_json::to_string_pretty(blocks).map_err(|e| e.to_string())?;
        std::fs::write(&path, json).map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn ensure_default_blocks(&self) {}
}
