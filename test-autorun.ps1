param (
    [Parameter(Mandatory=$false)]
    [string]$Action = "Run"
)

$WorkerPidFile = Join-Path $env:TEMP "autorun-test-worker.pid"

# --- Start Functions ---
function Start-DemoApp {
    Write-Host "[DemoApp] Checking if notepad.exe is already running..."
    if (-not (Get-Process -Name "notepad" -ErrorAction SilentlyContinue)) {
        Write-Host "[DemoApp] Launching notepad.exe..."
        Start-Process "notepad.exe"
        Write-Host "[DemoApp] notepad.exe started successfully."
    } else {
        Write-Host "[DemoApp] notepad.exe is already running."
    }
}

function Start-BackgroundWorker {
    Write-Host "[BackgroundWorker] Starting hidden worker for 1 hour..."
    $isRunning = $false
    if (Test-Path $WorkerPidFile) {
        $existingPid = Get-Content $WorkerPidFile -ErrorAction SilentlyContinue
        if ($existingPid -and (Get-Process -Id $existingPid -ErrorAction SilentlyContinue)) {
            $isRunning = $true
        }
    }
    if (-not $isRunning) {
        $proc = Start-Process "powershell" -ArgumentList "-NoProfile", "-WindowStyle", "Hidden", "-Command", "Start-Sleep -Seconds 3600" -PassThru
        $proc.Id | Out-File -FilePath $WorkerPidFile -Encoding ascii
        Write-Host "[BackgroundWorker] Started with PID $($proc.Id)."
        [Console]::Error.WriteLine("[BackgroundWorker] Sample stderr message (verifying error stream capture).")
    } else {
        Write-Host "[BackgroundWorker] Already running."
    }
}

# --- Stop Functions ---
function Stop-DemoApp {
    Write-Host "[DemoApp] Stopping notepad.exe..."
    Stop-Process -Name "notepad" -Force -ErrorAction SilentlyContinue
    Write-Host "[DemoApp] Stopped."
}

function Stop-BackgroundWorker {
    Write-Host "[BackgroundWorker] Stopping hidden worker..."
    if (Test-Path $WorkerPidFile) {
        $existingPid = Get-Content $WorkerPidFile -ErrorAction SilentlyContinue
        if ($existingPid) {
            Stop-Process -Id $existingPid -Force -ErrorAction SilentlyContinue
        }
        Remove-Item $WorkerPidFile -Force -ErrorAction SilentlyContinue
    }
    Write-Host "[BackgroundWorker] Stopped."
}

# --- Single Stop-All Entry Point ---
function Invoke-Stopper {
    Write-Host "[Invoke-Stopper] Stopping all test services..."
    Stop-DemoApp
    Stop-BackgroundWorker
}

# --- Status Function (JSON) ---
function Get-ServiceStatus {
    $demoStatus = if (Get-Process -Name "notepad" -ErrorAction SilentlyContinue) { "Running" } else { "Stopped" }

    $workerStatus = "Stopped"
    if (Test-Path $WorkerPidFile) {
        $existingPid = Get-Content $WorkerPidFile -ErrorAction SilentlyContinue
        if ($existingPid -and (Get-Process -Id $existingPid -ErrorAction SilentlyContinue)) {
            $workerStatus = "Running"
        }
    }

    $overallStatus = if ($demoStatus -eq "Running" -and $workerStatus -eq "Running") {
        "Active"
    } elseif ($demoStatus -eq "Running" -or $workerStatus -eq "Running") {
        "Semi-Active"
    } else {
        "Inactive"
    }

    return @{
        status           = $overallStatus
        DemoApp          = $demoStatus
        BackgroundWorker = $workerStatus
    } | ConvertTo-Json -Compress
}

# --- Main Execution Guard ---
if ($MyInvocation.InvocationName -ne ".") {
    switch ($Action) {
        "status" {
            Write-Host (Get-ServiceStatus)
        }
        "Stopper" {
            Invoke-Stopper
        }
        Default {
            Write-Host "[Main] Starting all test services..."
            Start-DemoApp
            Start-BackgroundWorker
            Write-Host "[Main] Done."
        }
    }
}
