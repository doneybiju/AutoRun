use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::Mutex;

use crate::runner::ServiceHandle;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Block {
    pub id: String,
    pub name: String,
    pub script_path: String,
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
}

#[derive(Default)]
pub struct AppState {
    pub blocks: Mutex<HashMap<String, Block>>,
    pub services: std::sync::Arc<Mutex<HashMap<String, ServiceHandle>>>,
    pub started_functions: std::sync::Arc<Mutex<HashMap<String, ServiceHandle>>>,
}

impl AppState {
    pub fn ensure_default_blocks(&self) {}
}
