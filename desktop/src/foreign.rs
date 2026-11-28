// A Seismic on the home that the app did not start: one from `bun start` in a terminal, over SSH or
// by launchd (no `app` in its entry, src/server/instance.ts). On a Mac the system counts a process as
// part of the app that started it, so that server and every agent it runs hold the permissions of
// whatever started it, not the ones the owner grants Seismic (permissions/). The window shows such a
// server only with the owner's developer option on (Configuration → Developer → "Attach to running
// servers", `developerMode` and `attachRunningServers` in the home's settings.json); otherwise it
// shows why it does not (ui/index.html?foreign=<port>) with two ways on: shut that server down and
// start the app's own, or quit and leave it running.
// While a remote host fills the window there is no screen: the app waits until that server is gone.

use std::{
  fs,
  path::Path,
  sync::atomic::{AtomicU8, Ordering},
  thread,
  time::Duration,
};

use serde_json::Value;
use tauri::{AppHandle, Manager, Webview};

use crate::{hosts, window, Seismic};

/// What the owner chose on the screen, until the shell takes it.
#[derive(Default)]
pub(crate) struct Choice(AtomicU8);

const NONE: u8 = 0;
const SHUT_DOWN: u8 = 1;
const EXIT: u8 = 2;

/// Whether the window may show the Seismic whose entry in the home is `entry` (server.json), under the
/// owner's settings there (settings.json): one the app started, else one any app may attach to with
/// developer mode and its option on.
pub(crate) fn attachable(entry: &Value, settings: &Value) -> bool {
  entry["app"] == true || (settings["developerMode"] == true && settings["attachRunningServers"] == true)
}

fn read(path: &Path) -> Value {
  fs::read_to_string(path).ok().and_then(|text| serde_json::from_str(&text).ok()).unwrap_or(Value::Null)
}

/// `attachable` for the server that runs on `home` now.
pub(crate) fn attachable_in(home: &Path) -> bool {
  attachable(&read(&home.join("server.json")), &read(&home.join("settings.json")))
}

/// The owner's choice on the screen: `shutDown` or `exit`.
#[tauri::command]
pub fn foreign_server(app: AppHandle, webview: Webview, choice: String) -> Result<(), String> {
  if !webview.url().is_ok_and(|url| window::bundled_page(&url, "/index.html")) {
    return Err("page".into());
  }
  let choice = match choice.as_str() {
    "shutDown" => SHUT_DOWN,
    "exit" => EXIT,
    _ => return Err("choice".into()),
  };
  app.state::<std::sync::Arc<Seismic>>().foreign.0.store(choice, Ordering::SeqCst);
  Ok(())
}

/// Shows why the window does not show the server at `port`, and waits for the owner or for that
/// server to go. True: the shell goes on (the server is gone or may now be shown); false: the app ends.
pub(crate) fn refuse(app: &AppHandle, seismic: &Seismic, home: &Path, port: u16) -> bool {
  // in this machine's place: a remote host the owner uses stays in the window meanwhile
  let screen = || hosts::local_view(app);
  let mut shown = false;
  seismic.foreign.0.store(NONE, Ordering::SeqCst);
  loop {
    if !shown {
      if let Some(w) = screen() {
        shown = w.navigate(window::bundled_url(&format!("/index.html?foreign={port}"))).is_ok();
      }
    }
    // quitting from the screen leaves that server running, as "Stop and Exit" does
    if seismic.stopping.load(Ordering::SeqCst) || seismic.foreign.0.load(Ordering::SeqCst) == EXIT {
      seismic.stopping.store(true, Ordering::SeqCst);
      app.exit(0);
      return false;
    }
    if seismic.foreign.0.swap(NONE, Ordering::SeqCst) == SHUT_DOWN {
      // as Quit stops the app's own: workers in the middle of a turn pause first
      if crate::http_with_header(port, "POST", "/api/stop", crate::STOP_ONCE_HEADER).is_none() {
        if let Some(w) = screen() {
          let _ = w.eval("window.seismicForeign?.('failed')");
        }
      }
    }
    if crate::running(home) != Some(port) || attachable_in(home) {
      if shown {
        if let Some(w) = screen() {
          let _ = w.navigate(window::bundled_url("/"));
        }
      }
      return true;
    }
    thread::sleep(Duration::from_millis(400));
  }
}

#[cfg(test)]
mod tests {
  use super::*;
  use serde_json::json;

  #[test]
  fn a_server_the_app_started_is_shown() {
    assert!(attachable(&json!({ "port": 4417, "pid": 1, "app": true }), &Value::Null));
    assert!(attachable(&json!({ "app": true }), &json!({ "developerMode": false })));
  }

  #[test]
  fn a_server_started_elsewhere_is_shown_only_with_developer_mode_and_its_option() {
    let terminal = json!({ "port": 4417, "pid": 1 });
    assert!(!attachable(&terminal, &Value::Null));
    assert!(!attachable(&terminal, &json!({})));
    assert!(!attachable(&json!({ "app": false }), &json!({})));
    assert!(!attachable(&terminal, &json!({ "developerMode": true })));
    assert!(!attachable(&terminal, &json!({ "attachRunningServers": true })));
    assert!(!attachable(&terminal, &json!({ "developerMode": "yes", "attachRunningServers": true })));
    assert!(attachable(&terminal, &json!({ "developerMode": true, "attachRunningServers": true })));
  }

  #[test]
  fn a_home_without_its_files_shows_no_foreign_server() {
    let home = std::env::temp_dir().join(format!("seismic-foreign-{}", uuid::Uuid::new_v4()));
    fs::create_dir_all(&home).unwrap();
    assert!(!attachable_in(&home));
    fs::write(home.join("server.json"), r#"{"port":4417,"pid":1}"#).unwrap();
    fs::write(home.join("settings.json"), "not json").unwrap();
    assert!(!attachable_in(&home));
    fs::write(home.join("settings.json"), r#"{"developerMode":true,"attachRunningServers":true}"#).unwrap();
    assert!(attachable_in(&home));
    fs::write(home.join("server.json"), r#"{"port":4417,"pid":1,"app":true}"#).unwrap();
    fs::remove_file(home.join("settings.json")).unwrap();
    assert!(attachable_in(&home));
    let _ = fs::remove_dir_all(&home);
  }
}
