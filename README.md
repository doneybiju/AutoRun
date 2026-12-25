# AutoRun

**AutoRun** is a modern, high-performance personal Windows desktop process and automation launcher built with **Tauri v2 + Rust** and **React + TypeScript + Tailwind CSS**. 

It allows you to group related background commands, scripts, servers, and Virtual Machines into organized **Blocks** (for example, a *Hermes Stack* block that boots a Linux VM, waits for readiness, starts an agent router, and launches an AI assistant daemon).

---

## 📸 Screenshots

| Dashboard | Block Details & Live Logs |
| :---: | :---: |
| ![Main Dashboard](docs/screenshots/Main_Dashboard.png) | ![Block Details and Live Logs](docs/screenshots/Logs_Showing_Inside_Block_Title.png) |

| Create Automation Block | Preferences & Settings |
| :---: | :---: |
| ![Create New Automation Block](docs/screenshots/Create%20New%20Automation%20Block.png) | ![Settings](docs/screenshots/Settings.png) |

---

## 🎯 Who Is It For?

- **Developers & Power Users:** Tired of manually opening multiple PowerShell windows, starting Docker containers, booting VirtualBox VMs, and launching API servers every time you sit down at your desk.
- **Homelab Operators:** Managing local microservices, background daemons, tunnels, and relay servers on Windows.
- **Automation Enthusiasts:** Needing headless background execution with real-time log monitoring, resource tracking (PID & memory), and graceful shutdown orchestration in reverse order.

---

## 🛠️ Tech Stack

- **Desktop Shell:** Tauri v2 (utilizing native Windows WebView2)
- **Backend Core:** Rust (`tokio`, `serde`, `serde_json`, `sysinfo`, Windows Job Objects)
- **Frontend UI:** React + TypeScript + Tailwind CSS + Lucide Icons
- **Configuration Storage:** Local `blocks.json` inside `%APPDATA%`

---

## ✨ Core Features

1. **Dashboard Cards:** Clean grid of block cards with live status indicators (`Stopped`, `Starting`, `Running`, `Failed`), a **Run** button (sequential execution with optional delays), and a **Stop All** button (graceful teardown in reverse order).
2. **Headless Execution:** Runs commands silently in the background on Windows without flashing PowerShell or console command prompt windows.
3. **Block Detail Inspector Drawer:** Clicking any block opens an inspector showing each service's status, PID, memory usage, live stdout/stderr logs, and individual **Stop** buttons.
4. **Create / Edit Block Modal:** Add or reorder steps, set `startup_delay_ms`, toggle `headless`, and configure custom `stop_cmd` or PowerShell automation scripts.
5. **PowerShell Script Integration:** Deep bi-directional integration with `.ps1` automation scripts as the source of truth for complex multi-service stacks.

---

## 📜 PowerShell (`.ps1`) Script Structure & Contract

AutoRun supports orchestrating stacks via PowerShell scripts (e.g., located in `RunFiles/ORVIN.ps1`). For AutoRun to successfully interact with, monitor, and control services via a `.ps1` script, the script must adhere to a specific structural contract.

### Example `.ps1` Structure (`RunFiles/ORVIN.ps1`)

