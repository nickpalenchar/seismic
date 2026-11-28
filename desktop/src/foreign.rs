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
  path::{Path, PathBuf},
  sync::atomic::{AtomicU8, Ordering},
  thread,
  time::{Duration, Instant},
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

/// The port of a Seismic the window may not show that holds `home`: its entry is there and names a
/// process that still runs, whether or not it answers this moment (it may be busy, or restarting).
pub(crate) fn refused_port(home: &Path) -> Option<u16> {
  let entry = read(&home.join("server.json"))?;
  let port = u16::try_from(entry["port"].as_u64()?).ok()?;
  let runs = entry["pid"].as_i64().is_none_or(alive);
  (runs && refused_in(home)).then_some(port)
}

/// Whether process `pid` is there (signal 0 only asks; a process of another user is there too).
#[cfg(unix)]
fn alive(pid: i64) -> bool {
  extern "C" {
    fn kill(pid: i32, sig: i32) -> i32;
  }
  const EPERM: i32 = 1;
  let Ok(pid) = i32::try_from(pid) else { return false };
  // SAFETY: takes a pid and touches nothing else
  pid > 0 && (unsafe { kill(pid, 0) } == 0 || std::io::Error::last_os_error().raw_os_error() == Some(EPERM))
}

#[cfg(not(unix))]
fn alive(_: i64) -> bool {
  true
}

/// What the app's own server would run on after shutting the refused one down: `same` projects (the
/// home's file, or the other file that server ran with, which the app's server then starts with),
/// the `home`'s where that server had its repositories from its command line (`args`), or the
/// `home`'s where it could not be asked.
static PROJECTS: std::sync::Mutex<&'static str> = std::sync::Mutex::new("home");

/// The screen for the server at `port`.
pub(crate) fn screen_url(port: u16) -> Url {
  window::bundled_url(&format!("/index.html?foreign={port}&projects={}", PROJECTS.lock().unwrap()))
}

/// Where the projects of the server at `port` come from: `Some(file)` for a projects file, `None`
/// for repositories on its command line; `Err` where it does not tell.
fn projects_of(port: u16) -> Result<Option<PathBuf>, ()> {
  let req = ureq::get(&format!("http://127.0.0.1:{port}/api/v1/configuration")).timeout(Duration::from_secs(3));
  let req = match crate::key() {
    Some(key) => req.set(crate::KEY_HEADER, &key),
    None => req,
  };
  let text = req.call().map_err(|_| ())?.into_string().map_err(|_| ())?;
  projects_in(&serde_json::from_str(&text).map_err(|_| ())?)
}

/// `projects_of` from the answer of `GET /api/v1/configuration`.
fn projects_in(answer: &Value) -> Result<Option<PathBuf>, ()> {
  let configuration = &answer["configuration"];
  match configuration["source"].as_str() {
    Some("args") => Ok(None),
    Some("file") => configuration["file"].as_str().map(|f| Some(PathBuf::from(f))).ok_or(()),
    _ => Err(()),
  }
}

/// Whether `file` is the home's own projects file, which the app's server reads without being told.
fn home_file(home: &Path, file: &Path) -> bool {
  let own = home.join("projects.json");
  file == own || fs::canonicalize(file).ok().is_some_and(|f| fs::canonicalize(&own).is_ok_and(|o| o == f))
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
  let projects = projects_of(port);
  *PROJECTS.lock().unwrap() = match &projects {
    Ok(Some(_)) => "same",
    Ok(None) => "args",
    Err(()) => "home",
  };
  let shell = hosts::shell(app);
  shell.refuse_local(Some(port));
  let mut went_on = wait(app, seismic, home, port, &projects);
  shell.refuse_local(None);
  if went_on {
    // back to "Seismic is starting …" until the next server answers, the screen gone before a
    // last look at what the owner chose on it
    if let Some(w) = hosts::local_view(app).filter(shows_screen) {
      let _ = w.navigate(window::bundled_url("/"));
    }
    if seismic.foreign.0.swap(NONE, Ordering::SeqCst) == EXIT {
      seismic.stopping.store(true, Ordering::SeqCst);
      app.exit(0);
      went_on = false;
    }
  }
  went_on
}

/// How long the refused server may not answer before it counts as gone though its process runs:
/// as long as the app waits for a server of its own (`watch`), longer while it restarts.
fn patience(home: &Path) -> Duration {
  let restarting = read(&home.join("server.json")).is_some_and(|e| e["restarting"] == true);
  Duration::from_secs(if restarting { 90 } else { 30 })
}

fn wait(app: &AppHandle, seismic: &Seismic, home: &Path, port: u16, projects: &Result<Option<PathBuf>, ()>) -> bool {
  // in this machine's place: a remote host the owner uses stays in the window meanwhile
  let screen = || hosts::local_view(app);
  seismic.foreign.0.store(NONE, Ordering::SeqCst);
  let mut answered = Instant::now();
  let mut shutting_down = false;
  loop {
    if screen().is_some_and(|w| !shows_screen(&w)) {
      // a server's page there (attached until the owner turned attaching off) lets go as for a switch
      let _ = hosts::leave_local(app, screen_url(port));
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
    if choice == SHUT_DOWN {
      if crate::ask_stop(port, true) {
        shutting_down = true;
        // the app's server starts on the projects that one had, where they are in a file of its own
        if let Ok(Some(file)) = projects {
          if !home_file(home, file) {
            *seismic.config.lock().unwrap() = Some(file.clone());
          }
        }
      } else if let Some(w) = screen() {
        let _ = w.eval("window.seismicForeign?.('failed')");
      }
    }
    if crate::running(home) == Some(port) {
      answered = Instant::now();
    }
    // gone: its entry is (it gave it up, or its process ended), or it may be shown now; a moment
    // without an answer is not enough, unless it has not answered for long
    if refused_port(home) != Some(port) || answered.elapsed() > patience(home) && !shutting_down {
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
  fn the_projects_of_the_refused_server_come_from_its_configuration() {
    let answer = |source: &str, file: &str| json!({ "configuration": { "source": source, "file": file, "projects": [] } });
    assert_eq!(projects_in(&answer("file", "/work/team.json")), Ok(Some(PathBuf::from("/work/team.json"))));
    assert_eq!(projects_in(&answer("args", "/home/projects.json")), Ok(None));
    assert_eq!(projects_in(&json!({ "code": "notOwner" })), Err(()));
    let home = std::env::temp_dir().join(format!("seismic-foreign-{}", uuid::Uuid::new_v4()));
    fs::create_dir_all(&home).unwrap();
    assert!(home_file(&home, &home.join("projects.json")));
    assert!(!home_file(&home, Path::new("/work/team.json")));
    let _ = fs::remove_dir_all(&home);
  }

  #[cfg(unix)]
  #[test]
  fn a_refused_server_holds_the_home_while_its_process_runs() {
    let home = std::env::temp_dir().join(format!("seismic-foreign-{}", uuid::Uuid::new_v4()));
    fs::create_dir_all(&home).unwrap();
    assert_eq!(refused_port(&home), None);
    // this process stands in for one that runs but does not answer
    fs::write(home.join("server.json"), json!({ "port": 4417, "pid": std::process::id() }).to_string()).unwrap();
    assert_eq!(refused_port(&home), cfg!(target_os = "macos").then_some(4417));
    fs::write(home.join("server.json"), json!({ "port": 4417, "pid": i32::MAX }).to_string()).unwrap();
    assert_eq!(refused_port(&home), None);
    let _ = fs::remove_dir_all(&home);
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
