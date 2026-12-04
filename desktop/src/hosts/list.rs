// The hosts list: this machine's Seismic and the remote ones the owner paired, one per origin, in
// the home's `app-hosts.json` (`app-desks.json` before, and `app-workspaces.json` before that). The
// first attempt at hosts (backup/desktop-architecture) wrote the same shape, `{ "list": [{ "id", "name", "url" }] }` with
// an `active` id and a `microphone` flag beside: both are read past, as the windows and the
// microphone follow other rules now. `selected` names the host the window showed last, which a
// start without a fresh restart snapshot opens.

use std::{fs, io::Write, path::Path};

use serde_json::{json, Value};
use tauri::Url;

/// This machine's host, always on the list.
pub const LOCAL: &str = "local";
const FILE: &str = "app-hosts.json";
/// The list's former names, newest first: the first one present moves to `FILE`.
const FORMER: &[&str] = &["app-desks.json", "app-workspaces.json"];
const UNREADABLE: &str = "app-hosts.unreadable.json";

fn read_list(text: &[u8]) -> Option<Value> {
  serde_json::from_slice::<Value>(text).ok().filter(|value| value.get("list").is_some_and(Value::is_array))
}

fn put_aside(path: &Path, home: &Path) -> std::io::Result<()> {
  let mut backup = home.join(UNREADABLE);
  for number in 2.. {
    if !backup.try_exists()? {
      break;
    }
    backup = home.join(format!("app-hosts.unreadable.{number}.json"));
  }
  fs::rename(path, backup)
}

#[derive(Clone, Debug, PartialEq)]
pub struct Host {
  pub id: String,
  /// The owner's name for it; blank: the machine's name (this machine's) or the host (a remote one's).
  pub name: String,
  /// The origin of a remote one (`https://studio.example.ts.net`); none for this machine's.
  pub origin: Option<String>,
}

impl Host {
  pub fn local(&self) -> bool {
    self.origin.is_none()
  }

  /// The name the pages and the menu show.
  pub fn shown_name(&self, machine: &str) -> String {
    let name = self.name.trim();
    if !name.is_empty() {
      return name.to_string();
    }
    match &self.origin {
      None => machine.to_string(),
      Some(o) => Url::parse(o).ok().and_then(|u| u.host_str().map(String::from)).unwrap_or_else(|| o.clone()),
    }
  }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Hosts {
  pub list: Vec<Host>,
  /// The host the window showed last; only one on the list.
  pub selected: Option<String>,
}

impl Default for Hosts {
  fn default() -> Self {
    Hosts {
      list: vec![Host {
        id: LOCAL.into(),
        name: String::new(),
        origin: None,
      }],
      selected: None,
    }
  }
}

/// A domain with any of these names no origin: the URL parser lets them through, and a capability's
/// URLPattern would read them as its own syntax (a wildcard, a group, an escape).
const PATTERN_SYNTAX: &[char] = &['*', '?', '+', '{', '}', '(', ')', '\\', ':', '[', ']'];

/// The origin an address names: `https://studio.example.ts.net`, `http://100.64.0.2:4417`. Without a
/// scheme it is HTTPS, as `tailscale serve` gives it; a path, query or fragment is dropped. Only
/// HTTP and HTTPS. IPv6 literals are escaped separately when building the capability pattern.
pub fn origin(address: &str) -> Option<String> {
  let a = address.trim();
  if a.is_empty() {
    return None;
  }
  let url = if a.contains("://") {
    Url::parse(a).ok()?
  } else {
    Url::parse(&format!("https://{a}")).ok()?
  };
  let host = url.host_str()?;
  let ipv6 = host.starts_with('[') && host.ends_with(']');
  if !matches!(url.scheme(), "http" | "https") || host.is_empty() || (!ipv6 && host.contains(PATTERN_SYNTAX)) || !url.username().is_empty() || url.password().is_some() {
    return None;
  }
  Some(url.origin().ascii_serialization())
}

impl Hosts {
  /// The list in `home`, with this machine's first; this machine's alone without one. A file that
  /// cannot be read is put aside (`app-hosts.unreadable.json`), not overwritten by the next save.
  pub fn load(home: &Path) -> Hosts {
    Self::load_renaming(home, |from, to| fs::rename(from, to))
  }

