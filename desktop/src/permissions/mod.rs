// The macOS permissions the app holds for itself and for everything it starts (its server, the
// agents and their commands): what Setup's "Permissions" step and Settings → OS Permissions show.
// Each can be checked without asking, except Local Network, which macOS offers no check for: an
// outgoing datagram onto the local network tells, and asks the first time, so only the owner's
// Grant or Check again sends one, never the page's own checks. App Management has neither a check
// nor a request; its pane opens.
// Only this machine's page may call these; elsewhere (Windows, Linux) they answer `unsupported`.

use serde_json::Value;
use tauri::{AppHandle, Webview};

#[cfg(target_os = "macos")]
mod macos;

/// The permissions the page names, each with its pane in System Settings.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
const PANES: &[(&str, &str)] = &[
  ("microphone", "Privacy_Microphone"),
  ("localNetwork", "Privacy_LocalNetwork"),
  ("screenRecording", "Privacy_ScreenCapture"),
  ("accessibility", "Privacy_Accessibility"),
  ("appManagement", "Privacy_AppBundles"),
];

/// `{ microphone, screenRecording, accessibility }`: `granted`, `denied`, `notAsked` or `notGranted`.
#[tauri::command]
pub async fn os_permissions(app: AppHandle, webview: Webview) -> Result<Value, String> {
  crate::hosts::commands::from_this_machine(&app, &webview)?;
  #[cfg(target_os = "macos")]
  return Ok(macos::states());
  #[cfg(not(target_os = "macos"))]
  Err("unsupported".into())
}

/// Brings up the system's prompt for `name`, where macOS has one; the page checks again afterwards.
/// `localNetwork` answers its state (`granted`, `notGranted`), `probeFailed` where it could not be tried, or `noNetwork` where no local
/// network was there to try; the others answer nothing.
#[tauri::command]
pub async fn ask_os_permission(app: AppHandle, webview: Webview, name: String) -> Result<Option<&'static str>, String> {
  crate::hosts::commands::from_this_machine(&app, &webview)?;
  #[cfg(target_os = "macos")]
  return macos::ask(&name);
  #[cfg(not(target_os = "macos"))]
  {
    let _ = name;
    Err("unsupported".into())
  }
}

/// Opens the pane of System Settings where `name` is turned on or off.
#[tauri::command]
pub async fn open_os_permission(app: AppHandle, webview: Webview, name: String) -> Result<(), String> {
  crate::hosts::commands::from_this_machine(&app, &webview)?;
  let pane = PANES.iter().find(|(n, _)| *n == name).map(|(_, p)| *p).ok_or("unknown")?;
  #[cfg(target_os = "macos")]
  return std::process::Command::new("/usr/bin/open")
    .arg(format!("x-apple.systempreferences:com.apple.preference.security?{pane}"))
    .status()
    .map_err(|e| e.to_string())
    .and_then(|s| if s.success() { Ok(()) } else { Err("open".into()) });
  #[cfg(not(target_os = "macos"))]
  {
    let _ = pane;
    Err("unsupported".into())
  }
}
