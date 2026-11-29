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
  sync::atomic::{AtomicU16, AtomicU8, Ordering},
  thread,
  time::Duration,
};

use serde_json::Value;
use tauri::{AppHandle, Manager, Url, Webview};

#[cfg(target_os = "macos")]
use std::{net::TcpStream, time::Instant};

use crate::{hosts, window, Seismic};

/// What the owner chose on the screen, until the shell takes it; `CLOSED` while no refusal runs, so
/// that a choice either reaches the refusal or is refused, never lost between the two. The port is
/// that of the server the screen now refuses: a page still showing an earlier one has no say.
#[derive(Default)]
pub(crate) struct Choice(AtomicU8, AtomicU16);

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

/// Whether the owner's developer option has the app attach to any server on the home (Configuration
/// → Developer → "Attach to running servers"). The app then works as it did before the refusal: it
/// does not check who listens on the port or accepted a connection before it sends the owner's key,
/// and a developer grants the permissions of the terminal as they come up.
#[cfg(target_os = "macos")]
pub(crate) fn attaches_any(home: &Path) -> bool {
  read(&home.join("settings.json")).is_some_and(|s| s["developerMode"] == true && s["attachRunningServers"] == true)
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

/// The Seismic the window may not show that holds `home`: its entry is there and names a
/// process that still runs, whether or not it answers this moment (it may be busy, or restarting).
pub(crate) fn refused_server(home: &Path) -> Option<(u16, Option<i64>)> {
  let (port, pid) = holder(home)?;
  let runs = pid.is_none_or(alive);
  (runs && refused_in(home) != Some(false)).then_some((port, pid))
}

/// The port and process the home's entry names.
pub(crate) fn holder(home: &Path) -> Option<(u16, Option<i64>)> {
  let entry = read(&home.join("server.json"))?;
  entry_holder(&entry)
}

fn entry_holder(entry: &Value) -> Option<(u16, Option<i64>)> {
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
  !crate::ask_stop_at(port, pid, true)
}

/// Whether what listens on `port` is the Seismic process `pid` an entry names (the server itself, or
/// the supervisor whose child it is). Only listeners that could receive a connection to IPv4
/// loopback count. The exact binding takes precedence over a wildcard binding.
#[cfg(target_os = "macos")]
pub(crate) fn serves(port: u16, pid: i64) -> bool {
  let sockets = tcp_sockets(port, "LISTEN");
  owned_by(loopback_listeners(&sockets, port), pid)
}

/// Check the accepted socket, in the server-to-client direction, before writing to this stream.
/// A listener snapshot alone cannot authorize a request: the port can change hands before connect.
#[cfg(target_os = "macos")]
pub(crate) fn accepted_by(stream: &TcpStream, port: u16, pid: i64) -> Option<bool> {
  let client = stream.local_addr().ok()?;
  let peer = format!("127.0.0.1:{port}->{client}");
  let owners = socket_owners(&tcp_sockets(port, "ESTABLISHED"), &peer);
  (!owners.is_empty()).then(|| owned_by(owners, pid))
}

#[cfg(target_os = "macos")]
fn tcp_sockets(port: u16, state: &str) -> String {
  let mut lsof = std::process::Command::new("/usr/sbin/lsof");
  lsof.args(["-nP", "-a", &format!("-iTCP:{port}"), &format!("-sTCP:{state}"), "-Fpn"]);
  output_within(&mut lsof).filter(|(ok, _)| *ok).map(|(_, out)| out).unwrap_or_default()
}

/// How long a check of who listens or accepted (`lsof`, `ps`) may take: one that takes longer
/// finds no one, and the request it guards fails rather than hold up the shell.
#[cfg(target_os = "macos")]
const CHECK_PATIENCE: Duration = Duration::from_secs(2);

/// What `command` writes, and whether it succeeded, once it ends within `CHECK_PATIENCE`; `None`
/// (and the command ended) when it takes longer.
#[cfg(target_os = "macos")]
fn output_within(command: &mut std::process::Command) -> Option<(bool, String)> {
  use std::{io::Read, process::Stdio};
  let mut child = command.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().ok()?;
  let mut stdout = child.stdout.take()?;
  // read beside the wait, so that a full pipe cannot keep the command from ending
  let reader = thread::spawn(move || {
    let mut out = String::new();
    stdout.read_to_string(&mut out).map(|_| out)
  });
  let deadline = Instant::now() + CHECK_PATIENCE;
  let status = loop {
    match child.try_wait() {
      Ok(Some(status)) => break status,
      Ok(None) if Instant::now() < deadline => thread::sleep(Duration::from_millis(5)),
      _ => {
        let _ = child.kill();
        let _ = child.wait();
        return None;
      }
    }
  };
  Some((status.success(), reader.join().ok()?.ok()?))
}

#[cfg(any(target_os = "macos", test))]
fn socket_owners(sockets: &str, address: &str) -> Vec<i64> {
  let mut pid: Option<i64> = None;
  let mut owners = Vec::new();
  for line in sockets.lines() {
    if let Some(process) = line.strip_prefix('p') {
      pid = process.parse().ok();
    } else if line.strip_prefix('n') == Some(address) {
      owners.extend(pid);
    }
  }
  owners
}

#[cfg(any(target_os = "macos", test))]
fn loopback_listeners(sockets: &str, port: u16) -> Vec<i64> {
  let exact = socket_owners(sockets, &format!("127.0.0.1:{port}"));
  if exact.is_empty() { socket_owners(sockets, &format!("*:{port}")) } else { exact }
}

#[cfg(target_os = "macos")]
fn owned_by(owners: Vec<i64>, pid: i64) -> bool {
  !owners.is_empty() && owners.into_iter().all(|owner| owner == pid || parent(owner) == Some(pid))
}

/// The parent of process `pid`.
#[cfg(target_os = "macos")]
fn parent(pid: i64) -> Option<i64> {
  let (_, out) = output_within(std::process::Command::new("/bin/ps").args(["-o", "ppid=", "-p", &pid.to_string()]))?;
  out.trim().parse().ok()
}

/// The process of the entry while it names `port`.
pub(crate) fn pid_at(home: &Path, port: u16) -> Option<i64> {
  holder(home).filter(|(p, _)| *p == port).and_then(|(_, pid)| pid)
}

/// Whether the same server still holds the home, even if the owner has enabled attachment.
fn holds(home: &Path, port: u16, pid: Option<i64>) -> bool {
  match read_file(&home.join("server.json")) {
    Read::Missing => false,
    Read::Unreadable => true,
    Read::Json(entry) => entry_holder(&entry) == Some((port, pid)) && pid.is_none_or(alive),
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
fn projects_of(port: u16, pid: Option<i64>) -> Result<Option<PathBuf>, ()> {
  let answer = crate::local_json(port, pid, "GET", "/api/v1/configuration", "", "").ok_or(())?;
  projects_in(&answer)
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

/// The port of the server the screen at `url` is about.
fn screen_port(url: &Url) -> Option<u16> {
  url.query()?.strip_prefix("foreign=")?.parse().ok()
}

pub(crate) fn is_screen(url: &Url) -> bool {
  window::bundled_page(url, "/index.html") && url.query().is_some_and(|q| q.starts_with("foreign="))
}

fn shows_screen(w: &Webview) -> bool {
  w.url().is_ok_and(|url| is_screen(&url))
}

/// The owner's choice on the screen: `shutDown` or `exit`, refused once that refusal is over.
#[tauri::command]
pub fn foreign_server(app: AppHandle, webview: Webview, choice: String) -> Result<(), String> {
  let foreign = &app.state::<std::sync::Arc<Seismic>>().foreign;
  if !webview.url().is_ok_and(|url| is_screen(&url) && screen_port(&url) == Some(foreign.1.load(Ordering::SeqCst))) {
    return Err("page".into());
  }
  let choice = match choice.as_str() {
    "shutDown" => SHUT_DOWN,
    "exit" => EXIT,
    _ => return Err("choice".into()),
  };
  let state = &foreign.0;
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
pub(crate) fn refuse(app: &AppHandle, seismic: &Seismic, home: &Path, port: u16, pid: Option<i64>) -> Refusal {
  // a projects file carried over from an earlier refusal belongs to that one
  *seismic.config.lock().unwrap() = None;
  let projects = projects_of(port, pid);
  let shell = hosts::shell(app);
  shell.refuse_local(Some(port));
  seismic.foreign.1.store(port, Ordering::SeqCst);
  seismic.foreign.0.store(NONE, Ordering::SeqCst);
  let mut outcome = wait(app, seismic, home, port, pid, &projects);
  // over in one step with the last look at the owner's choice: one made later is refused
  let mut last = seismic.foreign.0.swap(CLOSED, Ordering::SeqCst);
  if matches!(outcome, Refusal::Exit) || last == EXIT || seismic.stopping.load(Ordering::SeqCst) {
    shell.refuse_local(None);
    return Refusal::Exit;
  }
  // a shutdown chosen in the last moment, while the server fell silent: taken as one chosen before,
  // the app waiting for that server to end (the screen stays, its Exit still counts); one gone
  // already needs none
  if last == SHUT_DOWN && matches!(outcome, Refusal::Silent) && shut_down(seismic, home, port, pid, &projects) {
    seismic.foreign.0.store(NONE, Ordering::SeqCst);
    outcome = wait_for_stop(seismic, home, port, pid);
    last = seismic.foreign.0.swap(CLOSED, Ordering::SeqCst);
    if matches!(outcome, Refusal::Exit) || last == EXIT {
      shell.refuse_local(None);
      return Refusal::Exit;
    }
  }
  shell.refuse_local(None);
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
  let projects = projects_of(port, pid).or_else(|()| earlier.clone());
  if !crate::ask_stop_at(port, pid, true) {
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

fn wait_for_stop(seismic: &Seismic, home: &Path, port: u16, pid: Option<i64>) -> Refusal {
  loop {
    if seismic.stopping.load(Ordering::SeqCst) || seismic.foreign.0.load(Ordering::SeqCst) == EXIT {
      return Refusal::Exit;
    }
    if !holds(home, port, pid) {
      return Refusal::Over;
    }
    thread::sleep(Duration::from_millis(400));
  }
}

/// The pause between two passes of `wait`.
const POLL: Duration = Duration::from_millis(400);

/// How long the refused server has not answered, counted over the probes that ran rather than by
/// the clock: each failed probe adds the time it waited on the server (`crate::probe_at`: to
/// connect, to be accepted, for its answer; not this machine's checks of who listens), and one
/// `POLL` for the pause since the probe before it, where that one failed too and nothing else ran
/// between them. What else the loop does (an upload decision the owner takes in `leave_local`, a
/// stop the server refuses) adds nothing, however long it takes. An answer clears it.
#[derive(Default)]
struct Silence {
  silent: Duration,
  /// the last probe failed, and the loop only paused since
  failing: bool,
}

impl Silence {
  /// A probe, whether the server answered it and how long it waited on the server; the silence
  /// after it.
  fn probed(&mut self, answered: bool, waited: Duration) -> Duration {
    if answered {
      *self = Self::default();
      return Duration::ZERO;
    }
    self.silent += waited + if self.failing { POLL } else { Duration::ZERO };
    self.failing = true;
    self.silent
  }

  /// The loop did something other than pause since the last probe: the time until the next one is
  /// not the server's.
  fn interrupted(&mut self) {
    self.failing = false;
  }
}

fn wait(app: &AppHandle, seismic: &Seismic, home: &Path, port: u16, pid: Option<i64>, projects: &Result<Option<PathBuf>, ()>) -> Refusal {
  // in this machine's place: a remote host the owner uses stays in the window meanwhile
  let screen = || hosts::local_view(app);
  let mut silence = Silence::default();
  loop {
    if screen().is_some_and(|w| !shows_screen(&w)) {
      // a server's page there (attached until the owner turned attaching off) lets go as for a switch
      let _ = hosts::leave_local(app, screen_url(port));
      silence.interrupted();
    }
    // taken once, so that no choice made meanwhile is lost
    let choice = seismic.foreign.0.swap(NONE, Ordering::SeqCst);
    // quitting from the screen leaves that server running, as "Exit, leave server running" does
    if seismic.stopping.load(Ordering::SeqCst) || choice == EXIT {
      return Refusal::Exit;
    }
    if choice == SHUT_DOWN {
      silence.interrupted();
      if shut_down(seismic, home, port, pid, projects) {
        return wait_for_stop(seismic, home, port, pid);
      } else if let Some(w) = screen() {
        let _ = w.eval("window.seismicForeign?.('failed')");
      }
    }
    let (answered, waited) = crate::probe_at(port, pid);
    let silent = silence.probed(answered, waited);
    // gone: its entry is (it gave it up, or its process ended), or it may be shown now; a moment
    // without an answer is not enough
    if !holds(home, port, pid) || refused_in(home) == Some(false) {
      return Refusal::Over;
    }
    if silent > patience(home) {
      return Refusal::Silent;
    }
    thread::sleep(POLL);
  }
}

#[cfg(test)]
mod tests {
  use super::*;
  use serde_json::json;

  #[test]
  fn only_probes_that_went_unanswered_count_as_silence() {
    let ms = Duration::from_millis;
    let patience = Duration::from_secs(30);
    // the first failed probe adds only its own wait, however long the loop was held up before it
    let mut silence = Silence::default();
    assert_eq!(silence.probed(false, ms(10)), ms(10));
    let mut silence = Silence::default();
    silence.probed(true, ms(10));
    assert_eq!(silence.probed(false, ms(10)), ms(10));
    // failed probes one pause apart add the pause
    assert_eq!(silence.probed(false, ms(10)), ms(420));
    // what the loop did between two of them (the owner's upload decision, a refused stop) adds
    // nothing: just short of the patience, one more quick failed probe after it stays short
    let mut silence = Silence::default();
    let mut silent = Duration::ZERO;
    while silent + ms(400) < patience {
      silent = silence.probed(false, ms(10));
    }
    silence.interrupted();
    assert_eq!(silence.probed(false, ms(10)), silent + ms(10));
    // failed probes a pause apart for longer than the patience are silent
    for _ in 0..3 {
      silent = silence.probed(false, ms(10));
    }
    assert!(silent > patience);
    // as are probes the server holds up to their timeout, each counted in full
    let mut silence = Silence::default();
    for _ in 0..6 {
      silent = silence.probed(false, ms(5_500));
    }
    assert!(silent > patience);
    // an answer clears the silence
    assert_eq!(silence.probed(true, ms(10)), Duration::ZERO);
    assert_eq!(silence.probed(false, ms(10)), ms(10));
  }

  #[test]
  fn the_screen_names_the_port_of_its_server() {
    assert_eq!(screen_port(&screen_url(4417)), Some(4417));
    assert_eq!(screen_port(&window::bundled_url("/index.html?updating")), None);
  }

  #[cfg(target_os = "macos")]
  #[test]
  fn developer_attachment_needs_both_options() {
    let home = std::env::temp_dir().join(format!("seismic-attach-{}", std::process::id()));
    fs::create_dir_all(&home).unwrap();
    assert!(!attaches_any(&home));
    for (text, attaches) in [
      (r#"{"developerMode":true}"#, false),
      (r#"{"attachRunningServers":true}"#, false),
      (r#"{"developerMode":true,"attachRunningServers":true}"#, true),
    ] {
      fs::write(home.join("settings.json"), text).unwrap();
      assert_eq!(attaches_any(&home), attaches, "{text}");
    }
    fs::remove_dir_all(&home).unwrap();
  }

  #[test]
  fn the_loopback_binding_takes_precedence_over_other_listeners() {
    let other = "p7\nf4\nn[::1]:4417\np8\nf5\nn192.168.1.1:4417\n";
    assert!(loopback_listeners(other, 4417).is_empty());
    let wildcard = format!("{other}p9\nf6\nn*:4417\np10\nf7\nn*:4417\n");
    assert_eq!(loopback_listeners(&wildcard, 4417), [9, 10]);
    let exact = format!("{wildcard}p11\nf8\nn127.0.0.1:4417\n");
    assert_eq!(loopback_listeners(&exact, 4417), [11]);
    let established = format!("{exact}p12\nf9\nn127.0.0.1:51000->127.0.0.1:4417\np13\nf10\nn127.0.0.1:4417->127.0.0.1:51000\n");
    assert_eq!(socket_owners(&established, "127.0.0.1:4417->127.0.0.1:51000"), [13]);
  }

  #[cfg(target_os = "macos")]
  #[test]
  fn only_the_named_process_or_its_child_owns_the_connection() {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    let me = i64::from(std::process::id());
    assert!(serves(port, me));
    // the supervisor of the process that listens counts as the server
    let supervisor = parent(me).unwrap();
    assert!(serves(port, supervisor));
    assert!(!serves(port, me + 100_000));
    let stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
    assert_eq!(accepted_by(&stream, port, me), None);
    let (accepted, _) = listener.accept().unwrap();
    assert_eq!(accepted_by(&stream, port, me), Some(true));
    assert_eq!(accepted_by(&stream, port, supervisor), Some(true));
    assert_eq!(accepted_by(&stream, port, me + 100_000), Some(false));
    let awaiting_accept = TcpStream::connect(("127.0.0.1", port)).unwrap();
    assert_eq!(accepted_by(&awaiting_accept, port, me), None);
    drop(listener);
    assert!(!serves(port, me));
    assert_eq!(accepted_by(&stream, port, me), Some(true));
    drop(accepted);
    assert_eq!(accepted_by(&stream, port, me), None);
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
    let stopping = |answer: &str| crate::json_answer(answer).is_some_and(|v| v["stopping"] == true);
    let answer = |status: &str, body: &str| format!("HTTP/1.1 {status}\r\ncontent-type: application/json\r\n\r\n{body}");
    assert!(stopping(&answer("200 OK", r#"{"stopping":true}"#)));
    assert!(!stopping(&answer("200 OK", r#"{"stopping":false}"#)));
    assert!(!stopping(&answer("401 Unauthorized", r#"{"code":"notOwner"}"#)));
    assert!(!stopping(&answer("500 Internal Server Error", r#"{"stopping":true}"#)));
    assert!(!stopping(""));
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
    assert_eq!(refused_server(&home), None);
    // this process stands in for one that runs but does not answer
    fs::write(home.join("server.json"), json!({ "port": 4417, "pid": std::process::id() }).to_string()).unwrap();
    assert_eq!(refused_server(&home), cfg!(target_os = "macos").then_some((4417, Some(i64::from(std::process::id())))));
    fs::write(home.join("server.json"), json!({ "port": 4417, "pid": i32::MAX }).to_string()).unwrap();
    assert_eq!(refused_server(&home), None);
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
    assert!(holds(&home, 4417, Some(1)));
    fs::write(home.join("server.json"), r#"{"port":4417,"pid":1,"app":true}"#).unwrap();
    fs::remove_file(home.join("settings.json")).unwrap();
    assert_eq!(refused_at(&home, true), Some(false));
    assert!(holds(&home, 4417, Some(1)));
    fs::remove_file(home.join("server.json")).unwrap();
    assert!(!holds(&home, 4417, Some(1)));
    let _ = fs::remove_dir_all(&home);
  }

  #[test]
  fn quit_can_end_an_accepted_shutdown_wait_while_the_server_holds_the_home() {
    let home = std::env::temp_dir().join(format!("seismic-foreign-{}", uuid::Uuid::new_v4()));
    fs::create_dir_all(&home).unwrap();
    let pid = i64::from(std::process::id());
    fs::write(home.join("server.json"), json!({"port": 4417, "pid": pid}).to_string()).unwrap();
    fs::write(home.join("settings.json"), r#"{"developerMode":true,"attachRunningServers":true}"#).unwrap();
    assert!(holds(&home, 4417, Some(pid)));
    let seismic = Seismic::default();
    seismic.foreign.0.store(EXIT, Ordering::SeqCst);
    assert!(matches!(wait_for_stop(&seismic, &home, 4417, Some(pid)), Refusal::Exit));
    seismic.foreign.0.store(CLOSED, Ordering::SeqCst);
    seismic.stopping.store(true, Ordering::SeqCst);
    assert!(matches!(wait_for_stop(&seismic, &home, 4417, Some(pid)), Refusal::Exit));
    fs::remove_dir_all(home).unwrap();
  }
}
