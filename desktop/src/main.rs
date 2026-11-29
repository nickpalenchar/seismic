// Seismic as an app: a window on the project of the compiled server (`seismic-server`, a sidecar beside
// this program, built by scripts/build-app.ts), which the shell starts and stops.
//
// - One Seismic per home: when one runs on the home already ($SEISMIC_HOME/server.json, written by the
//   server), the window opens on it instead of starting a second. On a Mac, one started elsewhere
//   (`bun start` in a terminal) only with the owner's developer option, else the window offers to
//   shut it down (foreign.rs). Whoever started the one it shows, it stops when the app
//   quits. A selected remote host stays open when only the local server stops.
// - The server picks no port of its own: 4417 ($SEISMIC_PORT) when free, else one the system hands out.
// - Quitting stops the server through `POST /api/v1/server/stop`, the way Ctrl-C does: workers in the middle
//   of a turn pause first (at most 15 minutes), and the window shows that until the server is gone.
//   Quitting again goes ahead at once. No signal: Windows has no SIGTERM, and a killed server would
//   cut its workers off mid-turn. The app ends when the server does.
// - Single instance: starting the app again brings its window to the front.
// - Every request to the server names the owner's key from the home (`owner.key`,
//   src/server/owner.ts); the window signs in through a link the shell asks the server for
//   (`POST /api/v1/access/login-links`).
// - Links to anything but the project, and new windows, open in the default browser; so does
//   "Open in Browser" (the page offers it when it finds `window.seismicApp`, the macOS menu too),
//   through a link that signs that one browser in.
// - The page gets the microphone without asking (it records only while Space or the mic button is
//   held); the system asks once for the app. WebKitGTK has media streams off until turned on here.
// - Downloads go into the Downloads folder and are shown there.
// - A newer release is downloaded in the background, shown in the bar and installed when the owner
//   says so, once the workers paused (update.rs).
// - SEISMIC_APP_CHECK=<url of a module>: each window's page imports it once it has loaded (window/)
//   (scripts/check-app.ts checks the microphone and video in the webview that way).
// - In debug builds, SEISMIC_APP_CHECK_EARLY=1 starts the check at document initialization, and
//   SEISMIC_APP_CHECK_LEASE=<file> ties the shell to a scratch check: the check removes the lease
//   to stop its shell, including any relaunched instance.
// - SEISMIC_CHECKOUT=<checkout>: started from a checkout (`bun run app`, scripts/app.ts), the shell
//   starts `bun <checkout>/src/server/main.ts` (SEISMIC_BUN names the bun) instead of the sidecar,
//   which then updates itself from its checkout as `bun start` does. Installed from a checkout
//   (`bun run app install`), the shell has both compiled in (SEISMIC_BUILT_CHECKOUT, SEISMIC_BUILT_BUN),
//   and builds itself anew when desktop/ changes there (update.rs).
// - Starting again (an update, a new build) restores the window's placement, selected host
//   and route (`relaunch`, window/placed.rs).
// - Desktop hosts (docs/design/desktop-hosts.md): one native window, with a fresh
//   origin-scoped webview per switch. Host state and commands are in hosts/, with native
//   webview policy in window/ and the macOS Host menu in menu.rs.
// - On a Mac an Seismic that runs without the app that started it lacks the system's permissions for
//   that app (the local network): the shell has it end once its workers paused and starts it again
//   under itself (`orphaned`).

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod foreign;
mod hosts;
mod menu;
mod permissions;
mod update;
mod window;

use std::{
  fs,
  io::{Read, Write},
  net::{SocketAddr, TcpListener, TcpStream},
  path::{Path, PathBuf},
  process::{Child, Command, Stdio},
  sync::{
    atomic::{AtomicBool, AtomicU16, Ordering},
    Arc, Mutex, OnceLock,
  },
  thread,
  time::{Duration, Instant},
};

use tauri::{AppHandle, DragDropEvent, Manager, PhysicalPosition, RunEvent, Url, Webview, WindowEvent};
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};
use window::{placed, Own};

const SERVER: &str = if cfg!(windows) { "seismic-server.exe" } else { "seismic-server" };
const DEFAULT_PORT: u16 = 4417;
/// How long the server may take to answer after it was started.
const START_PATIENCE: Duration = Duration::from_secs(120);
/// How long the sign-in of a server that answered is tried again before the app gives up.
const SIGN_IN_PATIENCE: Duration = Duration::from_secs(15);
const KEY_HEADER: &str = "X-Seismic-Key";
const STOP_ONCE_HEADER: &str = "X-Seismic-Stop-Once: 1\r\n";

/// Seismic's home, once known.
static HOME: OnceLock<PathBuf> = OnceLock::new();

/// The owner's key in the home, which the server makes when it first starts.
fn key() -> Option<String> {
  let key = fs::read_to_string(HOME.get()?.join("owner.key")).ok()?;
  Some(key.trim().to_string()).filter(|k| !k.is_empty())
}

/// A destination for local navigation. On a Mac, a failed peer check also rules out opening
/// the raw address, since a browser or webview can already hold cookies for loopback.
fn login_link(port: u16, next: &str, once: bool) -> Option<String> {
  sign_in_link(port, next, once).or_else(|| (!cfg!(target_os = "macos")).then(|| format!("http://127.0.0.1:{port}{next}")))
}

/// The server's sign-in link, which only a server that answers at `port` gives.
pub(crate) fn sign_in_link(port: u16, next: &str, once: bool) -> Option<String> {
  post(port, "/api/v1/access/login-links", &serde_json::json!({ "next": next, "once": once }))
    .and_then(|v| v["url"].as_str().map(String::from))
}

