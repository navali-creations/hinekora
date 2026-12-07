use std::ffi::c_void;
use std::io;
use std::mem::size_of;

use crate::macos_process::classify_client_path;
use crate::poe_process::PoeProcess;

const PROC_ALL_PIDS: u32 = 1;
const PROC_PIDPATHINFO_MAXSIZE: usize = 4096;
const MAX_PROCESSES: usize = 65_536;

// Apple's libproc interfaces: xnu/libsyscall/wrappers/libproc/libproc.h.
#[link(name = "proc")]
extern "C" {
    fn proc_listpids(kind: u32, kind_info: u32, buffer: *mut c_void, size: i32) -> i32;
    fn proc_pidpath(pid: i32, buffer: *mut c_void, size: u32) -> i32;
}

extern "C" {
    fn getppid() -> i32;
}

pub(crate) struct ParentProcessGuard(i32);

impl ParentProcessGuard {
    pub(crate) fn is_parent_running(&self) -> bool {
        // A child is reparented when Electron exits. Unlike kill(pid, 0), this
        // cannot mistake an unrelated process with a reused PID for our parent.
        unsafe { getppid() == self.0 }
    }
}

pub(crate) fn watch_parent_process(parent_process_id: u32) -> Result<ParentProcessGuard, String> {
    let actual_parent = unsafe { getppid() };
    if parent_process_id == 0 || i32::try_from(parent_process_id).ok() != Some(actual_parent) {
        return Err("Parent process watch requires the helper's actual parent PID".to_owned());
    }
    Ok(ParentProcessGuard(actual_parent))
}

// The executable name already identifies this helper in Activity Monitor.
pub(crate) fn set_process_title(_title: &str) {}

pub(crate) fn enumerate_poe_processes() -> Result<Vec<PoeProcess>, String> {
    let mut processes = Vec::new();
    let mut path_buffer = [0u8; PROC_PIDPATHINFO_MAXSIZE];
    for pid in enumerate_pids()? {
        if pid <= 0 {
            continue;
        }
        let length = unsafe {
            proc_pidpath(
                pid,
                path_buffer.as_mut_ptr().cast(),
                path_buffer.len() as u32,
            )
        };
        // Processes may exit during enumeration; other users' processes may
        // also be inaccessible. Neither should make the watcher unavailable.
        if length <= 0 {
            continue;
        }
        let bytes = &path_buffer[..(length as usize).min(path_buffer.len())];
        let end = bytes
            .iter()
            .position(|byte| *byte == 0)
            .unwrap_or(bytes.len());
        let Ok(path) = std::str::from_utf8(&bytes[..end]) else {
            continue;
        };
        let Some((game, executable, title)) = classify_client_path(path) else {
            continue;
        };
        processes.push(PoeProcess {
            pid: pid as u32,
            process_name: executable.to_owned(),
            // A stable display label; no external window title is inspected.
            window_title: title.to_owned(),
            game: Some(game),
        });
    }
    processes.sort_unstable_by_key(|process| process.pid);
    Ok(processes)
}

fn enumerate_pids() -> Result<Vec<i32>, String> {
    let required = unsafe { proc_listpids(PROC_ALL_PIDS, 0, std::ptr::null_mut(), 0) };
    if required <= 0 {
        return Err(format!(
            "Failed to enumerate macOS processes: {}",
            io::Error::last_os_error()
        ));
    }
    let mut capacity = (required as usize / size_of::<i32>() + 128).min(MAX_PROCESSES);
    loop {
        let mut pids = vec![0i32; capacity];
        let bytes = unsafe {
            proc_listpids(
                PROC_ALL_PIDS,
                0,
                pids.as_mut_ptr().cast(),
                (capacity * size_of::<i32>()) as i32,
            )
        };
        if bytes < 0 {
            return Err(format!(
                "Failed to enumerate macOS processes: {}",
                io::Error::last_os_error()
            ));
        }
        let count = bytes as usize / size_of::<i32>();
        if count < capacity {
            pids.truncate(count);
            return Ok(pids);
        }
        if capacity == MAX_PROCESSES {
            return Err("macOS process enumeration exceeded its safety limit".to_owned());
        }
        capacity = (capacity * 2).min(MAX_PROCESSES);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn enumerates_the_current_process() {
        assert!(enumerate_pids()
            .unwrap()
            .contains(&(std::process::id() as i32)));
        assert!(enumerate_poe_processes().is_ok());
    }

    #[test]
    fn watches_only_the_actual_parent() {
        let parent = unsafe { getppid() };
        assert!(watch_parent_process(parent as u32)
            .unwrap()
            .is_parent_running());
        assert!(watch_parent_process(0).is_err());
        assert!(watch_parent_process(u32::MAX).is_err());
    }

    #[test]
    fn detects_a_native_bundle_process_and_observes_its_exit() {
        // A temporary copy gives proc_pidpath a real app-bundle executable
        // without needing the game, a desktop session, or window permissions.
        let root =
            std::env::temp_dir().join(format!("hinekora-client-test-{}", std::process::id()));
        let executable = root.join("PathOfExileClient.app/Contents/MacOS/PathOfExileClient");
        std::fs::create_dir_all(executable.parent().unwrap()).unwrap();
        std::fs::copy("/bin/sleep", &executable).unwrap();
        let mut child = std::process::Command::new(&executable)
            .arg("30")
            .spawn()
            .unwrap();
        let pid = child.id();
        // spawn returns before exec has necessarily completed.
        let detected = (0..100).any(|_| {
            if enumerate_poe_processes().unwrap().iter().any(|process| {
                process.pid == pid && process.game == Some(crate::poe_process::PoeGame::Poe1)
            }) {
                return true;
            }
            std::thread::sleep(std::time::Duration::from_millis(10));
            false
        });
        child.kill().unwrap();
        child.wait().unwrap();
        let still_running = enumerate_poe_processes()
            .unwrap()
            .iter()
            .any(|process| process.pid == pid);
        std::fs::remove_dir_all(&root).unwrap();
        assert!(detected, "the bundle's native executable was not detected");
        assert!(
            !still_running,
            "the exited client was still reported running"
        );
    }
}