  fn load_renaming(home: &Path, rename: impl FnOnce(&Path, &Path) -> std::io::Result<()>) -> Hosts {
    let mut path = home.join(FILE);
    let former = FORMER.iter().map(|name| home.join(name)).find(|former| former.exists());
    // An existing current list takes precedence, even if it cannot be read right now.
    if let (Ok(false), Some(former)) = (path.try_exists(), former) {
      if let Err(error) = rename(&former, &path) {
        eprintln!("seismic: {} could not be moved to {FILE}: {error}", former.display());
        path = former;
      }
    }
    let text = fs::read(&path).ok();
    let read = text.as_deref().and_then(read_list);
    if text.is_some() && read.is_none() {
      match put_aside(&path, home) {
        Ok(()) => eprintln!("seismic: {} is malformed, put aside", path.display()),
        Err(error) => eprintln!("seismic: could not put aside {}: {error}", path.display()),
      }
    }
    Self::from_json(read.as_ref())
  }

  fn from_json(read: Option<&Value>) -> Hosts {
    let mut all = Hosts::default();
    let entries = read.and_then(|v| v["list"].as_array()).map(Vec::as_slice).unwrap_or_default();
    for e in entries {
      let (Some(id), name) = (e["id"].as_str(), e["name"].as_str().unwrap_or_default()) else {
        continue;
      };
      if id == LOCAL {
        all.list[0].name = name.to_string();
        continue;
      }
      // one per origin: a second at the same origin goes
      let Some(o) = e["url"].as_str().and_then(origin) else { continue };
      if id.is_empty() || all.at_origin(&o).is_some() {
        continue;
      }
      // Old builds could save one ID for two origins. Keep both and leave every other saved ID alone.
      let id = if all.get(id).is_some() {
        (2..)
          .map(|n| format!("{id}-{n}"))
          .find(|candidate| all.get(candidate).is_none() && !entries.iter().any(|entry| entry["id"].as_str() == Some(candidate.as_str())))
          .unwrap()
      } else {
        id.to_string()
      };
      all.list.push(Host {
        id,
        name: name.to_string(),
        origin: Some(o),
      });
    }
    all.selected = read.and_then(|v| v["selected"].as_str()).filter(|id| all.get(id).is_some()).map(String::from);
    all
  }

  /// Saves the list in `home`: the whole of it, or the file stays as it was.
  pub fn save(&self, home: &Path) -> Result<(), String> {
    let list: Vec<Value> = self.list.iter().map(|d| json!({ "id": d.id, "name": d.name, "url": d.origin })).collect();
    let mut file = json!({ "list": list });
    if let Some(selected) = &self.selected {
      file["selected"] = json!(selected);
    }
    let text = format!("{:#}\n", file);
    let (path, part) = (home.join(FILE), home.join(format!("{FILE}.part")));
    let write = || -> std::io::Result<()> {
      fs::create_dir_all(home)?;
      let mut f = fs::File::create(&part)?;
      f.write_all(text.as_bytes())?;
      f.sync_all()?;
      drop(f);
      // If startup could not back up the existing list, never write over it here.
      match fs::read(&path) {
        Ok(existing) if read_list(&existing).is_none() => put_aside(&path, home)?,
        Ok(_) => {},
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {},
        Err(error) => return Err(error),
      }
      fs::rename(&part, &path)
    };
    write().map_err(|e| {
      let _ = fs::remove_file(&part);
      format!("{}: {e}", path.display())
    })
  }