/// What the shell knows of the Seismic its window shows.
#[derive(Default)]
pub(crate) struct Seismic {
  /// Where it answers; 0 until known.
  pub(crate) port: AtomicU16,
  /// Started in this run: the shell sees it end, and how (an update is installed then).
  pub(crate) child: AtomicBool,
  /// The server answers, but its webview can still be waiting for an attachment.
  pub(crate) attaching: AtomicBool,
  /// The owner quit; the server is told once it answers.
  pub(crate) stopping: AtomicBool,
  /// The shell starts again (`relaunch`): leaving, it does not stop the server.
  relaunching: AtomicBool,
  /// For Tauri's fallback launcher, which runs once its old instance has cleaned up.
  rebuild_on_exit: Mutex<Option<uuid::Uuid>>,
  /// Where the window opens: the page it showed before the shell started again, else the project.
  first: Mutex<Option<String>>,
  /// The owner's answer on the screen about a server the app did not start (foreign.rs).
  foreign: foreign::Choice,
  /// The projects file the server starts with, where it is not the home's own: the one a server the
  /// owner had the app shut down ran with (foreign.rs).
  config: Mutex<Option<PathBuf>>,
}

impl Seismic {
  pub(crate) fn remember_page(&self, next: Option<String>) {
    *self.first.lock().unwrap() = next;
  }
}

pub(crate) fn local_origin(port: u16) -> String {
  if port == 80 {
    "http://127.0.0.1".into()
  } else {
    format!("http://127.0.0.1:{port}")
  }
}

/// An environment variable of Seismic by its name without the prefix: `SEISMIC_<name>`, else the
/// name from before the rename, `OBEYA_<name>`.
pub(crate) fn seismic_env(name: &str) -> Option<std::ffi::OsString> {
  std::env::var_os(format!("SEISMIC_{name}")).or_else(|| std::env::var_os(format!("OBEYA_{name}")))
}

/// The checkout whose server the shell starts, when it runs from one rather than with its sidecar.
pub(crate) fn checkout() -> Option<PathBuf> {
  seismic_env("CHECKOUT")
    .map(PathBuf::from)
    .or_else(|| option_env!("SEISMIC_BUILT_CHECKOUT").or(option_env!("OBEYA_BUILT_CHECKOUT")).filter(|c| !c.is_empty()).map(PathBuf::from))
}

/// The bun that runs the checkout's server: the one named, else the one it was built with while
/// that is there, else whichever the PATH has.
pub(crate) fn bun() -> std::ffi::OsString {
  seismic_env("BUN")
    .or_else(|| option_env!("SEISMIC_BUILT_BUN").or(option_env!("OBEYA_BUILT_BUN")).filter(|b| Path::new(b).exists()).map(Into::into))
    .unwrap_or_else(|| "bun".into())
}

/// Asks the server at `port` to stop (`once`: workers in the middle of a turn pause first); whether
/// it took the request and stops. A refusal (another owner's key, a server that cannot stop itself)
/// is false, as is no answer.
fn ask_stop(port: u16, once: bool) -> bool {
  ask_stop_at(port, local_pid(port), once)
}

fn ask_stop_at(port: u16, pid: Option<i64>, once: bool) -> bool {
  local_json(port, pid, "POST", "/api/v1/server/stop", if once { STOP_ONCE_HEADER } else { "" }, "")
    .is_some_and(|v| v["stopping"] == true)
}

fn local_pid(port: u16) -> Option<i64> {
  HOME.get().and_then(|home| foreign::pid_at(home, port))
}

/// A local HTTP request. On a Mac, authenticate only on the socket accepted by the named server
/// or its supervisor's child; with the owner's developer option attaching to any server, nobody
/// checks (the app works as it did before the refusal). No reconnect or redirect can forward the
/// credential.
fn request(port: u16, pid: Option<i64>, method: &str, path: &str, header: &str, body: &str) -> Option<TcpStream> {
  let mut waited = Duration::ZERO;
  request_waiting(port, pid, method, path, header, body, &mut waited)
}

/// `request`, adding to `waited` the time it spent waiting on the server: to connect, and to be
/// accepted up to the time the server is given for it. The checks of who listens and accepted
/// (`lsof`, `ps`) are this machine's: the one before connecting does not count, and the ones
/// while it waits to be accepted add no more than that limit.
fn request_waiting(port: u16, _pid: Option<i64>, method: &str, path: &str, header: &str, body: &str, waited: &mut Duration) -> Option<TcpStream> {
  #[cfg(target_os = "macos")]
  let pid = if HOME.get().is_some_and(|home| foreign::attaches_any(home)) { None } else { Some(_pid.filter(|&pid| foreign::serves(port, pid))?) };
  let addr = SocketAddr::from(([127, 0, 0, 1], port));
  let connecting = Instant::now();
  let connected = TcpStream::connect_timeout(&addr, Duration::from_millis(500));
  *waited += connecting.elapsed();
  let mut s = connected.ok()?;
  #[cfg(target_os = "macos")]
  if let Some(pid) = pid {
    // connect can finish before the server accepts. Wait briefly for this connection's peer: the
    // server's time up to that limit, however long the checks in between took.
    let (accepting, patience) = (Instant::now(), Duration::from_millis(500));
    let accepted = loop {
      match foreign::accepted_by(&s, port, pid) {
        Some(true) => break true,
        None if accepting.elapsed() < patience => thread::sleep(Duration::from_millis(25)),
        _ => break false,
      }
    };
    *waited += accepting.elapsed().min(patience);
    if !accepted {
      return None;
    }
  }
  s.set_read_timeout(Some(Duration::from_secs(5))).ok()?;
  s.set_write_timeout(Some(Duration::from_secs(2))).ok()?;
  let key = key().map(|k| format!("{KEY_HEADER}: {k}\r\n")).unwrap_or_default();
  write!(
    s,
    "{method} {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n{key}{header}Content-Length: {}\r\nConnection: close\r\n\r\n{body}",
    body.len()
  )
  .ok()?;
  Some(s)
}