```powershell
param (
    [Parameter(Mandatory=$false)]
    [string]$Action = "Run",

    [Parameter(Mandatory=$false)]
    [int]$Stp = 0,

    [Parameter(Mandatory=$false)]
    [int]$omni = 0,

    [Parameter(Mandatory=$false)]
    [int]$HRMS = 0,

    [Parameter(Mandatory=$false)]
    [int]$kali = 0
)

# --- 1. Status Function ---
# Returns hashtable of service states (0 = stopped, 1 = running)
function Get-ServiceStatus {
    $omniRunning = 0
    if (Get-NetTCPConnection -LocalPort 8080 -State Listen -ErrorAction SilentlyContinue) {
        $omniRunning = 1
    }

    $hermesRunning = 0
    if (Get-Process "*hermes-agent*" -ErrorAction SilentlyContinue) {
        $hermesRunning = 1
    }

    $kaliRunning = 0
    if (Get-Command "VBoxManage" -ErrorAction SilentlyContinue) {
        $runningVMs = VBoxManage list runningvms 2>&1
        if ($runningVMs -like "*Kali Linux*") { $kaliRunning = 1 }
    }

    return @{
        omni = $omniRunning
        hermes = $hermesRunning
        kali = $kaliRunning
    }
}

# --- 2. Start Functions ---
function Start-Omniroute {
    Write-Host "Starting Omniroute..."
    Start-Process "powershell" -ArgumentList "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", "Start-Sleep -Seconds 3600" -WindowStyle Hidden
}

function Start-Hermes {
    Write-Host "Starting Hermes..."
    # Launch background process...
}

function Start-Kali {
    Write-Host "Starting Kali Linux VM..."
    if (Get-Command "VBoxManage" -ErrorAction SilentlyContinue) {
        VBoxManage startvm "Kali Linux" --type headless 2>&1
    }
}

# --- 3. Stop Functions (Prefix: Stop-*) ---
function Stop-Omniroute {
    Write-Host "Stopping Omniroute..."
    Stop-Process -Name "*omni*" -Force -ErrorAction SilentlyContinue
}

function Stop-Hermes {
    Write-Host "Stopping Hermes..."
    Stop-Process -Name "*hermes*" -Force -ErrorAction SilentlyContinue
}

function Stop-Kali {
    Write-Host "Stopping Kali Linux VM..."
    if (Get-Command "VBoxManage" -ErrorAction SilentlyContinue) {
        VBoxManage controlvm "Kali Linux" acpipowerbutton 2>&1
    }
}

# --- 4. Logic & Orchestration ---
function Invoke-Decide {
    param($results)
    if ($results.omni -eq 0) { Start-Omniroute }
    if ($results.hermes -eq 0) { Start-Hermes }
    if ($results.kali -eq 0) { Start-Kali }
}

function Invoke-Stopper {
    if ($Stp -eq 1) {
        if ($omni -eq 1) { Stop-Omniroute }
        if ($HRMS -eq 1) { Stop-Hermes }
        if ($kali -eq 1) { Stop-Kali }
    }
}

# --- Critical: Dot-Sourcing Guard ---
# This guard ensures that when the Tauri backend dot-sources this file to inspect
# or execute individual Stop-* functions, it does NOT accidentally trigger the default
# startup routine.
if ($MyInvocation.InvocationName -ne ".") {
    switch ($Action) {
        "status" {
            $res = Get-ServiceStatus
            # Output status summary...
        }
        "Stopper" {
            Invoke-Stopper
        }
        Default {
            $res = Get-ServiceStatus
            Invoke-Decide -results $res
        }
    }
}
```

### Key Contract Rules for `.ps1` Scripts:
1. **Dot-Sourcing Guard:** Always wrap main execution logic in `if ($MyInvocation.InvocationName -ne ".")`. This allows Rust/Tauri to dot-source the script (`. ./RunFiles/ORVIN.ps1`) and call individual `Stop-*` functions or inspect AST functions without running the script's default startup block.
2. **Stop Function Naming:** Individual stop functions must follow the `Stop-<ServiceName>` naming convention (e.g. `Stop-Omniroute`). The Rust backend uses PowerShell AST parsing (`[System.Management.Automation.Language.Parser]`) to dynamically discover available stop functions for UI dropdowns.
3. **Standard Actions:** Support `-Action status`, `-Action Stopper`, and default execution (`Run`).

---

## 📥 Download & Install (Windows)

Pre-built Windows installers are published on the [GitHub Releases](https://github.com/doneybiju/AutoRun/releases/latest) page:

1. Download **`AutoRun_<version>_x64-setup.exe`** from the latest release.
2. Run the installer. *(If Windows SmartScreen shows **"Windows protected your PC"**, click **More info → Run anyway** — the app is open-source and unsigned with a commercial Authenticode certificate.)*
3. Future updates are delivered automatically inside the app via **Settings → Software Updates**.

---

## 🚀 Building from Source

### Prerequisites
- Node.js (v18+)
- Rust toolchain (`cargo` / `rustc`)
- Tauri CLI (`cargo tauri`)

### Installation & Development

1. Clone the repository:
   ```bash
   git clone https://github.com/doneybiju/AutoRun.git
   cd AutoRun
   ```

2. Install frontend dependencies:
   ```bash
   npm install
   ```

3. Run in development mode (Tauri + Vite):
   ```bash
   npm run tauri dev
   ```

4. Build for production:
   ```bash
   npm run tauri build
   ```

---

## 📄 License

Distributed under the MIT License. See `LICENSE` for more information.
