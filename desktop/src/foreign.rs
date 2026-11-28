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

/// What the owner chose on the screen, until the shell takes it; `CLOSED` while no refusal runs, so
/// that a choice either reaches the refusal or is refused, never lost between the two.
#[derive(Default)]
pub(crate) struct Choice(AtomicU8);

const CLOSED: u8 = 0;
const NONE: u8 = 1;
const SHUT_DOWN: u8 = 2;
const EXIT: u8 = 3;

/// How a refusal came out.
pub(crate) enum Refusal {
  /// The app ends.
  Exit,
  /// The server is gone, or may be shown now.
  Over,
  /// Its process runs, but it has not answered for longer than a server is given: the shell goes on
  /// as if it were gone (a server it starts finds the entry stale), and refuses it again only once it
  /// answers.
  Silent,
}

/// Whether the window may show the Seismic whose entry in the home is `entry` (server.json), under the
/// owner's settings there (settings.json), on a Mac (`mac`) or elsewhere: one the app started, one
/// any app may attach to with developer mode and its option on, and off a Mac any.
pub(crate) fn attachable(entry: &Value, settings: &Value, mac: bool) -> bool {
  !mac || entry["app"] == true || (settings["developerMode"] == true && settings["attachRunningServers"] == true)
}

/// A file of the home as read this moment: missing, or not readable yet (the server writes its files
/// in place, so a read can meet one half written), or its JSON.
enum Read {
  Missing,
  Unreadable,
  Json(Value),
}

fn read_file(path: &Path) -> Read {
  match fs::read_to_string(path) {
    Err(e) if e.kind() == std::io::ErrorKind::NotFound => Read::Missing,
    Err(_) => Read::Unreadable,
    Ok(text) => serde_json::from_str(&text).map_or(Read::Unreadable, Read::Json),
  }
}

fn read(path: &Path) -> Option<Value> {
  match read_file(path) {
    Read::Json(value) => Some(value),
    _ => None,
  }
}

/// Whether a Seismic runs on `home` (its entry is there) that the window may not show; `None` while
/// a file that decides it cannot be read, which changes nothing either way.
pub(crate) fn refused_in(home: &Path) -> Option<bool> {
  refused_at(home, cfg!(target_os = "macos"))
}

fn refused_at(home: &Path, mac: bool) -> Option<bool> {
  let entry = match read_file(&home.join("server.json")) {
    Read::Missing => return Some(false),
    Read::Unreadable => return None,
    Read::Json(entry) => entry,
  };
  if attachable(&entry, &Value::Null, mac) {
    return Some(false);
  }
  match read_file(&home.join("settings.json")) {
    Read::Missing => Some(true),
    Read::Unreadable => None,
    Read::Json(settings) => Some(!attachable(&entry, &settings, mac)),
  }
}

/// The port of a Seismic the window may not show that holds `home`: its entry is there and names a
/// process that still runs, whether or not it answers this moment (it may be busy, or restarting).
pub(crate) fn refused_port(home: &Path) -> Option<u16> {
  let (port, pid) = holder(home)?;
  let runs = pid.is_none_or(alive);
  (runs && refused_in(home) != Some(false)).then_some(port)
}

/// The port and process the home's entry names.
pub(crate) fn holder(home: &Path) -> Option<(u16, Option<i64>)> {
  let entry = read(&home.join("server.json"))?;
  Some((u16::try_from(entry["port"].as_u64()?).ok()?, entry["pid"].as_i64()))
}

/// A refused server given up as silent (`Refusal::Silent`, its port and process) once the app's own
/// server holds the home: should it answer again, both would run agents on the same home, so it is
/// asked to stop, as **Shut down server and continue** would. Whether it still needs watching: not
/// once its process is gone or it accepted the stop.
pub(crate) fn still_watched(given_up: (u16, Option<i64>)) -> bool {
  let (port, pid) = given_up;
  if !pid.is_none_or(alive) {
    return false;
  }
  !(serves(port, pid) && crate::answers(port) && crate::ask_stop(port, true))
}

/// Whether what listens on `port` is the Seismic process `pid` an entry names (the server itself, or
/// the supervisor whose child it is): only then may it get the owner's key. A supervisor can outlive
/// its server, and another program can take the port it gave up.
fn serves(port: u16, pid: Option<i64>) -> bool {
  let Some(pid) = pid else { return false };
  let listeners = listening(port);
  !listeners.is_empty() && listeners.iter().all(|&l| l == pid || parent(l) == Some(pid))
}