fn local_json(port: u16, pid: Option<i64>, method: &str, path: &str, header: &str, body: &str) -> Option<serde_json::Value> {
  let mut stream = request(port, pid, method, path, header, body)?;
  let mut answer = String::new();
  stream.read_to_string(&mut answer).ok()?;
  json_answer(&answer)
}

fn json_answer(answer: &str) -> Option<serde_json::Value> {
  let (head, body) = answer.split_once("\r\n\r\n")?;
  let status: u16 = head.split_ascii_whitespace().nth(1)?.parse().ok()?;
  (200..300).contains(&status).then(|| serde_json::from_str(body).ok()).flatten()
}

/// The agent for requests that name the owner's key: it follows no redirect, as ureq would send
/// the key on to wherever one leads.
fn to_server() -> ureq::Agent {
  ureq::AgentBuilder::new().redirects(0).build()
}

/// A JSON request to the server that names the owner's key; its answer, or none when it fails.
#[cfg(target_os = "macos")]
pub(crate) fn post(port: u16, path: &str, body: &serde_json::Value) -> Option<serde_json::Value> {
  local_json(port, local_pid(port), "POST", path, "Content-Type: application/json\r\n", &body.to_string())
}

#[cfg(not(target_os = "macos"))]
pub(crate) fn post(port: u16, path: &str, body: &serde_json::Value) -> Option<serde_json::Value> {
  let req = to_server().post(&format!("http://127.0.0.1:{port}{path}")).timeout(Duration::from_secs(2));
  let req = match key() {
    Some(key) => req.set(KEY_HEADER, &key),
    None => req,
  };
  let res = req.set("content-type", "application/json").send_string(&body.to_string()).ok()?;
  Some(serde_json::from_str(&res.into_string().ok()?).unwrap_or(serde_json::Value::Null))
}

/// A JSON read from the server that names the owner's key; its answer, or none when it fails.
pub(crate) fn get(port: u16, path: &str) -> Option<serde_json::Value> {
  let req = to_server().get(&format!("http://127.0.0.1:{port}{path}")).timeout(Duration::from_secs(2));
  let req = match key() {
    Some(key) => req.set(KEY_HEADER, &key),
    None => req,
  };
  serde_json::from_str(&req.call().ok()?.into_string().ok()?).ok()
}

fn answers(port: u16) -> bool {
  answers_at(port, local_pid(port))
}

fn answers_at(port: u16, pid: Option<i64>) -> bool {
  probe_at(port, pid).0
}

/// Whether the server at `port` answers its health check, and how long the check waited on the
/// server for it (`request_waiting`, then its answer).
fn probe_at(port: u16, pid: Option<i64>) -> (bool, Duration) {
  let mut waited = Duration::ZERO;
  let Some(mut stream) = request_waiting(port, pid, "GET", "/api/v1/health", "", "", &mut waited) else { return (false, waited) };
  let mut head = [0u8; 12];
  let reading = Instant::now();
  let answered = stream.read_exact(&mut head).is_ok() && &head[9..12] == b"200";
  (answered, waited + reading.elapsed())
}

pub(crate) fn home() -> PathBuf {
  seismic_env("HOME").map(PathBuf::from).unwrap_or_else(|| {
    // the default home moved from ~/.obeya to ~/.seismic (src/server/homeMove.ts), by the server's
    // first start after the rename: until then the old one is the home, so that nothing (the log, the
    // window's place) makes ~/.seismic before the server moves ~/.obeya there; its symlink then leads on
    let user = std::env::home_dir().unwrap_or_default();
    let (new, old) = (user.join(".seismic"), user.join(".obeya"));
    if !new.exists() && old.is_dir() { old } else { new }
  })
}

/// The home's entry of the Seismic that runs on it (src/server/instance.ts).
#[cfg(target_os = "macos")]
fn entry(home: &Path) -> Option<serde_json::Value> {
  serde_json::from_str(&fs::read_to_string(home.join("server.json")).ok()?).ok()
}

/// The port of the Seismic that runs on `home`.
fn running(home: &Path) -> Option<u16> {
  let (port, pid) = foreign::holder(home)?;
  answers_at(port, pid).then_some(port)
}

/// Whether the Seismic that runs on `home` runs without the app that started it. On a Mac the system
/// grants its permissions (the local network, the microphone) to the app a process counts as part
/// of: the one that started it, or started what started it. Once that app has ended (it crashed, or
/// was killed) the server counts as its own, or as the ended one's, and every LAN connection of its
/// workers fails with "No route to host". Only a server an app started (`app` in its entry) counts:
/// one started from a terminal, over SSH or by launchd runs as its owner meant it to.
#[cfg(target_os = "macos")]
fn orphaned(home: &Path) -> bool {
  extern "C" {
    fn responsibility_get_pid_responsible_for_pid(pid: i32) -> i32;
    fn kill(pid: i32, sig: i32) -> i32;
  }
  const ESRCH: i32 = 3;
  let Some(entry) = entry(home).filter(|e| e["app"] == true) else { return false };
  let Some(pid) = entry["pid"].as_i64().and_then(|p| i32::try_from(p).ok()) else { return false };
  // SAFETY: both take a pid and touch nothing else; signal 0 only asks whether the process is there
  let responsible = unsafe { responsibility_get_pid_responsible_for_pid(pid) };
  responsible > 0 && (responsible == pid || (unsafe { kill(responsible, 0) } != 0 && std::io::Error::last_os_error().raw_os_error() == Some(ESRCH)))
}

