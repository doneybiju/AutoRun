use serde::{Deserialize, Serialize};
use std::collections::{HashMap, VecDeque};
use std::io::Write;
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
    pub load_error: Mutex<Option<String>>,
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
            load_error: Mutex::new(None),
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
    pub fn load_blocks(config_dir: &PathBuf) -> Result<HashMap<String, Block>, String> {
        let path = config_dir.join("blocks.json");
        match std::fs::read_to_string(&path) {
            Ok(content) => serde_json::from_str(&content).map_err(|e| {
                format!(
                    "Could not parse \"{}\" ({e}). The file was left untouched so your data is not lost.",
                    path.display()
                )
            }),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(HashMap::new()),
            Err(e) => Err(format!(
                "Could not read \"{}\" ({e}). The file was left untouched.",
                path.display()
            )),
        }
    }

    pub fn save_blocks(config_dir: &PathBuf, blocks: &HashMap<String, Block>) -> Result<(), String> {
        let path = config_dir.join("blocks.json");
        let bak_path = config_dir.join("blocks.json.bak");
        let tmp_path = config_dir.join("blocks.json.tmp");

        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }

        let json = serde_json::to_string_pretty(blocks).map_err(|e| e.to_string())?;

        // Back up the existing valid config before replacing it
        if path.exists() {
            std::fs::copy(&path, &bak_path)
                .map_err(|e| format!("Failed to back up blocks.json to blocks.json.bak: {e}"))?;
        }

        // Atomic save: write + flush to a temp file in the same directory, then rename
        {
            let mut tmp_file = std::fs::File::create(&tmp_path)
                .map_err(|e| format!("Failed to create temporary config file: {e}"))?;
            tmp_file
                .write_all(json.as_bytes())
                .map_err(|e| format!("Failed to write temporary config file: {e}"))?;
            tmp_file
                .sync_all()
                .map_err(|e| format!("Failed to sync temporary config file: {e}"))?;
        }

        if let Err(rename_err) = std::fs::rename(&tmp_path, &path) {
            let _ = std::fs::remove_file(&tmp_path);
            return Err(format!("Failed to replace blocks.json: {rename_err}"));
        }

        Ok(())
    }

    pub fn ensure_default_blocks(&self) {}
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(label: &str) -> PathBuf {
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let dir = std::env::temp_dir().join(format!("autorun-test-{label}-{nanos}"));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn corrupt_blocks_json_returns_error_and_leaves_file_untouched() {
        let dir = temp_dir("corrupt");
        let path = dir.join("blocks.json");
        let broken = "{ \"bad\": [ ";
        std::fs::write(&path, broken).unwrap();

        let res = AppState::load_blocks(&dir);
        assert!(res.is_err());
        assert_eq!(std::fs::read_to_string(&path).unwrap(), broken);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn save_blocks_creates_backup_and_writes_atomically() {
        let dir = temp_dir("backup");
        let mut first = HashMap::new();
        first.insert(
            "b1".to_string(),
            Block {
                id: "b1".to_string(),
                name: "First".to_string(),
                script_path: "C:\\test.ps1".to_string(),
                kind: "script".to_string(),
                command: None,
                working_dir: None,
                auto_start: false,
                order: 0,
            },
        );
        AppState::save_blocks(&dir, &first).unwrap();
        assert!(!dir.join("blocks.json.bak").exists());

        let mut second = first.clone();
        second.insert(
            "b2".to_string(),
            Block {
                id: "b2".to_string(),
                name: "Second".to_string(),
                script_path: "".to_string(),
                kind: "command".to_string(),
                command: Some("echo hi".to_string()),
                working_dir: None,
                auto_start: false,
                order: 1,
            },
        );
        AppState::save_blocks(&dir, &second).unwrap();

        assert!(dir.join("blocks.json.bak").exists());
        assert!(!dir.join("blocks.json.tmp").exists());
        let bak_loaded: HashMap<String, Block> =
            serde_json::from_str(&std::fs::read_to_string(dir.join("blocks.json.bak")).unwrap())
                .unwrap();
        assert_eq!(bak_loaded.len(), 1);

        let cur_loaded = AppState::load_blocks(&dir).unwrap();
        assert_eq!(cur_loaded.len(), 2);

        let _ = std::fs::remove_dir_all(&dir);
    }
}
