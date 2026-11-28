// On a Mac, a Seismic on the home that the app did not start: one from `bun start` in a terminal,
// over SSH or by launchd (no `app` in its entry, src/server/instance.ts). macOS counts a process as
// part of the app that started it, so that server and every agent it runs hold the permissions of
// whatever started it, not the ones the owner grants Seismic (permissions/). The window shows such a
// server only with the owner's developer option on (Configuration → Developer → "Attach to running
// servers", `developerMode` and `attachRunningServers` in the home's settings.json); otherwise it
// shows why it does not (ui/index.html?foreign=<port>) with two ways on: shut that server down and
// start the app's own, or quit and leave it running. Turning the option off while the window shows
// such a server leaves it for that screen too. Elsewhere (Windows, Linux) no permission depends on
// who started the server, and the app shows any server on the home, as before.
// While a remote host fills the window the screen waits in this machine's place: selecting This
// Machine shows it (hosts/, `refuse_local`).

use std::{
  fs,
  path::Path,
  sync::atomic::{AtomicU8, Ordering},
  thread,
  time::Duration,
};

use serde_json::Value;
use tauri::{AppHandle, Manager, Url, Webview};

use crate::{hosts, window, Seismic};

/// What the owner chose on the screen, until the shell takes it.
#[derive(Default)]
pub(crate) struct Choice(AtomicU8);

const NONE: u8 = 0;
const SHUT_DOWN: u8 = 1;
const EXIT: u8 = 2;

/// Whether the window may show the Seismic whose entry in the home is `entry` (server.json), under the
/// owner's settings there (settings.json), on a Mac (`mac`) or elsewhere: one the app started, one
/// any app may attach to with developer mode and its option on, and off a Mac any.
pub(crate) fn attachable(entry: &Value, settings: &Value, mac: bool) -> bool {
  !mac || entry["app"] == true || (settings["developerMode"] == true && settings["attachRunningServers"] == true)
}

fn read(path: &Path) -> Option<Value> {
  fs::read_to_string(path).ok().and_then(|text| serde_json::from_str(&text).ok())
}

/// Whether a Seismic runs on `home` (its entry is there) that the window may not show.
pub(crate) fn refused_in(home: &Path) -> bool {
  refused_at(home, cfg!(target_os = "macos"))
}

fn refused_at(home: &Path, mac: bool) -> bool {
  read(&home.join("server.json")).is_some_and(|entry| !attachable(&entry, &read(&home.join("settings.json")).unwrap_or(Value::Null), mac))
}

/// The screen for the server at `port`.
pub(crate) fn screen_url(port: u16) -> Url {
  window::bundled_url(&format!("/index.html?foreign={port}"))
}

fn shows_screen(w: &Webview) -> bool {
  w.url().is_ok_and(|url| window::bundled_page(&url, "/index.html") && url.query().is_some_and(|q| q.starts_with("foreign=")))
}

