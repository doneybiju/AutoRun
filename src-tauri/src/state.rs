use serde::{Deserialize, Serialize};
use std::collections::{HashMap, VecDeque};
use std::path::PathBuf;
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};

use crate::runner::ServiceHandle;

pub const MAX_LOG_LINES: usize = 200;
pub type LogBuffer = Arc<Mutex<VecDeque<String>>>;

fn default_block_kind() -> String {
    "script".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Block {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub script_path: String,
    #[serde(default = "default_block_kind")]
    pub kind: String,
    #[serde(default)]
    pub command: Option<String>,
    #[serde(default)]
    pub working_dir: Option<String>,
    #[serde(default)]
    pub auto_start: bool,
    #[serde(default)]
    pub order: u32,
}

impl Block {
    pub fn is_command(&self) -> bool {
        self.kind == "command"
    }

    pub fn log_key(&self) -> String {
        if self.is_command() {
            format!("cmd:{}", self.id)
        } else {
            self.script_path.clone()
        }
    }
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

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BlockStatus {
    pub id: String,
    pub name: String,
    pub script_path: String,
    #[serde(default = "default_block_kind")]
    pub kind: String,
    #[serde(default)]
    pub command: Option<String>,
    #[serde(default)]
    pub working_dir: Option<String>,
    pub status: ServiceStatus,
    pub check_output: Option<String>,
    #[serde(default)]
    pub auto_start: bool,
    #[serde(default)]
    pub order: u32,
    #[serde(default = "default_true")]
    pub script_exists: bool,
}

pub struct AppState {
    pub blocks: Mutex<HashMap<String, Block>>,
    pub services: std::sync::Arc<Mutex<HashMap<String, ServiceHandle>>>,
    pub started_functions: std::sync::Arc<Mutex<HashMap<String, ServiceHandle>>>,
    pub logs: Mutex<HashMap<String, LogBuffer>>,
    pub config_dir: Mutex<Option<PathBuf>>,
    pub minimize_to_tray: AtomicBool,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            blocks: Mutex::new(HashMap::new()),
            services: Arc::new(Mutex::new(HashMap::new())),
            started_functions: Arc::new(Mutex::new(HashMap::new())),
            logs: Mutex::new(HashMap::new()),
            config_dir: Mutex::new(None),
            minimize_to_tray: AtomicBool::new(true),
        }
    }
}

impl AppState {
    pub fn log_buffer_for(&self, script_path: &str) -> LogBuffer {
        let mut logs = self.logs.lock().unwrap();
        logs.entry(script_path.to_string())
            .or_insert_with(|| Arc::new(Mutex::new(VecDeque::with_capacity(MAX_LOG_LINES))))
            .clone()
    }

    pub fn push_log_line(buf: &LogBuffer, line: String) {
        let mut q = buf.lock().unwrap();
        if q.len() >= MAX_LOG_LINES {
            q.pop_front();
        }
        q.push_back(line);
    }

    pub fn append_log(&self, script_path: &str, prefix: &str, text: &str) {
        let buf = self.log_buffer_for(script_path);
        for raw_line in text.lines() {
            let trimmed = raw_line.trim_end();
            if !trimmed.is_empty() {
                Self::push_log_line(&buf, format!("[{prefix}] {trimmed}"));
            }
        }
    }

    pub fn get_logs(&self, script_path: &str) -> Vec<String> {
        let buf = self.log_buffer_for(script_path);
        let q = buf.lock().unwrap();
        q.iter().cloned().collect()
    }

    pub fn clear_logs(&self, script_path: &str) {
        let buf = self.log_buffer_for(script_path);
        buf.lock().unwrap().clear();
    }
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
