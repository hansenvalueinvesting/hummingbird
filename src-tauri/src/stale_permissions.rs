//! Clears macOS permissions that an update left behind.
//!
//! macOS ties a permission to the exact build it was given to (this app has no
//! Apple signature that could link two builds). After an update the old entry
//! still looks switched on in System Settings, but macOS neither honors it nor
//! asks again. Clearing it lets setup ask as if for the first time.
//!
//! This runs once per version, before anything asks. Clearing on every ask is
//! what broke Handy's setup: it also removed the entry the prompt had just added.

use std::path::Path;
use tauri::AppHandle;

const VERSION_FILE: &str = "last_version";

/// Whether this is the first launch of `current`. Remembers it for next time.
fn first_launch_of(file: &Path, current: &str) -> bool {
    if std::fs::read_to_string(file).is_ok_and(|last| last.trim() == current) {
        return false;
    }
    if let Err(e) = std::fs::write(file, current) {
        // Without the note this would run on every launch, so don't start.
        log::warn!("Could not save the app version: {e}");
        return false;
    }
    true
}

pub fn clear_after_update(app: &AppHandle) {
    use tauri_plugin_macos_permissions::{
        check_accessibility_permission, check_microphone_permission,
    };

    let Ok(file) = crate::portable::resolve_app_data(app, VERSION_FILE) else {
        return;
    };
    if let Some(dir) = file.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    if !first_launch_of(&file, &app.package_info().version.to_string()) {
        return;
    }

    let (accessibility, microphone) = tauri::async_runtime::block_on(async {
        (
            check_accessibility_permission().await,
            check_microphone_permission().await,
        )
    });
    for (service, works) in [("Accessibility", accessibility), ("Microphone", microphone)] {
        if works {
            continue;
        }
        match std::process::Command::new("/usr/bin/tccutil")
            .args(["reset", service, &app.config().identifier])
            .output()
        {
            Ok(o) if o.status.success() => log::info!("Cleared any old {service} permission"),
            Ok(o) => log::warn!(
                "Could not clear {service}: {}",
                String::from_utf8_lossy(&o.stderr).trim()
            ),
            Err(e) => log::warn!("Could not run tccutil: {e}"),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn runs_once_per_version() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join(VERSION_FILE);
        assert!(first_launch_of(&file, "0.1.1"));
        assert!(!first_launch_of(&file, "0.1.1"));
        assert!(first_launch_of(&file, "0.1.2"));
        assert!(!first_launch_of(&file, "0.1.2"));
    }

    #[test]
    fn does_nothing_when_the_version_cannot_be_saved() {
        let dir = tempfile::tempdir().unwrap();
        assert!(!first_launch_of(&dir.path().join("missing/file"), "0.1.1"));
    }
}
