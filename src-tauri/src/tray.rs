//! Menu bar icon, with a small fixed menu (see [`build_menu`]).
//!
//! The icon is driven by a single *desired* path that callers update through
//! [`set_tray_state`] and [`refresh_tray_icon`]. Each call records intent and
//! schedules one applier on the main thread, which touches the native icon only
//! if it changed. Requests that arrive while an apply is pending are coalesced.
//!
//! Why: native tray updates are the lever we control for the macOS tray
//! disappearance bug (tauri-apps/tauri#12060, Handy #1948).
//!
//! Exception: [`set_tray_visibility`] and [`recreate_tray_icon`] call the tray
//! directly. Both are rare and user-initiated, and Tauri marshals them onto the
//! main thread so they serialize with the applier anyway.

use crate::notices;
use crate::settings;
use crate::tray_i18n::get_tray_translations;
use log::{debug, error, info, trace, warn};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard};
use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIcon;
use tauri::{AppHandle, Manager, Theme};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TrayIconState {
    Idle,
    Recording,
    Transcribing,
}

impl TrayIconState {
    fn is_busy(self) -> bool {
        self != TrayIconState::Idle
    }
}

struct TrayInner {
    /// Intent set by [`set_tray_state`].
    icon_state: TrayIconState,
    /// Latest computed icon path, waiting to be (or just) applied.
    desired: Option<&'static str>,
    /// Icon the native tray currently shows. Only updated when `set_icon`
    /// succeeds, so a failed update is retried on the next sync.
    applied_icon: Option<&'static str>,
    /// An apply is scheduled on the main thread.
    pending: bool,
    /// Decoded icons by resource path so the main thread never touches disk.
    icons: HashMap<&'static str, Image<'static>>,
    /// Handed out to each sync request in trigger order, so a slow request
    /// can't overwrite the snapshot of one that was triggered after it.
    next_seq: u64,
    /// Sequence number of the request that produced `desired`.
    desired_seq: u64,
}

/// Tauri managed state owning the tray's desired/applied snapshots.
pub struct TrayState(Mutex<TrayInner>);

impl TrayState {
    pub fn new() -> Self {
        Self(Mutex::new(TrayInner {
            icon_state: TrayIconState::Idle,
            desired: None,
            applied_icon: None,
            pending: false,
            icons: HashMap::new(),
            next_seq: 0,
            desired_seq: 0,
        }))
    }

    fn lock(&self) -> MutexGuard<'_, TrayInner> {
        self.0.lock().unwrap_or_else(|poisoned| {
            warn!("Tray state mutex was poisoned, recovering");
            poisoned.into_inner()
        })
    }
}

impl Default for TrayState {
    fn default() -> Self {
        Self::new()
    }
}

#[derive(Clone, Debug, PartialEq)]
pub enum AppTheme {
    Dark,
    Light,
    Colored, // Pink/colored theme for Linux
}

/// Gets the current app theme, with Linux defaulting to Colored theme
pub fn get_current_theme(app: &AppHandle) -> AppTheme {
    if cfg!(target_os = "linux") {
        // On Linux, always use the colored theme
        AppTheme::Colored
    } else {
        // On Windows the tray icon sits on the taskbar, which follows the
        // *system* theme (SystemUsesLightTheme), not the app theme. With the
        // "Custom" personalization mode the two can differ (e.g. dark taskbar
        // + light apps), and the window theme would pick an icon that is
        // invisible against the taskbar.
        #[cfg(target_os = "windows")]
        if let Some(theme) = windows_taskbar_theme() {
            return theme;
        }

        // On other platforms, map system theme to our app theme
        if let Some(main_window) = app.get_webview_window("main") {
            match main_window.theme().unwrap_or(Theme::Dark) {
                Theme::Light => AppTheme::Light,
                Theme::Dark => AppTheme::Dark,
                _ => AppTheme::Dark, // Default fallback
            }
        } else {
            AppTheme::Dark
        }
    }
}

/// Reads the Windows taskbar theme from the registry.
///
/// Returns None if the value is missing (older Windows 10 builds default to a
/// dark taskbar there, but falling back to the window theme is safer than
/// guessing).
#[cfg(target_os = "windows")]
fn windows_taskbar_theme() -> Option<AppTheme> {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;

    let personalize = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey("Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize")
        .ok()?;
    let system_uses_light: u32 = personalize.get_value("SystemUsesLightTheme").ok()?;
    Some(if system_uses_light == 1 {
        AppTheme::Light
    } else {
        AppTheme::Dark
    })
}

