# AutoRun — Project Context

## What We Are Building

AutoRun is a personal Windows desktop process/automation launcher built with **Tauri v2 + Rust** and **React + TypeScript + Tailwind CSS**.

It groups related background commands and servers into **Blocks** (for example, a _Hermes Stack_ block that starts a Linux VM, waits for it, starts Omniroute, and starts Hermes).

Core features:

- **Dashboard Cards:** Grid of block cards with live status (`Stopped`, `Starting`, `Running`, `Failed`), a **Run** button (starts steps in order with optional delays), and a **Stop All** button (stops running processes in reverse order).
- **Headless Execution:** Runs commands silently in the background on Windows without popping up PowerShell or console windows.
- **Block Detail Inspector:** Clicking a block opens a drawer showing each service's status, PID, memory usage, live stdout/stderr logs, and an individual **Stop** button.
- **Create / Edit Block Modal:** Add or edit blocks, reorder steps, set `startup_delay_ms`, toggle `headless`, and specify an optional `stop_cmd`.

## Tech Stack

- **Desktop Shell:** Tauri v2 (uses Windows WebView2)
- **Backend:** Rust (`tokio`, `serde`, `serde_json`, `sysinfo`, `windows-sys`)
- **Frontend:** React + TypeScript + Tailwind CSS
- **Config Storage:** Local `blocks.json` inside the app config directory (`%APPDATA%`)

## Project Folder Structure

```text
AutoRun/
├── src-tauri/                  # Rust backend & Tauri configuration
│   ├── Cargo.toml              # Rust dependencies
│   ├── tauri.conf.json         # Window, tray, and bundle settings
│   ├── capabilities/           # Tauri v2 permission/capability definitions
│   └── src/
│       ├── main.rs             # App entry point, state init, tray & command registration
│       ├── state.rs            # Block/service models, process map, log ring buffer
│       ├── runner.rs           # Headless spawning, Job Objects, start/stop orchestration
│       └── commands.rs         # Tauri IPC commands exposed to the UI
├── src/                        # Frontend UI
│   ├── types.ts                # TypeScript interfaces matching Rust structs
│   ├── api.ts                  # Typed wrappers around Tauri `invoke` calls
│   ├── components/
│   │   ├── Dashboard.tsx       # Block cards grid & top bar
│   │   ├── BlockCard.tsx       # Single block card (Run / Stop All / status)
│   │   ├── BlockDrawer.tsx     # Individual running servers, PIDs, memory, logs, per-server Stop
│   │   └── CreateBlockModal.tsx# Create/edit blocks, steps, delays, headless & stop commands
│   ├── App.tsx
│   └── main.tsx
├── package.json
└── index.html
```