/// The owner's choice on the screen: `shutDown` or `exit`.
#[tauri::command]
pub fn foreign_server(app: AppHandle, webview: Webview, choice: String) -> Result<(), String> {
  if !shows_screen(&webview) {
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
  let shell = hosts::shell(app);
  shell.refuse_local(Some(port));
  let went_on = wait(app, seismic, home, port);
  shell.refuse_local(None);
  if went_on {
    // back to "Seismic is starting …" until the next server answers
    if let Some(w) = hosts::local_view(app).filter(shows_screen) {
      let _ = w.navigate(window::bundled_url("/"));
    }
  }
  went_on
}

fn wait(app: &AppHandle, seismic: &Seismic, home: &Path, port: u16) -> bool {
  // in this machine's place: a remote host the owner uses stays in the window meanwhile
  let screen = || hosts::local_view(app);
  seismic.foreign.0.store(NONE, Ordering::SeqCst);
  loop {
    if let Some(w) = screen().filter(|w| !shows_screen(w)) {
      let _ = w.navigate(screen_url(port));
    }
    // taken once, so that no choice made meanwhile is lost
    let choice = seismic.foreign.0.swap(NONE, Ordering::SeqCst);
    // quitting from the screen leaves that server running, as "Stop and Exit" does
    if seismic.stopping.load(Ordering::SeqCst) || choice == EXIT {
      seismic.stopping.store(true, Ordering::SeqCst);
      app.exit(0);
      return false;
    }
    // as Quit stops the app's own: workers in the middle of a turn pause first
    if choice == SHUT_DOWN && !crate::ask_stop(port, true) {
      if let Some(w) = screen() {
        let _ = w.eval("window.seismicForeign?.('failed')");
      }
    }
    if crate::running(home) != Some(port) || !refused_in(home) {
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
    assert!(attachable(&json!({ "port": 4417, "pid": 1, "app": true }), &Value::Null, true));
    assert!(attachable(&json!({ "app": true }), &json!({ "developerMode": false }), true));
  }

  #[test]
  fn on_a_mac_a_server_started_elsewhere_is_shown_only_with_developer_mode_and_its_option() {
    let terminal = json!({ "port": 4417, "pid": 1 });
    assert!(!attachable(&terminal, &Value::Null, true));
    assert!(!attachable(&terminal, &json!({}), true));
    assert!(!attachable(&json!({ "app": false }), &json!({}), true));
    assert!(!attachable(&terminal, &json!({ "developerMode": true }), true));
    assert!(!attachable(&terminal, &json!({ "attachRunningServers": true }), true));
    assert!(!attachable(&terminal, &json!({ "developerMode": "yes", "attachRunningServers": true }), true));
    assert!(attachable(&terminal, &json!({ "developerMode": true, "attachRunningServers": true }), true));
  }

  #[test]
  fn shutting_down_counts_only_when_the_server_says_it_stops() {
    let answer = |status: &str, body: &str| format!("HTTP/1.1 {status}\r\ncontent-type: application/json\r\n\r\n{body}");
    assert!(crate::stop_accepted(&answer("200 OK", r#"{"stopping":true}"#)));
    assert!(!crate::stop_accepted(&answer("200 OK", r#"{"stopping":false}"#)));
    assert!(!crate::stop_accepted(&answer("401 Unauthorized", r#"{"code":"notOwner"}"#)));
    assert!(!crate::stop_accepted(&answer("500 Internal Server Error", r#"{"stopping":true}"#)));
    assert!(!crate::stop_accepted(""));
  }

  #[test]
  fn off_a_mac_any_server_is_shown() {
    assert!(attachable(&json!({ "port": 4417, "pid": 1 }), &Value::Null, false));
    assert!(attachable(&json!({ "port": 4417, "pid": 1 }), &json!({ "developerMode": false }), false));
  }

  #[test]
  fn the_home_tells_whether_its_server_is_refused() {
    let home = std::env::temp_dir().join(format!("seismic-foreign-{}", uuid::Uuid::new_v4()));
    fs::create_dir_all(&home).unwrap();
    // no server: nothing to refuse (a server that stopped gave its entry up)
    assert!(!refused_at(&home, true));
    fs::write(home.join("server.json"), r#"{"port":4417,"pid":1}"#).unwrap();
    fs::write(home.join("settings.json"), "not json").unwrap();
    assert!(refused_at(&home, true));
    assert!(!refused_at(&home, false));
    fs::write(home.join("settings.json"), r#"{"developerMode":true,"attachRunningServers":true}"#).unwrap();
    assert!(!refused_at(&home, true));
    // the option turned off again while the server runs
    fs::write(home.join("settings.json"), r#"{"developerMode":true}"#).unwrap();
    assert!(refused_at(&home, true));
    fs::write(home.join("server.json"), r#"{"port":4417,"pid":1,"app":true}"#).unwrap();
    fs::remove_file(home.join("settings.json")).unwrap();
    assert!(!refused_at(&home, true));
    let _ = fs::remove_dir_all(&home);
  }
}