/// Gets the appropriate icon path for the given theme and state.
///
/// `badge` marks the idle icon while something needs attention (a notice, or
/// macOS Secure Input). Busy states keep their normal icons. The menu line says
/// what's wrong, so the badge doesn't vary by level.
pub fn get_icon_path(theme: AppTheme, state: TrayIconState, badge: bool) -> &'static str {
    if badge && state == TrayIconState::Idle {
        return match theme {
            AppTheme::Dark => "resources/tray_idle_warning.png",
            AppTheme::Light => "resources/tray_idle_warning_dark.png",
            AppTheme::Colored => "resources/handy_warning.png",
        };
    }
    match (theme, state) {
        // Dark theme uses light icons
        (AppTheme::Dark, TrayIconState::Idle) => "resources/tray_idle.png",
        (AppTheme::Dark, TrayIconState::Recording) => "resources/tray_recording.png",
        (AppTheme::Dark, TrayIconState::Transcribing) => "resources/tray_transcribing.png",
        // Light theme uses dark icons
        (AppTheme::Light, TrayIconState::Idle) => "resources/tray_idle_dark.png",
        (AppTheme::Light, TrayIconState::Recording) => "resources/tray_recording_dark.png",
        (AppTheme::Light, TrayIconState::Transcribing) => "resources/tray_transcribing_dark.png",
        // Colored theme uses pink icons (for Linux)
        (AppTheme::Colored, TrayIconState::Idle) => "resources/handy.png",
        (AppTheme::Colored, TrayIconState::Recording) => "resources/recording.png",
        (AppTheme::Colored, TrayIconState::Transcribing) => "resources/transcribing.png",
    }
}

/// Sets the recording state shown by the tray (icon + Cancel/model menu).
pub fn set_tray_state(app: &AppHandle, state: TrayIconState) {
    sync_tray_with(app, |inner| inner.icon_state = state);
}

/// Whether a dictation is recording, transcribing or delivering. Every start,
/// finish and cancel sets the tray state, so it's the record of that.
pub fn dictation_in_progress(app: &AppHandle) -> bool {
    app.try_state::<TrayState>()
        .is_some_and(|state| state.lock().icon_state.is_busy())
}

/// Re-syncs the tray after something other than the recording state changed
/// (theme, Secure Input warning, notices). The recording state itself is
/// preserved.
pub fn refresh_tray_icon(app: &AppHandle) {
    sync_tray(app);
}

/// Records the current desired tray state and schedules one apply on the main
/// thread (or lets an already-pending apply pick it up). Never blocks on the
/// main thread.
///
/// The icon is chosen on the *calling* thread on purpose: the main-thread
/// applier must not take locks a worker may hold across slow work (see #1716).
pub fn sync_tray(app: &AppHandle) {
    sync_tray_with(app, |_| {});
}

fn sync_tray_with(app: &AppHandle, update: impl FnOnce(&mut TrayInner)) {
    let Some(state) = app.try_state::<TrayState>() else {
        return;
    };

    // Record intent and claim a sequence number in one critical section, so
    // sequence order == the order in which state changes were requested.
    let (seq, icon_state) = {
        let mut inner = state.lock();
        update(&mut inner);
        inner.next_seq += 1;
        (inner.next_seq, inner.icon_state)
    };

    // Tray not built yet (early secure-input monitor callbacks). The intent
    // is kept and picked up by the first sync after the tray exists.
    if app.try_state::<TrayIcon>().is_none() {
        return;
    }

    let desired = compute_desired(app, icon_state);

    // Decode the icon off the main thread, once per path, outside the lock.
    let needs_icon = !state.lock().icons.contains_key(desired);
    let loaded_icon = if needs_icon {
        match load_tray_icon(
            app.path()
                .resolve(desired, tauri::path::BaseDirectory::Resource),
        ) {
            Ok(image) => Some(image),
            Err(err) => {
                error!("Failed to load tray icon '{}': {err}", desired);
                None
            }
        }
    } else {
        None
    };

    let schedule = {
        let mut inner = state.lock();
        if let Some(image) = loaded_icon {
            inner.icons.insert(desired, image);
        }
        if seq < inner.desired_seq {
            // A request triggered after this one already stored its snapshot
            // (and scheduled an apply). Ours is stale; drop it.
            trace!(
                "tray sync: request {seq} superseded by {}",
                inner.desired_seq
            );
            return;
        }
        inner.desired = Some(desired);
        inner.desired_seq = seq;
        // If an apply is already pending it will read the snapshot we just
        // stored; otherwise schedule one.
        !std::mem::replace(&mut inner.pending, true)
    };

    if schedule {
        post_apply(app);
    } else {
        trace!("tray sync: apply already pending");
    }
}