  pub fn get(&self, id: &str) -> Option<&Host> {
    self.list.iter().find(|d| d.id == id)
  }

  /// The remote host to open in place of this machine's setup: the one chosen last, else the first.
  pub fn fallback_remote(&self) -> Option<&Host> {
    self.selected.as_deref().and_then(|id| self.get(id)).filter(|h| !h.local())
      .or_else(|| self.list.iter().find(|h| !h.local()))
  }

  /// The remote host at `origin` (as `origin` makes it).
  pub fn at_origin(&self, origin: &str) -> Option<&Host> {
    self.list.iter().find(|d| d.origin.as_deref() == Some(origin))
  }

  /// A new remote host at `origin`; refused where one is there already (`known`).
  pub fn add(&mut self, name: &str, origin: &str) -> Result<Host, &'static str> {
    if self.at_origin(origin).is_some() {
      return Err("known");
    }
    let host = Host {
      id: std::iter::repeat_with(|| format!("w{}", uuid::Uuid::new_v4())).find(|id| self.get(id).is_none()).unwrap(),
      name: name.trim().to_string(),
      origin: Some(origin.to_string()),
    };
    self.list.push(host.clone());
    Ok(host)
  }

  /// Renames host `id`; a blank name gives it its default back.
  pub fn rename(&mut self, id: &str, name: &str) -> Result<(), &'static str> {
    let host = self.list.iter_mut().find(|d| d.id == id).ok_or("unknown")?;
    host.name = name.trim().to_string();
    Ok(())
  }

  /// Moves the remote host `id` to `origin`; refused where another host is there (`known`).
  pub fn move_to(&mut self, id: &str, origin: &str) -> Result<(), &'static str> {
    if self.at_origin(origin).is_some_and(|d| d.id != id) {
      return Err("known");
    }
    let host = self.list.iter_mut().find(|d| d.id == id).ok_or("unknown")?;
    if host.local() {
      return Err("local");
    }
    host.origin = Some(origin.to_string());
    Ok(())
  }

  /// Takes the remote host `id` out. This machine's stays.
  pub fn remove(&mut self, id: &str) -> Result<Host, &'static str> {
    let at = self.list.iter().position(|d| d.id == id).ok_or("unknown")?;
    if self.list[at].local() {
      return Err("local");
    }
    if self.selected.as_deref() == Some(id) {
      self.selected = None;
    }
    Ok(self.list.remove(at))
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn an_address_names_its_origin() {
    assert_eq!(origin("studio.example.ts.net").as_deref(), Some("https://studio.example.ts.net"));
    assert_eq!(origin(" http://100.64.0.2:4417/pair?code=1 ").as_deref(), Some("http://100.64.0.2:4417"));
    assert_eq!(origin("https://Studio.Example:443/").as_deref(), Some("https://studio.example"));
    assert_eq!(origin("http://[FD7A:0::2]:4417/p").as_deref(), Some("http://[fd7a::2]:4417"));
    assert_eq!(origin("http://studio:80").as_deref(), Some("http://studio"));
  }

  #[test]
  fn an_address_a_pattern_would_misread_names_none() {
    for a in [
      "",
      "file:///etc",
      "ftp://studio",
      "https://user@studio",
      "https://a*b",
      "javascript:alert(1)",
    ] {
      assert_eq!(origin(a), None, "{a}");
    }
  }

  #[test]
  fn the_list_keeps_this_machine_first_and_one_host_per_origin() {
    let read = json!({ "active": "b", "list": [
      { "id": "a", "name": "Studio", "url": "https://studio", "microphone": true },
      { "id": "local", "name": "Laptop" },
      { "id": "b", "name": "Again", "url": "https://studio/" },
      { "id": "c", "name": "", "url": "not an address" },
      { "id": "d", "name": "", "url": "http://10.0.0.2:4417" },
      { "id": "v6", "name": "", "url": "https://[fd7a::2]:4417" },
    ]});
    let all = Hosts::from_json(Some(&read));
    let ids: Vec<&str> = all.list.iter().map(|d| d.id.as_str()).collect();
    assert_eq!(ids, ["local", "a", "d", "v6"]);
    assert_eq!(all.list[0].name, "Laptop");
  }

  #[test]
  fn the_list_survives_a_save_and_a_load() {
    let home = std::env::temp_dir().join(format!("seismic-hosts-{}", uuid::Uuid::new_v4()));
    let mut all = Hosts::default();
    all.add(" Studio ", "https://studio").unwrap();
    all.add("", "https://[fd7a::2]:4417").unwrap();
    all.rename(LOCAL, "Laptop").unwrap();
    all.selected = Some(all.list[1].id.clone());
    all.save(&home).unwrap();
    assert_eq!(Hosts::load(&home), all);
    fs::write(home.join(FILE), "{ broken").unwrap();
    assert_eq!(Hosts::load(&home), Hosts::default());
    assert!(home.join(UNREADABLE).exists());
    let _ = fs::remove_dir_all(&home);
  }

  #[test]
  fn additions_finishing_together_keep_distinct_ids_on_disk() {
    use std::sync::{Barrier, Mutex};
    let home = std::env::temp_dir().join(format!("seismic-hosts-{}", uuid::Uuid::new_v4()));
    let all = Mutex::new(Hosts::default());
    let finish = Barrier::new(2);
    let ids = std::thread::scope(|scope| {
      let add = |origin| {
        finish.wait();
        let mut hosts = all.lock().unwrap();
        let host = hosts.add("", origin).unwrap();
        hosts.save(&home).unwrap();
        host.id
      };
      let studio = scope.spawn(move || add("https://studio"));
      let lab = scope.spawn(move || add("https://lab"));
      [studio.join().unwrap(), lab.join().unwrap()]
    });
    assert_ne!(ids[0], ids[1]);
    let mut saved = Hosts::load(&home);
    assert_eq!(saved.remove(&ids[0]).unwrap().origin.as_deref(), Some("https://studio"));
    assert_eq!(saved.get(&ids[1]).unwrap().origin.as_deref(), Some("https://lab"));
    fs::remove_dir_all(home).unwrap();
  }

  #[test]
  fn a_saved_id_collision_keeps_both_origins_and_reserves_later_ids() {
    let file = json!({ "list": [
      { "id": "w1", "url": "https://studio" },
      { "id": "w1", "url": "https://lab" },
      { "id": "w1-2", "url": "https://office" },
    ] });
    let mut all = Hosts::from_json(Some(&file));
    assert_eq!(all.at_origin("https://studio").unwrap().id, "w1");
    assert_eq!(all.at_origin("https://lab").unwrap().id, "w1-3");
    assert_eq!(all.at_origin("https://office").unwrap().id, "w1-2");
    assert_eq!(all.remove("w1-3").unwrap().origin.as_deref(), Some("https://lab"));
    assert!(all.get("w1").is_some());
  }

  #[test]
  fn a_former_list_file_is_migrated_and_the_current_list_takes_precedence() {
    for name in FORMER {
      a_former_list_file_moves(name);
    }
  }

  fn a_former_list_file_moves(name: &str) {
    let home = std::env::temp_dir().join(format!("seismic-hosts-{}", uuid::Uuid::new_v4()));
    fs::create_dir_all(&home).unwrap();
    let former = home.join(name);
    let entries = json!({ "active": "old", "list": [
      { "id": "local", "name": "Laptop" },
      { "id": "old", "name": "Studio", "url": "http://[fd7a::2]:4417", "microphone": true },
    ] });
    fs::write(&former, entries.to_string()).unwrap();
    let fallback = Hosts::load_renaming(&home, |_, _| Err(std::io::ErrorKind::PermissionDenied.into()));
    assert_eq!(fallback.get("old").unwrap().origin.as_deref(), Some("http://[fd7a::2]:4417"));
    assert_eq!(fallback.get(LOCAL).unwrap().name, "Laptop");
    assert!(!home.join(FILE).exists());
    assert_eq!(Hosts::load(&home), fallback);
    assert!(!former.exists());
    let mut saved = fallback;
    saved.rename("old", "New name").unwrap();
    saved.save(&home).unwrap();
    fs::write(&former, entries.to_string()).unwrap();
    assert_eq!(Hosts::load(&home), saved);
    assert!(former.exists());
    fs::remove_dir_all(home).unwrap();
  }

  #[test]
  fn malformed_lists_are_backed_up_at_load_and_before_save() {
    let home = std::env::temp_dir().join(format!("seismic-hosts-{}", uuid::Uuid::new_v4()));
    fs::create_dir_all(&home).unwrap();
    let path = home.join(FILE);
    fs::write(&path, r#"{"unexpected":true}"#).unwrap();
    let hosts = Hosts::load(&home);
    assert_eq!(hosts, Hosts::default());
    assert_eq!(fs::read_to_string(home.join(UNREADABLE)).unwrap(), r#"{"unexpected":true}"#);

    fs::write(&path, r#"{"list":{"bad":true}}"#).unwrap();
    hosts.save(&home).unwrap();
    assert_eq!(fs::read_to_string(home.join("app-hosts.unreadable.2.json")).unwrap(), r#"{"list":{"bad":true}}"#);
    assert_eq!(Hosts::load(&home), hosts);
    fs::remove_dir_all(home).unwrap();
  }

  #[cfg(unix)]
  #[test]
  fn a_malformed_list_is_kept_if_it_cannot_be_backed_up() {
    let home = std::env::temp_dir().join(format!("seismic-hosts-{}", uuid::Uuid::new_v4()));
    fs::create_dir_all(&home).unwrap();
    let path = home.join(FILE);
    let malformed = r#"{"list":null}"#;
    fs::write(&path, malformed).unwrap();
    // A loop forces a filesystem error while checking the backup destination.
    std::os::unix::fs::symlink(UNREADABLE, home.join(UNREADABLE)).unwrap();
    let hosts = Hosts::load(&home);
    assert!(hosts.save(&home).is_err());
    assert_eq!(fs::read_to_string(path).unwrap(), malformed);
    fs::remove_dir_all(home).unwrap();
  }

  #[test]
  fn setup_gives_way_to_the_remote_chosen_last_else_the_first() {
    let mut all = Hosts::default();
    assert_eq!(all.fallback_remote(), None);
    let studio = all.add("", "https://studio").unwrap().id;
    let lab = all.add("", "https://lab").unwrap().id;
    assert_eq!(all.fallback_remote().map(|h| &h.id), Some(&studio));
    all.selected = Some(lab.clone());
    assert_eq!(all.fallback_remote().map(|h| &h.id), Some(&lab));
    all.selected = Some(LOCAL.into());
    assert_eq!(all.fallback_remote().map(|h| &h.id), Some(&studio));
  }

  #[test]
  fn changes_keep_one_host_per_origin_and_this_machines() {
    let mut all = Hosts::default();
    let a = all.add("", "https://studio").unwrap().id;
    let b = all.add("", "https://lab").unwrap().id;
    assert_eq!(all.add("", "https://studio"), Err("known"));
    assert_eq!(all.move_to(&b, "https://studio"), Err("known"));
    all.move_to(&b, "https://lab2").unwrap();
    assert_eq!(all.remove(LOCAL), Err("local"));
    assert_eq!(all.move_to(LOCAL, "https://x"), Err("local"));
    assert_eq!(all.remove(&a).map(|d| d.id), Ok(a));
    assert_eq!(all.get(&b).unwrap().shown_name("Mac"), "lab2");
    assert_eq!(all.get(LOCAL).unwrap().shown_name("Mac"), "Mac");
  }
}
