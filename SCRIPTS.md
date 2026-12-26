# AutoRun — Script Author Guide

This guide explains how to write PowerShell (`.ps1`) scripts that work with AutoRun.
AutoRun scans your script for specific function names and output patterns to drive
the **Run**, **Stop**, **Stop All**, and **Check** buttons on each block card.

## What AutoRun Looks For

### Start Functions (`Start-<Service>`)
AutoRun uses PowerShell AST parsing to find every function whose name matches `^Start-.*`.

- The `Start-` prefix is stripped, and the remainder becomes the service name shown on
  the block card (e.g. `Start-Omniroute` → service `Omniroute`).
- At least one `Start-*` function is required for the **Run** button to do anything.
- If none are found, AutoRun warns: *"No Start functions found in script"*.

**Example:**
```powershell
function Start-Omniroute {
    Write-Host "Starting Omniroute..."
    # launch your process here
}

function Start-Hermes {
    Write-Host "Starting Hermes..."
    # launch your process here
}
```

### Stop Functions (`Stop-<Service>`)
AutoRun finds every function matching `^Stop-.*` and lists them in the stop dropdown.

- The full function name (including `Stop-`) is used to call the function (e.g. `Stop-Omniroute`).
- AutoRun dot-sources your `.ps1` file, then invokes the function by name.
- If none are found, the stop dropdown is empty.

**Example:**
```powershell
function Stop-Omniroute {
    Write-Host "Stopping Omniroute..."
    Stop-Process -Name "Omniroute" -Force
}

function Stop-Hermes {
    Write-Host "Stopping Hermes..."
    Stop-Process -Name "Hermes" -Force
}
```

### Invoke-Stopper (Optional)
If your script defines a function named `Invoke-Stopper`, AutoRun calls **only** `Invoke-Stopper`
when you click **Stop** (Stop All). If `Invoke-Stopper` is not defined, AutoRun calls each
`Stop-*` function once. It never runs both.

**Example:**
```powershell
function Invoke-Stopper {
    Stop-Omniroute
    Stop-Hermes
}
```

### Status Function (`Get-ServiceStatus`) — Optional but Recommended
The **Check** button calls your script with `-Action status` (or reads `check_output`).
If you define `Get-ServiceStatus`, AutoRun can parse per-service status from its output.

Two output formats are supported:

**Format A — JSON (Recommended):**
Include a top-level `"status"` key (`"Active"`, `"Semi-Active"`, `"Inactive"`, or `"Failed"`) along with each service's status:
```powershell
function Get-ServiceStatus {
    return @{
        status    = "Semi-Active"
        Omniroute = "Running"
        Hermes    = "Running"
        Kali      = "Stopped"
    } | ConvertTo-Json -Compress
}
```

**Format B — Key-Value Lines:**
```powershell
function Get-ServiceStatus {
    Write-Host "status: Semi-Active"
    Write-Host "Omniroute: Running"
    Write-Host "Hermes: Running"
    Write-Host "Kali: Stopped"
}
```

> **Note:** AutoRun does not match loose words inside log lines (such as `"Starting..."`). It only reads JSON output or lines beginning with `status:` / `ServiceName: Status`. Startup delays (`Start-Sleep`) and custom teardown logic belong directly inside your `.ps1` functions.

Recognized status keywords (case-insensitive): `Running`, `Active`, `Online`, `Up`, `Ready`,
`Starting`, `Pending`, `Semi-Active`, `Semi`, `Partial`, `Degraded`, `Stopped`, `Inactive`,
`Offline`, `Down`, `Failed`, `Error`.

Anything else defaults to `Stopped` (grey) on the card.

### Main Execution Block
AutoRun runs your script with `-Action Run`. Guard your main logic so it only runs when
invoked directly (not when dot-sourced for function detection):

```powershell
if ($MyInvocation.InvocationName -ne ".") {
    switch ($Action) {
        "status" {
            $res = Get-ServiceStatus
            # output JSON or key-value lines here
        }
        Default {
            Write-Host "Running default action..."
            # start long-running process
        }
    }
}
```

## Complete Minimal Example

```powershell
param (
    [Parameter(Mandatory=$false)]
    [string]$Action = "Run"
)

# --- Start Functions ---
function Start-MyService {
    Write-Host "Starting MyService..."
    Start-Process "notepad.exe"
}

function Start-OtherService {
    Write-Host "Starting OtherService..."
}

# --- Stop Functions ---
function Stop-MyService {
    Write-Host "Stopping MyService..."
    Stop-Process -Name "notepad" -Force
}

function Stop-OtherService {
    Write-Host "Stopping OtherService..."
}

# --- Optional: single stop-all entry point ---
function Invoke-Stopper {
    Stop-MyService
    Stop-OtherService
}

# --- Optional: Status function ---
function Get-ServiceStatus {
    return @{
        status       = "Semi-Active"
        MyService    = "Running"
        OtherService = "Stopped"
    } | ConvertTo-Json -Compress
}

# --- Main Execution Guard ---
if ($MyInvocation.InvocationName -ne ".") {
    switch ($Action) {
        "status" {
            Write-Host (Get-ServiceStatus)
        }
        Default {
            Write-Host "Running default action..."
            # launch your long-running process here
        }
    }
}
```

## What the Buttons Do

| Button | What AutoRun Runs |
|--------|-------------------|
| **Run** | Executes your script with `-Action Run` (no `Start-*` functions → error) |
| **Stop** (dropdown) | Dot-sources your script, then calls each `Stop-<Service>` function by name |
| **Stop All** | Dot-sources your script, then calls `Invoke-Stopper` if defined; otherwise calls every `Stop-*` function once |
| **Check** | Reads script status output; parses JSON or `Service Name: Status` lines |

## Common Pitfalls

1. **No `Start-*` functions** — Run button shows *"No Start functions found in script"*.
2. **No `Stop-*` functions** — Stop dropdown is empty; nothing to stop.
3. **Missing execution guard (`$MyInvocation.InvocationName -ne "."`)** — AutoRun dot-sources your script when calling `Stop-*` or `Invoke-Stopper`; without this guard, any top-level code in the file will run every time AutoRun loads it.
4. **Status output not parsed** — use JSON (`ConvertTo-Json`) or `Service Name: Status` lines; unrecognized statuses show as `Stopped`.
5. **Hardcoded paths** — use relative paths or environment variables inside your script so it works on other users' machines.

## File Naming

Any `.ps1` filename works. AutoRun does not assume `ORVIN.ps1`, `ARTEX.ps1`, or any
specific name — you point the block at whatever script you choose.