/// The processes listening on TCP `port` on this machine.
fn listening(port: u16) -> Vec<i64> {
  let out = std::process::Command::new("lsof").args(["-nP", &format!("-iTCP:{port}"), "-sTCP:LISTEN", "-t"]).output();
  out.map(|o| String::from_utf8_lossy(&o.stdout).split_whitespace().filter_map(|p| p.parse().ok()).collect()).unwrap_or_default()
}

/// The parent of process `pid`.
fn parent(pid: i64) -> Option<i64> {
  let out = std::process::Command::new("ps").args(["-o", "ppid=", "-p", &pid.to_string()]).output().ok()?;
  String::from_utf8_lossy(&out.stdout).trim().parse().ok()
}

/// The process of the entry while it names `port`.
fn pid_at(home: &Path, port: u16) -> Option<i64> {
  holder(home).filter(|(p, _)| *p == port).and_then(|(_, pid)| pid)
}

/// Whether the refused server at `port` still holds the home: its entry names it and its process
/// runs, or the entry is being written this moment.
fn holds(home: &Path, port: u16) -> bool {
  match read_file(&home.join("server.json")) {
    Read::Missing => false,
    Read::Unreadable => true,
    Read::Json(_) => refused_port(home) == Some(port),
  }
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

/// The screen for the server at `port`.
pub(crate) fn screen_url(port: u16) -> Url {
  window::bundled_url(&format!("/index.html?foreign={port}"))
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

/// The owner's choice on the screen: `shutDown` or `exit`, refused once that refusal is over; or
/// `open`, that server in the system's browser, signed in (it serves the same home, so the app's key
/// is its key too).
#[tauri::command]
pub fn foreign_server(app: AppHandle, webview: Webview, choice: String) -> Result<(), String> {
  if !shows_screen(&webview) {
    return Err("page".into());
  }
  if choice == "open" {
    let port = webview.url().ok().and_then(|u| u.query_pairs().find(|(k, _)| k == "foreign").and_then(|(_, v)| v.parse::<u16>().ok()));
    let port = port.ok_or("page")?;
    // off the main thread: it asks the server first; signed in only where it is that Seismic
    thread::spawn(move || {
      let link = if serves(port, pid_at(&crate::home(), port)) { crate::login_link(port, "/", true) } else { format!("http://127.0.0.1:{port}/") };
      crate::open_in_browser(&link);
    });
    return Ok(());
  }
  let choice = match choice.as_str() {
    "shutDown" => SHUT_DOWN,
    "exit" => EXIT,
    _ => return Err("choice".into()),
  };
  let state = &app.state::<std::sync::Arc<Seismic>>().foreign.0;
  let mut now = state.load(Ordering::SeqCst);
  while now != CLOSED {
    match state.compare_exchange(now, choice, Ordering::SeqCst, Ordering::SeqCst) {
      Ok(_) => return Ok(()),
      Err(seen) => now = seen,
    }
  }
  Err("over".into())
}

/// Shows why the window does not show the server at `port`, and waits for the owner or for that
/// server to go.
pub(crate) fn refuse(app: &AppHandle, seismic: &Seismic, home: &Path, port: u16) -> Refusal {
  // a projects file carried over from an earlier refusal belongs to that one
  *seismic.config.lock().unwrap() = None;
  let pid = pid_at(home, port);
  let projects = if serves(port, pid) { projects_of(port) } else { Err(()) };
  let shell = hosts::shell(app);
  shell.refuse_local(Some(port));
  seismic.foreign.0.store(NONE, Ordering::SeqCst);
  let mut outcome = wait(app, seismic, home, port, pid, &projects);
  // over in one step with the last look at the owner's choice: one made later is refused
  let last = seismic.foreign.0.swap(CLOSED, Ordering::SeqCst);
  shell.refuse_local(None);
  if matches!(outcome, Refusal::Exit) || last == EXIT {
    seismic.stopping.store(true, Ordering::SeqCst);
    app.exit(0);
    return Refusal::Exit;
  }
  // a shutdown chosen in the last moment, while the server fell silent: taken as one chosen before,
  // the app waiting for that server to end; one gone already needs none
  if last == SHUT_DOWN && matches!(outcome, Refusal::Silent) && shut_down(seismic, home, port, pid, &projects) {
    while holds(home, port) {
      if seismic.stopping.load(Ordering::SeqCst) {
        return Refusal::Exit;
      }
      thread::sleep(Duration::from_millis(400));
    }
    outcome = Refusal::Over;
  }
  // back to "Seismic is starting …" until the next server answers
  if let Some(w) = hosts::local_view(app).filter(shows_screen) {
    let _ = w.navigate(window::bundled_url("/"));
  }
  outcome
}

/// Asks the refused server to stop, as Quit stops the app's own (workers in the middle of a turn
/// pause first); whether it accepted. Then the app's server starts on its projects, where they are in
/// a file of its own rather than the home's: asked again now, as the server may not have answered
/// when the screen came up.
fn shut_down(seismic: &Seismic, home: &Path, port: u16, pid: Option<i64>, earlier: &Result<Option<PathBuf>, ()>) -> bool {
  if !serves(port, pid) {
    return false;
  }
  let projects = projects_of(port).or_else(|()| earlier.clone());
  if !crate::ask_stop(port, true) {
    return false;
  }
  if let Ok(Some(file)) = projects {
    if !home_file(home, &file) {
      *seismic.config.lock().unwrap() = Some(file);
    }
  }
  true
}

/// How long the refused server may not answer before it counts as gone though its process runs:
/// as long as the app waits for a server of its own (`watch`), longer while it restarts.
fn patience(home: &Path) -> Duration {
  let restarting = read(&home.join("server.json")).is_some_and(|e| e["restarting"] == true);
  Duration::from_secs(if restarting { 90 } else { 30 })
}

fn wait(app: &AppHandle, seismic: &Seismic, home: &Path, port: u16, pid: Option<i64>, projects: &Result<Option<PathBuf>, ()>) -> Refusal {
  // in this machine's place: a remote host the owner uses stays in the window meanwhile
  let screen = || hosts::local_view(app);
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
      return Refusal::Exit;
    }
    if choice == SHUT_DOWN {
      if shut_down(seismic, home, port, pid, projects) {
        shutting_down = true;
      } else if let Some(w) = screen() {
        let _ = w.eval("window.seismicForeign?.('failed')");
      }
    }
    if serves(port, pid) && crate::answers(port) {
      answered = Instant::now();
    }
    // gone: its entry is (it gave it up, or its process ended), or it may be shown now; a moment
    // without an answer is not enough
    if !holds(home, port) {
      return Refusal::Over;
    }
    if !shutting_down && answered.elapsed() > patience(home) {
      return Refusal::Silent;
    }
    thread::sleep(Duration::from_millis(400));
  }
}