#[cfg(not(target_os = "macos"))]
fn orphaned(_: &Path) -> bool {
  false
}

fn pick_port() -> u16 {
  let want = seismic_env("PORT").and_then(|p| p.into_string().ok()).and_then(|p| p.parse().ok()).unwrap_or(DEFAULT_PORT);
  if TcpListener::bind(("127.0.0.1", want)).is_ok() {
    return want;
  }
  TcpListener::bind(("127.0.0.1", 0))
    .and_then(|l| l.local_addr())
    .map(|a| a.port())
    .unwrap_or(want)
}

/// Files dragged over the window: the webview hands them to the app rather than the page (so the app
/// learns their paths, which a page never does), and the app passes on to the page where the drag is
/// and, at the drop, the paths (src/ui/appDrop.ts).
fn dragged(w: &Webview, drag: &DragDropEvent) {
  // where, in the page's CSS pixels: Windows gives the window's own pixels, macOS and Linux points already
  let at = |p: &PhysicalPosition<f64>| {
    let scale = if cfg!(windows) { w.window().scale_factor().unwrap_or(1.0) } else { 1.0 };
    (p.x / scale, p.y / scale)
  };
  let js = match drag {
    DragDropEvent::Enter { position, .. } | DragDropEvent::Over { position } => {
      let (x, y) = at(position);
      format!("window.seismicDrag?.('over', {x}, {y})")
    }
    DragDropEvent::Drop { paths, position } => {
      let (x, y) = at(position);
      let paths: Vec<String> = paths.iter().map(|p| p.to_string_lossy().into_owned()).collect();
      format!("window.seismicDrag?.('drop', {x}, {y}, {})", serde_json::to_string(&paths).unwrap_or_else(|_| "[]".into()))
    }
    DragDropEvent::Leave => "window.seismicDrag?.('leave', 0, 0)".into(),
    _ => return,
  };
  let _ = w.eval(js);
}

pub(crate) fn main_window(app: &AppHandle) -> Option<tauri::Window> {
  app.get_window(hosts::WINDOW)
}

fn show(app: &AppHandle) {
  if let Some(w) = main_window(app) {
    hosts::show(&w);
  }
}

/// A page of Seismic's in the system's browser, signed in there through a link of its own; another link as `open_in_browser`.
pub(crate) fn open_outside(port: Option<u16>, url: &Url) {
  let Some(port) = port.filter(|p| Own::Local(Some(*p)).at(url)) else {
    return open_in_browser(url.as_str());
  };
  let next = next_of(url);
  // off the main thread: it asks the server first
  thread::spawn(move || {
    if let Some(link) = login_link(port, &next, true) {
      open_in_browser(&link);
    }
  });
}

/// Where `url` leads within Seismic, for a link that signs in and leads there.
pub(crate) fn next_of(url: &Url) -> String {
  match (url.query(), url.fragment()) {
    (Some(q), Some(f)) => format!("{}?{q}#{f}", url.path()),
    (Some(q), None) => format!("{}?{q}", url.path()),
    (None, Some(f)) => format!("{}#{f}", url.path()),
    (None, None) => url.path().to_string(),
  }
}

/// A link out of Seismic, in the system's browser. Other schemes stay closed: the system would hand
/// `file:`, `smb:` or an app's own scheme to whatever program claims it, and a worker's page may link anywhere.
pub(crate) fn open_in_browser(url: &str) {
  if Url::parse(url).is_ok_and(|u| window::browser_handoff_url(&u)) {
    #[cfg(debug_assertions)]
    if seismic_env("APP_CHECK").is_some() {
      if let Ok(mut file) = fs::OpenOptions::new().create(true).append(true).open(home().join("check-browser-handoffs")) {
        let _ = writeln!(file, "{url}");
      }
    }
    let _ = tauri_plugin_opener::open_url(url, None::<&str>);
  }
}

/// The server's log: what it printed this run, beside the one before.
fn log_file(home: &Path) -> Option<(fs::File, PathBuf)> {
  fs::create_dir_all(home).ok()?;
  let path = home.join("app.log");
  let _ = fs::rename(&path, home.join("app.previous.log"));
  Some((fs::File::create(&path).ok()?, path))
}

fn tail(path: &Path) -> String {
  let text = fs::read_to_string(path).unwrap_or_default();
  let lines: Vec<&str> = text.lines().collect();
  lines[lines.len().saturating_sub(20)..].join("\n")
}

/// Shows why Seismic could not go on, and ends the app.
fn fail(app: &AppHandle, why: String) {
  app.dialog().message(why).title("Seismic").kind(MessageDialogKind::Error).blocking_show();
  app.exit(1);
}

