use std::io::{BufRead, BufReader};
use std::os::windows::process::CommandExt;
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex};
use crate::state::{AppState, LogBuffer};
use windows_sys::Win32::Foundation::{CloseHandle, HANDLE, STILL_ACTIVE};
use windows_sys::Win32::System::JobObjects::{
    AssignProcessToJobObject, CreateJobObjectW, JOBOBJECT_BASIC_LIMIT_INFORMATION,
    JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE, SetInformationJobObject, TerminateJobObject,
};
use windows_sys::Win32::System::Threading::{
    GetExitCodeProcess, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION,
    PROCESS_TERMINATE, TerminateProcess,
};

const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Clone)]
pub struct ServiceHandle {
    pub pid: u32,
    pub job_handle: HANDLE,
    pub status: Arc<Mutex<crate::state::ServiceStatus>>,
}

impl ServiceHandle {
    pub fn is_alive(&self) -> bool {
        unsafe {
            let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, self.pid);
            if h.is_null() {
                return false;
            }
            let mut code: u32 = STILL_ACTIVE as u32;
            let result = GetExitCodeProcess(h, &mut code);
            CloseHandle(h);
            result != 0 && code == STILL_ACTIVE as u32
        }
    }
}

unsafe impl Send for ServiceHandle {}
unsafe impl Sync for ServiceHandle {}

fn spawn_pipe_reader<R: std::io::Read + Send + 'static>(
    reader: R,
    buf: LogBuffer,
    prefix: &'static str,
) {
    std::thread::spawn(move || {
        let mut lines = BufReader::new(reader).lines();
        while let Some(Ok(line)) = lines.next() {
            let trimmed = line.trim_end();
            if !trimmed.is_empty() {
                AppState::push_log_line(&buf, format!("[{prefix}] {trimmed}"));
            }
        }
    });
}

pub struct Runner;

