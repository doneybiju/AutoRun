# AutoRun — Project Context

## What We Are Building

AutoRun is a personal Windows desktop process/automation launcher built with **Tauri v2 + Rust** and **React + TypeScript + Tailwind CSS**.

It groups related background commands and servers into **Blocks** (for example, a _Hermes Stack_ block that starts a Linux VM, waits for it, starts Omniroute, and starts Hermes).

Core features:

- **Dashboard Cards:** Drag-and-drop grid of block cards with live status (`ACTIVE`, `SEMIACTIVE`, `INACTIVE`, `FAILED`), per-service **Run/Stop** toggles, **Run**, **Stop** (plus individual stop dropdown), and **Check** buttons.
- **Headless Execution:** Runs `.ps1` scripts and single-line CLI commands silently in the background on Windows without popping up PowerShell or console windows (`CREATE_NO_WINDOW`).
- **Block Details & Live Logs:** Clicking a block title opens a modal showing the script path or command, **Auto-Start on Launch** toggle, and a live 200-line `stdout`/`stderr` log viewer.
- **Create / Edit Block Modal:** Choose between **PowerShell Script (`.ps1`)** or **Quick Command (CLI)** blocks, and toggle `auto_start`. (Startup delays like `Start-Sleep` and custom teardown logic belong inside the `.ps1` script itself.)

## Tech Stack

- **Desktop Shell:** Tauri v2 (uses Windows WebView2)
- **Backend:** Rust (`tokio`, `serde`, `serde_json`, `windows-sys`)
- **Frontend:** React + TypeScript + Tailwind CSS
- **Config Storage:** Local `blocks.json` inside the app config directory (`%APPDATA%`) with atomic writes and `blocks.json.bak` backups

## Project Folder Structure

```text
AutoRun/
├── src-tauri/                  # Rust backend & Tauri configuration
│   ├── Cargo.toml              # Rust dependencies
│   ├── tauri.conf.json         # Window, updater, and bundle settings
│   ├── capabilities/           # Tauri v2 permission/capability definitions
│   └── src/
│       ├── main.rs             # App entry point, state init, tray & command registration
│       ├── state.rs            # Block/service models, atomic config persistence, log ring buffer
│       ├── runner.rs           # Headless spawning, extended Job Objects, process-tree termination
│       └── commands.rs         # Tauri IPC commands exposed to the UI
├── src/                        # Frontend UI
│   ├── types.ts                # TypeScript interfaces matching Rust structs
│   ├── api.ts                  # Typed wrappers around Tauri `invoke` calls
│   ├── components/
│   │   ├── Dashboard.tsx       # Drag-and-drop block cards grid & first-run empty state
│   │   ├── BlockCard.tsx       # Single block card (Run / Stop / Check / per-service toggles)
│   │   ├── BlockDrawer.tsx     # Script/command details, auto-start toggle, live stdout/stderr logs
│   │   ├── CreateBlockModal.tsx# Two-step block creator (.ps1 script or Quick Command CLI)
│   │   ├── ImportPreviewModal.tsx # Security review modal before importing blocks.json
│   │   ├── QuickStartCard.tsx  # Onboarding & sample .ps1 generator
│   │   ├── ScriptGuideModal.tsx# In-app .ps1 structure guide
│   │   ├── SettingsModal.tsx   # Preferences, Windows startup, tray, export/import, updates
│   │   └── UpdateModal.tsx     # Signed in-app auto-updater UI
│   ├── App.tsx
│   └── main.tsx
├── package.json
└── index.html
```