fn start_server(app: &AppHandle, home: &Path, port: u16, log: &(fs::File, PathBuf)) -> std::io::Result<Child> {
  // beside this program (a sidecar), or on Linux among the resources (desktop/tauri.linux.conf.json)
  let beside = std::env::current_exe()?.with_file_name(SERVER);
  let server = match app.path().resource_dir() {
    Ok(dir) if cfg!(target_os = "linux") && !beside.exists() => dir.join(SERVER),
    _ => beside,
  };
  if checkout().is_none() && !server.is_file() {
    return Err(std::io::Error::new(
      std::io::ErrorKind::NotFound,
      format!("The bundled server is missing at {}. Reinstall Seismic. For a development build, run `bun scripts/build-app.ts` to stage the server before packaging.", server.display()),
    ));
  }
  let mut cmd = match checkout() {
    Some(checkout) => {
      let mut cmd = Command::new(bun());
      // in the checkout, as `bun start` runs there (started from the desktop, the shell's own directory is `/`)
      cmd.arg(checkout.join("src").join("server").join("main.ts")).current_dir(&checkout);
      cmd
    }
    None => Command::new(server),
  };
  // the default home is left to the server: it moves ~/.obeya to ~/.seismic before it opens it
  if seismic_env("HOME").is_some() {
    cmd.env("SEISMIC_HOME", home).env("OBEYA_HOME", home);
  }
  // the configuration file of a server the owner had the app shut down (foreign.rs)
  if let Some(config) = app.state::<Arc<Seismic>>().config.lock().unwrap().clone() {
    cmd.arg("--config").arg(config);
  }
  cmd
    .args(["--port", &port.to_string()])
    // its entry in the home says so (`orphaned`)
    .env("SEISMIC_FROM_APP", "1")
    .env("OBEYA_FROM_APP", "1")
    .stdin(Stdio::null())
    .stdout(log.0.try_clone()?)
    .stderr(log.0.try_clone()?);
  if let (Ok(dir), None) = (app.path().resource_dir(), checkout()) {
    cmd.env("SEISMIC_RESOURCES", dir.join("resources"));
    cmd.env("OBEYA_RESOURCES", dir.join("resources"));
  }
  no_window(&mut cmd);
  cmd.spawn()
}

/// For a console program the shell runs (the server, git, bun): on Windows, without this, a
/// console window would open beside the app.
pub(crate) fn no_window(cmd: &mut Command) {
  #[cfg(windows)]
  {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    cmd.creation_flags(CREATE_NO_WINDOW);
  }
  #[cfg(not(windows))]
  let _ = cmd;
}

#[cfg(debug_assertions)]
fn pause_check_startup(home: &Path) {
  // The app check lets the startup screen finish loading before attach replaces it.
  if seismic_env("APP_CHECK").is_some() {
    let held = home.join("check-hold-startup");
    let deadline = Instant::now() + Duration::from_secs(10);
    while held.exists() && Instant::now() < deadline {
      thread::sleep(Duration::from_millis(25));
    }
  }
}

/// Brings up the Seismic of this home (the running one, else a new server) and shows its project;
/// keeps an active remote host open if the local server ends.
fn serve(app: AppHandle, seismic: Arc<Seismic>, updates: Arc<update::Updates>, handed_over: bool) {
  let home = home();
  #[cfg(debug_assertions)]
  pause_check_startup(&home);
  let attach = |port: u16, child: bool| {
    // Server control is available as soon as it answers. The webview can wait
    // for an attachment decision long after this point.
    seismic.attaching.store(true, Ordering::SeqCst);
    seismic.child.store(child, Ordering::SeqCst);
    seismic.port.store(port, Ordering::SeqCst);
    if seismic.stopping.load(Ordering::SeqCst) {
      ask_stop(port, true);
      return;
    }
    let result = navigate(&app, &seismic, port, handed_over);
    seismic.attaching.store(false, Ordering::SeqCst);
    if let Err(error) = result {
      if seismic.stopping.load(Ordering::SeqCst) { return; }
      fail(&app, format!("Seismic could not open its local host: {error}"));
    }
  };
  // the refused server that stopped answering for good while its process ran (foreign.rs); `asleep`
  // keeps it while the app's own server holds the home, for as long as its process runs
  let mut given_up = None;
  let mut asleep = None;
  loop {
    seismic.port.store(0, Ordering::SeqCst);
    if seismic.stopping.load(Ordering::SeqCst) {
      app.exit(0);
      return;
    }
    // a server the window may not show holds the home while its process runs, even through a
    // moment it does not answer; one given up as silent (its entry unchanged) only once it answers
    let refused = foreign::refused_server(&home);
    let answering = if refused.is_none() || refused == given_up { running(&home) } else { None };
    if given_up.is_some() && (given_up != foreign::holder(&home) || answering.is_some()) {
      given_up = None;
    }
    if let Some((port, pid)) = refused.filter(|_| given_up.is_none()) {
      match foreign::refuse(&app, &seismic, &home, port, pid) {
        foreign::Refusal::Exit => {
          seismic.stopping.store(true, Ordering::SeqCst);
          app.exit(0);
          return;
        }
        foreign::Refusal::Over => continue,
        foreign::Refusal::Silent => {
          given_up = Some((port, pid));
          asleep = given_up;
          continue;
        }
      }
    }
    if let Some(port) = answering {
      // the entry may have been claimed by a server the window may not show between the two reads
      // above: the screen comes first
      if foreign::refused_in(&home) == Some(true) {
        thread::sleep(Duration::from_millis(100));
        continue;
      }
      attach(port, false);
      update::server_ready(&updates);
      if matches!(watch(&app, &seismic, &home), Started::Ended) {
        return;
      }
      // it ended for this shell to start it under itself: the window comes back on the page it showed
      let page = hosts::local_view(&app).and_then(|w| window::page(&w, &Own::Local(Some(port))));
      seismic.remember_page(page);
      continue;
    }
    if let Started::Ended = start(&app, &seismic, &updates, &home, &attach, &mut asleep) {
      return;
    }
  }
}

