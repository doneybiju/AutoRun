import { api } from './api';

export const SAMPLE_PS1_FILENAME = 'sample-autorun.ps1';

export const SAMPLE_PS1_TEMPLATE = `param (
    [Parameter(Mandatory=$false)]
    [string]$Action = "Run"
)

$WorkerPidFile = Join-Path $env:TEMP "autorun-demo-worker.pid"

# --- Start Functions ---
function Start-DemoService {
    if (-not (Get-Process -Name "notepad" -ErrorAction SilentlyContinue)) {
        Write-Host "Starting DemoService (notepad.exe)..."
        Start-Process "notepad.exe"
    }
}

function Start-WorkerTask {
    $isRunning = $false
    if (Test-Path $WorkerPidFile) {
        $existingPid = Get-Content $WorkerPidFile -ErrorAction SilentlyContinue
        if ($existingPid -and (Get-Process -Id $existingPid -ErrorAction SilentlyContinue)) {
            $isRunning = $true
        }
    }
    if (-not $isRunning) {
        Write-Host "Starting WorkerTask..."
        $proc = Start-Process "powershell" -ArgumentList "-NoProfile", "-WindowStyle", "Hidden", "-Command", "Start-Sleep -Seconds 3600" -PassThru
        $proc.Id | Out-File -FilePath $WorkerPidFile -Encoding ascii
    }
}

# --- Stop Functions ---
function Stop-DemoService {
    Write-Host "Stopping DemoService..."
    Stop-Process -Name "notepad" -Force -ErrorAction SilentlyContinue
}

function Stop-WorkerTask {
    Write-Host "Stopping WorkerTask..."
    if (Test-Path $WorkerPidFile) {
        $existingPid = Get-Content $WorkerPidFile -ErrorAction SilentlyContinue
        if ($existingPid) {
            Stop-Process -Id $existingPid -Force -ErrorAction SilentlyContinue
        }
        Remove-Item $WorkerPidFile -Force -ErrorAction SilentlyContinue
    }
}

# --- Optional: Single Stop-All Entry Point ---
function Invoke-Stopper {
    Stop-DemoService
    Stop-WorkerTask
}

# --- Status Function (JSON Format) ---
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
        status      = $overallStatus
        DemoService = $demoStatus
        WorkerTask  = $workerStatus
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
            Start-DemoService
            Start-WorkerTask
        }
    }
}
`;

export async function downloadSampleScript(): Promise<string | null> {
  if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
    try {
      return await api.saveSamplePs1(SAMPLE_PS1_TEMPLATE);
    } catch (err) {
      const msg = String(err);
      if (msg.toLowerCase().includes('save canceled')) {
        return null;
      }
      throw err;
    }
  }
  const blob = new Blob([SAMPLE_PS1_TEMPLATE], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = SAMPLE_PS1_FILENAME;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return SAMPLE_PS1_FILENAME;
}

export async function copySampleScript(): Promise<void> {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(SAMPLE_PS1_TEMPLATE);
    return;
  }
  const ta = document.createElement('textarea');
  ta.value = SAMPLE_PS1_TEMPLATE;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  ta.remove();
}