fn compute_desired(app: &AppHandle, icon_state: TrayIconState) -> &'static str {
    let badge =
        crate::secure_input::tray_warning_active(app) || notices::tray_headline(app).is_some();
    get_icon_path(get_current_theme(app), icon_state, badge)
}

fn post_apply(app: &AppHandle) {
    let handle = app.clone();
    if let Err(err) = app.run_on_main_thread(move || apply_on_main(&handle)) {
        // Event loop is gone (shutdown). Clear `pending` so a later call, if
        // any, doesn't wait forever for an apply that will never run.
        error!("Failed to dispatch tray update to the main thread: {err}");
        if let Some(state) = app.try_state::<TrayState>() {
            state.lock().pending = false;
        }
    }
}

/// The single writer of the native icon. Runs on the main thread.
fn apply_on_main(app: &AppHandle) {
    let Some(state) = app.try_state::<TrayState>() else {
        return;
    };
    let Some(tray) = app.try_state::<TrayIcon>() else {
        return;
    };

    let (desired, icon) = {
        let mut inner = state.lock();
        inner.pending = false;
        let Some(desired) = inner.desired else {
            return;
        };
        if inner.applied_icon == Some(desired) {
            trace!("tray apply: nothing changed");
            return;
        }
        (desired, inner.icons.get(desired).cloned())
    };

    let Some(image) = icon else {
        error!("Tray icon '{desired}' is not loaded");
        return;
    };
    // Recorded only on success, so a failure is retried on the next sync.
    match tray.set_icon_with_as_template(Some(image), true) {
        Ok(()) => {
            state.lock().applied_icon = Some(desired);
            debug!("tray apply: icon={desired}");
        }
        Err(err) => error!("Failed to update tray icon '{desired}': {err}"),
    }
}

fn load_tray_icon(resolved_icon_path: tauri::Result<PathBuf>) -> tauri::Result<Image<'static>> {
    let resolved_icon_path = resolved_icon_path?;
    Image::from_path(&resolved_icon_path).map(Image::to_owned)
}

/// The app's name and version, like "Hummingbird 0.1.1".
pub fn version_label(app: &AppHandle) -> String {
    let version = &app.package_info().version;
    let dev = if cfg!(debug_assertions) { " (Dev)" } else { "" };
    format!("{} {version}{dev}", crate::utils::APP_NAME)
}

pub const MENU_SETTINGS: &str = "settings";
pub const MENU_QUIT: &str = "quit";

/// The menu a click on the icon opens: the version, the window, and quitting.
/// It never changes while the app runs.
pub fn build_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let strings = get_tray_translations(Some(settings::get_settings(app).app_language));
    Menu::with_items(
        app,
        &[
            &MenuItem::new(app, version_label(app), false, None::<&str>)?,
            &PredefinedMenuItem::separator(app)?,
            &MenuItem::with_id(app, MENU_SETTINGS, strings.settings, true, None::<&str>)?,
            &MenuItem::with_id(app, MENU_QUIT, strings.quit, true, Some("Cmd+Q"))?,
        ],
    )
}

/// Whether Handy shows a tray (menu bar) icon: the setting is on and `--no-tray`
/// wasn't passed. See AGENTS.md "Window and tray behavior".
pub fn tray_enabled(settings: &settings::AppSettings, cli: &crate::cli::CliArgs) -> bool {
    settings.show_tray_icon && !cli.no_tray
}

/// [`tray_enabled`] for the running app.
pub fn tray_enabled_for(app: &AppHandle) -> bool {
    let cli = app
        .try_state::<crate::cli::CliArgs>()
        .map(|args| args.inner().clone())
        .unwrap_or_default();
    tray_enabled(&settings::get_settings(app), &cli)
}