/// How a start of the server came out.
enum Started {
  /// It ran, and has ended (the app with it, or for an update).
  Ended,
  /// Another server got there first, or the local server needs to resume after a failed update.
  Retry,
}

/// Starts the server, shows its project once it answers, and waits for it to end. A refused server
/// given up as silent (`asleep`) is asked to stop should it answer again meanwhile.
fn start(
  app: &AppHandle,
  seismic: &Seismic,
  updates: &update::Updates,
  home: &Path,
  attach: &dyn Fn(u16, bool),
  asleep: &mut Option<(u16, Option<i64>)>,
) -> Started {
  let Some(log) = log_file(home) else {
    return local_ended(app, seismic, home, Some(format!("Seismic cannot write to {}.", home.display())));
  };
  let port = pick_port();
  let mut child = match start_server(app, home, port, &log) {
    Ok(c) => c,
    Err(e) => {
      return local_ended(app, seismic, home, Some(format!("Seismic could not be started: {e}")));
    }
  };
  // the given-up server is watched from the moment this one holds the home (its entry names this
  // child), which may be long before the window shows it; beside the wait, as a stalled server's
  // request takes seconds to give up
  let watching = Arc::new(AtomicBool::new(asleep.is_some()));
  let _unwatched = Unwatch(Arc::clone(&watching));
  if let Some(old) = *asleep {
    let watching = Arc::clone(&watching);
    let (home, id) = (home.to_path_buf(), i64::from(child.id()));
    thread::spawn(move || {
      while watching.load(Ordering::SeqCst) && (foreign::holder(&home).and_then(|(_, pid)| pid) != Some(id) || foreign::still_watched(old)) {
        thread::sleep(Duration::from_secs(1));
      }
      watching.store(false, Ordering::SeqCst);
    });
  }
  let started = Instant::now();
  while !answers_at(port, Some(i64::from(child.id()))) {
    if let Ok(Some(status)) = child.try_wait() {
      if running(home).is_some() {
        return Started::Retry;
      }
      return local_ended(app, seismic, home, Some(ended(status, &log.1)));
    }
    if started.elapsed() > START_PATIENCE {
      return local_ended(app, seismic, home, Some(format!("Seismic does not answer.\n\n{}", tail(&log.1))));
    }
    thread::sleep(Duration::from_millis(150));
  }
  attach(port, true);
  update::server_ready(updates);
  let status = child.wait();
  if !watching.swap(false, Ordering::SeqCst) {
    *asleep = None;
  }
  match status {
    Ok(status) if status.code() == Some(update::EXIT) && !seismic.stopping.load(Ordering::SeqCst) => {
      let local_page = hosts::local_view(app).and_then(|w| window::page(&w, &Own::Local(Some(port))));
      seismic.remember_page(local_page);
      if matches!(update::install(app, seismic, updates), update::Installed::ResumeServer) {
        return Started::Retry;
      }
    }
    Ok(status) => return local_ended(app, seismic, home, (!status.success()).then(|| ended(status, &log.1))),
    Err(e) => return local_ended(app, seismic, home, Some(e.to_string())),
  }
  Started::Ended
}

/// Ends the watch of a given-up server (`start`) however the start ends.
struct Unwatch(Arc<AtomicBool>);

impl Drop for Unwatch {
  fn drop(&mut self) {
    self.0.store(false, Ordering::SeqCst);
  }
}

/// Keep the remote document alive while its local server is down. Rejoin the normal
/// attachment loop when the owner starts the server again. Explicit Quit still ends the shell.
fn local_ended(app: &AppHandle, seismic: &Seismic, home: &Path, error: Option<String>) -> Started {
  if !seismic.stopping.load(Ordering::SeqCst) && hosts::shell(app).disconnect_if_remote() {
    seismic.port.store(0, Ordering::SeqCst);
    seismic.child.store(false, Ordering::SeqCst);
    while !seismic.stopping.load(Ordering::SeqCst) {
      if running(home).is_some() {
        return Started::Retry;
      }
      thread::sleep(Duration::from_millis(250));
    }
  }
  if let Some(why) = error.filter(|_| !seismic.stopping.load(Ordering::SeqCst)) {
    fail(app, why);
  } else {
    app.exit(0);
  }
  Started::Ended
}

fn ended(status: std::process::ExitStatus, log: &Path) -> String {
  format!("Seismic ended ({status}).\n\n{}", tail(log))
}

/// Watch a server started outside this run. An orphaned server hands over after its
/// workers pause. An ordinary stop ends the local session or leaves a remote page running.
fn watch(app: &AppHandle, seismic: &Seismic, home: &Path) -> Started {
  let port = seismic.port.load(Ordering::SeqCst);
  let mut silent = 0;
  let mut taking = false;
  loop {
    thread::sleep(Duration::from_secs(1));
    if !taking && !seismic.stopping.load(Ordering::SeqCst) && orphaned(home) {
      taking = post(port, "/api/v1/desktop-app/takeover", &serde_json::json!({})).is_some_and(|a| a["taking"] == true);
    }
    silent = if answers(port) { 0 } else { silent + 1 };
    // a restart keeps the home's entry, marked while new dependencies go in (up to 90 s, as a start
    // waits for it); a stop ends it for good and gives the entry up
    let entry = fs::read_to_string(home.join("server.json")).ok();
    let stopped = seismic.stopping.load(Ordering::SeqCst) || entry.is_none();
    // the owner turned "Attach to running servers" off while the window shows a server the app did
    // not start: it leaves it, and the loop shows why (foreign.rs)
    if silent == 0 && !stopped && foreign::refused_in(home) == Some(true) {
      return Started::Retry;
    }
    if silent > 0 && !stopped && entry.as_ref().is_some_and(|e| e.contains("\"takenOver\"")) {
      return Started::Retry;
    }
    let patience = if entry.is_some_and(|e| e.contains("\"restarting\"")) { 90 } else { 30 };
    if silent > 0 && stopped || silent > patience {
      return local_ended(app, seismic, home, None);
    }
  }
}