#[cfg(test)]
mod tests {
  use super::*;
  use serde_json::json;

  #[test]
  fn the_owner_key_goes_only_to_the_process_the_entry_names() {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    let me = i64::from(std::process::id());
    assert!(serves(port, Some(me)));
    // the supervisor of the process that listens counts as the server
    assert!(serves(port, parent(me)));
    assert!(!serves(port, Some(me + 100_000)));
    assert!(!serves(port, None));
    drop(listener);
    // nobody listens: nothing to send the key to
    assert!(!serves(port, Some(me)));
  }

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
    assert_eq!(refused_at(&home, true), Some(false));
    fs::write(home.join("server.json"), r#"{"port":4417,"pid":1}"#).unwrap();
    assert_eq!(refused_at(&home, true), Some(true));
    // a settings file met half written decides nothing either way
    fs::write(home.join("settings.json"), r#"{"developerMode":tr"#).unwrap();
    assert_eq!(refused_at(&home, true), None);
    assert_eq!(refused_at(&home, false), Some(false));
    fs::write(home.join("settings.json"), r#"{"developerMode":true,"attachRunningServers":true}"#).unwrap();
    assert_eq!(refused_at(&home, true), Some(false));
    // the option turned off again while the server runs
    fs::write(home.join("settings.json"), r#"{"developerMode":true}"#).unwrap();
    assert_eq!(refused_at(&home, true), Some(true));
    // so is an entry met half written
    fs::write(home.join("server.json"), r#"{"port":44"#).unwrap();
    assert_eq!(refused_at(&home, true), None);
    assert!(holds(&home, 4417));
    fs::write(home.join("server.json"), r#"{"port":4417,"pid":1,"app":true}"#).unwrap();
    fs::remove_file(home.join("settings.json")).unwrap();
    assert_eq!(refused_at(&home, true), Some(false));
    assert!(!holds(&home, 4417));
    fs::remove_file(home.join("server.json")).unwrap();
    assert!(!holds(&home, 4417));
    let _ = fs::remove_dir_all(&home);
  }
}