impl Runner {
    pub fn spawn_ps1_args(
        script_path: &str,
        extra_args: &[String],
        status_arc: Arc<Mutex<crate::state::ServiceStatus>>,
        log_buf: Option<LogBuffer>,
    ) -> Result<ServiceHandle, String> {
        if script_path.trim().is_empty() {
            return Err("Empty script path".into());
        }

        let mut command = Command::new("powershell");
        command.arg("-NoProfile");
        command.arg("-ExecutionPolicy");
        command.arg("Bypass");
        command.arg("-File");
        command.arg(script_path);
        for arg in extra_args {
            command.arg(arg);
        }
        command.creation_flags(CREATE_NO_WINDOW);
        command.stdin(Stdio::null());
        if log_buf.is_some() {
            command.stdout(Stdio::piped());
            command.stderr(Stdio::piped());
        } else {
            command.stdout(Stdio::null());
            command.stderr(Stdio::null());
        }

        let mut child = command.spawn().map_err(|e| format!("Failed to spawn script {script_path}: {e}"))?;
        let pid = child.id();

        if let Some(buf) = log_buf {
            if let Some(stdout) = child.stdout.take() {
                spawn_pipe_reader(stdout, buf.clone(), "stdout");
            }
            if let Some(stderr) = child.stderr.take() {
                spawn_pipe_reader(stderr, buf, "stderr");
            }
        }

        let job_handle = unsafe {
            let job = CreateJobObjectW(std::ptr::null_mut(), std::ptr::null());
            if !job.is_null() {
                let mut info: JOBOBJECT_BASIC_LIMIT_INFORMATION = std::mem::zeroed();
                info.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
                SetInformationJobObject(
                    job,
                    windows_sys::Win32::System::JobObjects::JobObjectBasicLimitInformation,
                    &info as *const _ as *const _,
                    std::mem::size_of::<JOBOBJECT_BASIC_LIMIT_INFORMATION>() as u32,
                );
                let process_handle = OpenProcess(PROCESS_TERMINATE | PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
                if !process_handle.is_null() {
                    AssignProcessToJobObject(job, process_handle);
                    CloseHandle(process_handle);
                }
            }
            job
        };

        *status_arc.lock().unwrap() = crate::state::ServiceStatus::Running;

        Ok(ServiceHandle {
            pid,
            job_handle,
            status: status_arc,
        })
    }

    pub fn execute_sync_ps1(script_path: &str, extra_args: &[String]) -> Result<String, String> {
        if script_path.trim().is_empty() {
            return Err("Empty script path".into());
        }

        let mut command = Command::new("powershell");
        command.arg("-NoProfile");
        command.arg("-ExecutionPolicy");
        command.arg("Bypass");
        command.arg("-File");
        command.arg(script_path);
        for arg in extra_args {
            command.arg(arg);
        }
        command.creation_flags(CREATE_NO_WINDOW);

        let output = command.output().map_err(|e| format!("Failed to execute script {script_path}: {e}"))?;

        let stdout = String::from_utf8_lossy(&output.stdout).to_string();
        let stderr = String::from_utf8_lossy(&output.stderr).to_string();

        if output.status.success() {
            Ok(stdout)
        } else {
            Err(if !stderr.is_empty() { stderr } else { stdout })
        }
    }

    pub fn spawn_ps_command(
        command_text: &str,
        status_arc: Arc<Mutex<crate::state::ServiceStatus>>,
        log_buf: Option<LogBuffer>,
    ) -> Result<ServiceHandle, String> {
        if command_text.trim().is_empty() {
            return Err("Empty command text".into());
        }

        *status_arc.lock().unwrap() = crate::state::ServiceStatus::Running;

        let mut command = Command::new("powershell");
        command.arg("-NoProfile");
        command.arg("-ExecutionPolicy");
        command.arg("Bypass");
        command.arg("-Command");
        command.arg(command_text);
        command.creation_flags(CREATE_NO_WINDOW);
        command.stdin(Stdio::null());
        if log_buf.is_some() {
            command.stdout(Stdio::piped());
            command.stderr(Stdio::piped());
        } else {
            command.stdout(Stdio::null());
            command.stderr(Stdio::null());
        }

        let mut child = command.spawn().map_err(|e| format!("Failed to spawn command: {e}"))?;
        let pid = child.id();

        if let Some(buf) = log_buf {
            if let Some(stdout) = child.stdout.take() {
                spawn_pipe_reader(stdout, buf.clone(), "stdout");
            }
            if let Some(stderr) = child.stderr.take() {
                spawn_pipe_reader(stderr, buf, "stderr");
            }
        }

        let job_handle = unsafe {
            let job = CreateJobObjectW(std::ptr::null_mut(), std::ptr::null());
            if !job.is_null() {
                let mut info: JOBOBJECT_BASIC_LIMIT_INFORMATION = std::mem::zeroed();
                info.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
                SetInformationJobObject(
                    job,
                    windows_sys::Win32::System::JobObjects::JobObjectBasicLimitInformation,
                    &info as *const _ as *const _,
                    std::mem::size_of::<JOBOBJECT_BASIC_LIMIT_INFORMATION>() as u32,
                );
                let process_handle = OpenProcess(
                    PROCESS_TERMINATE | PROCESS_QUERY_LIMITED_INFORMATION,
                    0,
                    pid,
                );
                if !process_handle.is_null() {
                    AssignProcessToJobObject(job, process_handle);
                    CloseHandle(process_handle);
                }
            }
            job
        };

        Ok(ServiceHandle {
            pid,
            job_handle,
            status: status_arc,
        })
    }

    pub fn spawn_shell_command(
        command_text: &str,
        working_dir: Option<&str>,
        status_arc: Arc<Mutex<crate::state::ServiceStatus>>,
        log_buf: Option<LogBuffer>,
    ) -> Result<ServiceHandle, String> {
        let trimmed = command_text.trim();
        if trimmed.is_empty() {
            return Err("Command cannot be empty".into());
        }

        let mut command = Command::new("cmd");
        command.arg("/C");
        command.arg(trimmed);
        if let Some(dir) = working_dir {
            let d = dir.trim();
            if !d.is_empty() {
                if !std::path::Path::new(d).is_dir() {
                    return Err(format!("Working directory not found: \"{d}\""));
                }
                command.current_dir(d);
            }
        }
        command.creation_flags(CREATE_NO_WINDOW);
        command.stdin(Stdio::null());
        if log_buf.is_some() {
            command.stdout(Stdio::piped());
            command.stderr(Stdio::piped());
        } else {
            command.stdout(Stdio::null());
            command.stderr(Stdio::null());
        }

        let mut child = command.spawn().map_err(|e| format!("Failed to start command \"{trimmed}\": {e}"))?;
        let pid = child.id();

        if let Some(buf) = log_buf {
            if let Some(stdout) = child.stdout.take() {
                spawn_pipe_reader(stdout, buf.clone(), "stdout");
            }
            if let Some(stderr) = child.stderr.take() {
                spawn_pipe_reader(stderr, buf, "stderr");
            }
        }

        let job_handle = unsafe {
            let job = CreateJobObjectW(std::ptr::null_mut(), std::ptr::null());
            if !job.is_null() {
                let mut info: JOBOBJECT_BASIC_LIMIT_INFORMATION = std::mem::zeroed();
                info.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
                SetInformationJobObject(
                    job,
                    windows_sys::Win32::System::JobObjects::JobObjectBasicLimitInformation,
                    &info as *const _ as *const _,
                    std::mem::size_of::<JOBOBJECT_BASIC_LIMIT_INFORMATION>() as u32,
                );
                let process_handle = OpenProcess(
                    PROCESS_TERMINATE | PROCESS_QUERY_LIMITED_INFORMATION,
                    0,
                    pid,
                );
                if !process_handle.is_null() {
                    AssignProcessToJobObject(job, process_handle);
                    CloseHandle(process_handle);
                }
            }
            job
        };

        *status_arc.lock().unwrap() = crate::state::ServiceStatus::Running;

        Ok(ServiceHandle {
            pid,
            job_handle,
            status: status_arc,
        })
    }

    pub fn execute_ps_command(command_text: &str) -> Result<String, String> {
        let mut command = Command::new("powershell");
        command.arg("-NoProfile");
        command.arg("-ExecutionPolicy");
        command.arg("Bypass");
        command.arg("-Command");
        command.arg(command_text);
        command.creation_flags(CREATE_NO_WINDOW);

        let output = command.output().map_err(|e| format!("Failed to execute PowerShell command: {e}"))?;

        let stdout = String::from_utf8_lossy(&output.stdout).to_string();
        let stderr = String::from_utf8_lossy(&output.stderr).to_string();

        if output.status.success() {
            Ok(stdout)
        } else {
            Err(if !stderr.is_empty() { stderr } else { stdout })
        }
    }

    pub fn stop(handle: ServiceHandle) {
        unsafe {
            if !handle.job_handle.is_null() {
                TerminateJobObject(handle.job_handle, 1);
                CloseHandle(handle.job_handle);
            }
        }
        // Always ensure the full process tree (e.g. cmd.exe -> python/node) is terminated
        let _ = Command::new("taskkill")
            .args(["/F", "/T", "/PID", &handle.pid.to_string()])
            .creation_flags(CREATE_NO_WINDOW)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
        unsafe {
            let p = OpenProcess(PROCESS_TERMINATE, 0, handle.pid);
            if !p.is_null() {
                TerminateProcess(p, 1);
                CloseHandle(p);
            }
        }
        *handle.status.lock().unwrap() = crate::state::ServiceStatus::Stopped;
    }

    pub fn is_running(pid: u32) -> bool {
        unsafe {
            let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
            if handle.is_null() {
                return false;
            }
            let mut exit_code: u32 = 0;
            let ok = GetExitCodeProcess(handle, &mut exit_code) != 0;
            CloseHandle(handle);
            ok && exit_code == STILL_ACTIVE as u32
        }
    }
}