/// Shows the project once it answers, signed in.
fn navigate(app: &AppHandle, seismic: &Seismic, port: u16, handed_over: bool) -> Result<(), String> {
  let first = seismic.first.lock().unwrap().take();
  let next = first.or_else(|| hosts::local_route(app)).unwrap_or_else(|| "/".into());
  // a server that restarts between its answer and this request, or a check of the connection that
  // times out for a moment, gets the start's window rather than ending the app
  let started = Instant::now();
  let link = loop {
    if let Some(link) = login_link(port, &next, false) {
      break link;
    }
    if seismic.stopping.load(Ordering::SeqCst) || started.elapsed() > SIGN_IN_PATIENCE {
      return Err("Could not verify the server for sign-in.".into());
    }
    thread::sleep(Duration::from_millis(250));
  };
  let page = Url::parse(&link).map_err(|e| e.to_string())?;
  hosts::connect_local(app, port, page, handed_over)
}

pub(crate) fn is_stopping(app: &AppHandle) -> bool {
  app.state::<Arc<Seismic>>().stopping.load(Ordering::SeqCst)
}

/// The owner quits: Seismic is told to stop, and the app waits for it (true).
fn quit(app: &AppHandle, seismic: &Seismic) -> bool {
  let first = !seismic.stopping.swap(true, Ordering::SeqCst);
  if first {
    hosts::cancel_selection(app);
  }
  match seismic.port.load(Ordering::SeqCst) {
    // still starting: told once it answers
    0 => true,
    port => {
      if first {
        // the project shows what the stop waits for
        show(app);
      }
      // a server that refuses to stop would keep the app waiting for nothing
      ask_stop(port, first)
    }
  }
}

pub(crate) fn now_ms() -> u64 {
  std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64)
}