/// Whether this launch starts as if the window had been closed. The setting needs
/// somewhere to live (tray, or macOS Dock); `--start-hidden` always applies.
pub fn starts_hidden(settings: &settings::AppSettings, cli: &crate::cli::CliArgs) -> bool {
    if cli.start_hidden {
        return true;
    }
    settings.start_hidden && (cfg!(target_os = "macos") || tray_enabled(settings, cli))
}

pub fn set_tray_visibility(app: &AppHandle, visible: bool) {
    let tray = app.state::<TrayIcon>();
    if let Err(e) = tray.set_visible(visible) {
        error!("Failed to set tray visibility: {}", e);
    } else {
        info!("Tray visibility set to: {}", visible);
    }
}

/// Recovery for the macOS tray-disappearance bug (#1948, tauri-apps/tauri#12060):
/// the `NSStatusItem` can silently vanish with no error surfaced to the app.
/// Hiding and re-showing the tray recreates it with its current icon, menu and
/// tooltip. Called when the user "relaunches" Handy while it is already running
/// (`RunEvent::Reopen` for Spotlight/Finder/Dock, the single-instance callback
/// for a second process) — the natural "where did my icon go?" moment — so a
/// relaunch brings the icon back without a full quit.
#[cfg(target_os = "macos")]
pub fn recreate_tray_icon(app: &AppHandle) {
    if !tray_enabled_for(app) {
        return;
    }
    let Some(tray) = app.try_state::<TrayIcon>() else {
        return;
    };
    info!("Recreating tray icon on relaunch");
    if let Err(e) = tray.set_visible(false).and_then(|_| tray.set_visible(true)) {
        error!("Failed to recreate tray icon: {}", e);
    }
}

#[cfg(test)]
mod startup_tests {
    use super::{starts_hidden, tray_enabled};
    use crate::cli::CliArgs;
    use crate::settings::get_default_settings;

    fn case(tray_setting: bool, hidden_setting: bool, no_tray: bool, start_hidden: bool) -> bool {
        let mut settings = get_default_settings();
        settings.show_tray_icon = tray_setting;
        settings.start_hidden = hidden_setting;
        let cli = CliArgs {
            no_tray,
            start_hidden,
            ..Default::default()
        };
        starts_hidden(&settings, &cli)
    }

    #[test]
    fn no_tray_flag_turns_the_tray_off() {
        let settings = get_default_settings();
        assert!(tray_enabled(&settings, &CliArgs::default()));
        let cli = CliArgs {
            no_tray: true,
            ..Default::default()
        };
        assert!(!tray_enabled(&settings, &cli));
    }

    #[test]
    fn start_hidden_with_tray() {
        assert!(!case(true, false, false, false));
        assert!(case(true, true, false, false));
        assert!(case(true, false, false, true));
    }

    #[test]
    fn start_hidden_flag_is_honored_without_tray() {
        assert!(case(false, false, false, true));
        assert!(case(true, false, true, true));
    }

    #[test]
    fn start_hidden_setting_without_tray_depends_on_platform() {
        let expected = cfg!(target_os = "macos");
        assert_eq!(case(false, true, false, false), expected);
        assert_eq!(case(true, true, true, false), expected);
    }
}

#[cfg(test)]
mod tests {
    use super::{get_icon_path, load_tray_icon, AppTheme, TrayIconState};

    #[test]
    fn tray_icon_resolution_failure_is_returned_instead_of_panicking() {
        assert!(load_tray_icon(Err(tauri::Error::UnknownPath)).is_err());
    }

    #[test]
    fn tray_icon_returns_err_when_file_does_not_exist() {
        let dir = tempfile::tempdir().expect("failed to create tempdir");
        let missing = dir.path().join("does_not_exist.png");
        assert!(load_tray_icon(Ok(missing)).is_err());
    }

    #[test]
    fn the_badge_shows_at_idle_only_and_exists() {
        let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR"));
        for theme in [AppTheme::Dark, AppTheme::Light, AppTheme::Colored] {
            let badged = get_icon_path(theme.clone(), TrayIconState::Idle, true);
            assert_ne!(
                badged,
                get_icon_path(theme.clone(), TrayIconState::Idle, false)
            );
            assert!(root.join(badged).is_file(), "{badged} is missing");
            assert_eq!(
                get_icon_path(theme.clone(), TrayIconState::Recording, true),
                get_icon_path(theme, TrayIconState::Recording, false)
            );
        }
    }
}