/// Starts the shell again, whichever build is in its place now, with its windows as they were
/// (window/placed.rs); the server runs on unless it ended already. On a Mac through the system, as the
/// Dock starts it, once this one has ended: run from this process instead, the new shell would count
/// as this one's for the system's permissions (the microphone), which ends with it.
pub(crate) fn relaunch(app: &AppHandle, seismic: &Seismic, _placed: &[placed::Placed], ticket: Option<uuid::Uuid>) {
  seismic.relaunching.store(true, Ordering::SeqCst);
  #[cfg(target_os = "macos")]
  {
    // …/Seismic.app/Contents/MacOS/seismic
    let bundle = std::env::current_exe().ok().and_then(|e| Some(e.parent()?.parent()?.parent()?.to_path_buf()));
    if let Some(bundle) = bundle.filter(|b| b.extension().is_some_and(|x| x == "app")) {
      let hidden = placed::primary(_placed).is_some_and(|p| !p.visible || p.minimized);
      // Launch Services can still have the old app registered when its process is gone.
      let mut launch = Command::new("/bin/sh");
      launch
        .args(["-c", r#"
          pid=$1; bundle=$2; mode=$3; shift 3
          while kill -0 "$pid" 2>/dev/null; do sleep 0.1; done
          exec /usr/bin/open -n $mode "$bundle" "$@"
        "#, "sh"])
        .arg(std::process::id().to_string())
        .arg(&bundle)
        // out of sight it stays so, without coming to the front
        .arg(if hidden { "-g" } else { "" })
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
      if let Some(ticket) = ticket {
        launch.args(["--args", &format!("{}{ticket}", placed::REBUILD_ARG)]);
      }
      if launch.spawn().is_ok() {
        return app.exit(0);
      }
    }
  }
  if let Some(ticket) = ticket {
    *seismic.rebuild_on_exit.lock().unwrap() = Some(ticket);
    app.exit(0);
  } else {
    app.request_restart();
  }
}

fn main() {
  // A check app started once its scratch run ended (a relaunch the system had still queued) leaves
  // before the single-instance plugin runs: that would take the guard, and the next run's launch.
  #[cfg(debug_assertions)]
  if seismic_env("APP_CHECK").is_some() && seismic_env("APP_CHECK_LEASE").is_some_and(|lease| !Path::new(&lease).is_file()) {
    std::process::exit(0);
  }
  let seismic = Arc::new(Seismic::default());
  let for_setup = seismic.clone();
  let builder = tauri::Builder::default();
  // A hidden app stays behind the one the owner is using. Only peek until setup: a
  // duplicate launch must leave the installer snapshot for the next primary instance.
  #[cfg(target_os = "macos")]
  let builder = {
    let windows = placed::peek(&home());
    builder.activate_ignoring_other_apps(placed::primary(&windows).is_none_or(|p| p.visible && !p.minimized))
  };
  let app = builder
    .plugin(tauri_plugin_single_instance::init(|app, _, _| show(app)))
    // the opener's functions only, not its plugin: that puts a script into the page that takes each click
    // on a link with target=_blank and hands it to the plugin over IPC, which the page may not call
    // (hosts/mod.rs, `PAGE`), so the click would do nothing; the shell opens such links itself
    .plugin(tauri_plugin_dialog::init())
    // system notifications, which the project page asks for when a card needs the owner (hosts/mod.rs, `PAGE`)
    .plugin(tauri_plugin_notification::init())
    .plugin(tauri_plugin_updater::Builder::new().build())
    .invoke_handler(tauri::generate_handler![
      hosts::commands::hosts,
      hosts::commands::open_host,
      hosts::commands::add_host,
      hosts::commands::rename_host,
      hosts::commands::pair_host,
      hosts::commands::remove_host,
      hosts::commands::retry_host,
      hosts::commands::desks,
      hosts::commands::open_desk,
      window::host_start_dragging,
      window::host_toggle_maximize,
      window::drafts::host_draft_checkpoint,
      window::drafts::host_restore_drafts,
      permissions::os_permissions,
      permissions::ask_os_permission,
      permissions::open_os_permission,
      foreign::foreign_server,
    ])
    .setup(move |app| {
      let handle = app.handle().clone();
      let _ = HOME.set(home());
      #[cfg(debug_assertions)]
      if seismic_env("APP_CHECK").is_some() {
        if let Some(lease) = seismic_env("APP_CHECK_LEASE").map(PathBuf::from) {
          // A relaunched check app may have a different parent. It still belongs to the
          // same scratch run and exits even if the run ended after main() checked the lease.
          if !lease.is_file() {
            std::process::exit(0);
          }
          fs::write(lease.with_extension("pid"), std::process::id().to_string())?;
          let check_app = handle.clone();
          thread::spawn(move || loop {
            if !lease.is_file() {
              check_app.exit(0);
              break;
            }
            thread::sleep(Duration::from_millis(100));
          });
        }
      }
      // The single-instance plugin initializes before setup. Only the primary consumes this.
      let saved = placed::take(&home());
      let primary = placed::primary(&saved).cloned();
      let local = saved.iter().find(|p| p.host == hosts::LOCAL);
      *for_setup.first.lock().unwrap() = local.map(|p| p.next.clone());
      let handed_over = local.is_some();
      app.manage(Arc::new(hosts::Shell::new(home(), saved)));
      app.manage(for_setup.clone());
      if cfg!(target_os = "macos") {
        app.set_menu(menu::menu(&handle)?)?;
      }
      let for_menu = for_setup.clone();
      app.on_menu_event(move |app, event| {
        let id = event.id().as_ref();
        if id == "browser" {
          if let Some(w) = hosts::active_view(app) {
            if let (Ok(url), Some((_, own))) = (w.url(), hosts::shell(app).host_of(w.label())) {
              let port = match &own { Own::Local(port) => *port, _ => None };
              if let Some(target) = window::browser_target(url, &own) {
                open_outside(port, &target);
              }
            }
          }
        } else if let Some(host) = id.strip_prefix(menu::HOST) {
          menu::select(app, host, None);
        } else if id == menu::NEW_HOST {
          menu::select(app, hosts::LOCAL, Some("/hosts?new"));
        } else if id == "quit" && !quit(app, &for_menu) {
          app.exit(0);
        }
      });
      let native = window::create(&handle, primary.as_ref())?;
      let startup = window::build(&handle, hosts::STARTUP, Own::Local(None), None, false)?;
      startup.navigate(window::bundled_url("/"))?;
      window::show_placed(&native, primary.as_ref(), primary.as_ref().is_some_and(|p| p.focused))?;
      hosts::restore_selected(&handle).map_err(std::io::Error::other)?;
      let updates = update::start(&handle, for_setup.clone());
      let seismic = for_setup.clone();
      thread::spawn(move || serve(handle, seismic, updates, handed_over));
      Ok(())
    })
    .build(tauri::generate_context!())
    .expect("the app could not be built");
  app.run(move |app, event| match event {
    RunEvent::ExitRequested { code: None, api, .. } => {
      if quit(app, &seismic) {
        api.prevent_exit();
      }
    }
    RunEvent::WindowEvent {
      label,
      event: WindowEvent::CloseRequested { api, .. },
      ..
    } if label == hosts::WINDOW => {
      api.prevent_close();
      if cfg!(target_os = "macos") {
        // as Mac apps do: the window goes, the app stays in the Dock
        if let Some(w) = main_window(app) {
          let _ = w.hide();
        }
      } else if !quit(app, &seismic) {
        app.exit(0);
      }
    }
    #[cfg(target_os = "macos")]
    RunEvent::Reopen { .. } => show(app),
    RunEvent::Exit => {
      let ticket = seismic.rebuild_on_exit.lock().unwrap().take();
      if let Some(ticket) = ticket {
        let mut env = app.env();
        env.args_os.retain(|arg| !arg.to_str().is_some_and(|arg| arg.starts_with(placed::REBUILD_ARG)));
        env.args_os.push(format!("{}{ticket}", placed::REBUILD_ARG).into());
        app.cleanup_before_exit();
        tauri::process::restart(&env);
      }
      // Ended without asking (Dock Quit or logout). The server stops once its workers pause.
      if !seismic.stopping.load(Ordering::SeqCst) && !seismic.relaunching.load(Ordering::SeqCst) {
        ask_stop(seismic.port.load(Ordering::SeqCst), true);
      }
    }
    _ => {}
  });
}
