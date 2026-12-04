// The active host can list or switch hosts. Only this machine's page can change the list.
// An error is a code the pages turn into words: `address` (no address of a Seismic), `known` (a
// host is at that origin already), `unknown`, `local` (this machine's host stays),
// `unsaved`, `page` (a page of this machine's that may not be asked for), and from a pairing `wrongCode`, `codeExpired`, `onThisMachine`, `unreachable`,
// `notSeismic`, `elsewhere` (the link led to another origin), `invalid`.

use serde_json::{json, Value};
use tauri::{AppHandle, Manager, Url, Webview};

use super::{capture_after, changed, list, on_ui, open, open_paired, remote, shell, watch_load, Capture, OnBack};
use crate::window::Own;

/// Whether this machine's window, at its own origin, called: the one that may change the list.
pub(crate) fn from_this_machine(app: &AppHandle, webview: &Webview) -> Result<(), String> {
  let state = shell(app);
  let here = state.host_of(webview.label()).is_some_and(|(_, own)| {
    matches!(own, Own::Local(Some(port)) if state.local_port() == Some(port)) && webview.url().is_ok_and(|u| own.at(&u))
  });
  if here {
    Ok(())
  } else {
    Err("notHere".into())
  }
}

/// The hosts: `{ current, problem, list: [{ id, name, origin, local, setUp, open }] }`, `current`
/// the one of the calling window, `problem` why its status page shows (mod.rs, `Shell::view`).
/// Each read asks this machine's server again whether it is set up.
#[tauri::command]
pub fn hosts(app: AppHandle, webview: Webview) -> Value {
  super::probe_local_set_up(&app);
  shell(&app).view(webview.label())
}

/// This machine's page `page` names: its hosts page (`/hosts`, with a query or none), as the path it
/// is at now. `/workspaces` is its former path, which the pages of an earlier version ask for.
pub fn hosts_page(page: &str) -> Option<String> {
  let query = ["/hosts", "/workspaces"].iter().find_map(|path| page.strip_prefix(path))?;
  (query.is_empty() || query.starts_with('?')).then(|| format!("/hosts{query}"))
}

/// Selects the host in the same native window; this machine's at `page`, its hosts page.
#[tauri::command]
pub async fn open_host(app: AppHandle, webview: Webview, id: String, page: Option<String>) -> Result<(), String> {
  let page = match page {
    Some(page) if id == super::LOCAL => Some(hosts_page(&page).ok_or("page")?),
    Some(_) => return Err("page".into()),
    None => None,
  };
  let (send, mut receive) = tauri::async_runtime::channel(1);
  on_ui(app, move |app| {
    if !shell(app).is_current(webview.label()) {
      return Err("superseded".into());
    }
    open(app, &id, super::Opening::Owner, Some(send), page)
  }).await?;
  receive.recv().await.ok_or_else(|| "window".to_string())?
}

// A remote Seismic serves its own pages, so a page of an earlier version may call the commands by
// their former names, and listens for `seismic-desks` (mod.rs, `changed`).

/// `hosts` by its former name.
#[tauri::command]
pub fn desks(app: AppHandle, webview: Webview) -> Value {
  hosts(app, webview)
}

/// `open_host` by its former name.
#[tauri::command]
pub async fn open_desk(app: AppHandle, webview: Webview, id: String, page: Option<String>) -> Result<(), String> {
  open_host(app, webview, id, page).await
}

async fn prepare_pairing(
  app: &AppHandle, webview: &Webview, origin: String, code: String,
  verify: impl FnOnce(&AppHandle) -> Result<(), String> + Send + 'static,
) -> Result<(u64, Capture, Url), String> {
  let state = shell(app);
  let (turn, activation) = {
    let views = state.views.lock().unwrap();
    let active = views.active.as_ref().filter(|v| v.label == webview.label()).ok_or("superseded")?;
    (views.turn, active.departure.activation)
  };
  let app = app.clone();
  let webview = webview.clone();
  tauri::async_runtime::spawn_blocking(move || {
    let mut verify = Some(verify);
    // Resolve the attachment decision before redeeming the code. Keep the
    // host visible while pairing and verifying the remote address.
    let (outgoing, link) = capture_after(&app, turn, OnBack::Cancel, true, |_| {
      let verify = verify.take().ok_or("drafts")?;
      let caller = webview.clone();
      // The health check may take seconds: whether the pairing is still the one asked for is
      // checked after it, right before the code is redeemed.
      remote::pair(&origin, &code, || tauri::async_runtime::block_on(on_ui(app.clone(), move |app| {
        from_this_machine(app, &caller)?;
        let state = shell(app);
        let current = {
          let views = state.views.lock().unwrap();
          views.turn == turn && views.active.as_ref().is_some_and(|v| v.label == caller.label() && v.departure.activation == activation)
        };
        if !current {
          return Err("superseded".into());
        }
        verify(app)
      })))
    })?;
    let views = state.views.lock().unwrap();
    if !views.active.as_ref().is_some_and(|v| v.label == webview.label() && v.departure.activation == activation) {
      return Err("superseded".into());
    }
    Ok((turn, outgoing, link))
  }).await.map_err(|e| e.to_string())?
}

fn pairing_still_current(app: &AppHandle, turn: u64, outgoing: &Capture) -> Result<(), String> {
  let state = shell(app);
  let views = state.views.lock().unwrap();
  if views.turn != turn || !outgoing.matches(&views) {
    return Err("superseded".into());
  }
  Ok(())
}

/// Pairs with the Seismic at `address` by the code its "Connect a device" shows, and once that went
/// through keeps it on the list (named `name`, blank for its host): `{ id, opened }`.
#[tauri::command]
pub async fn add_host(app: AppHandle, webview: Webview, address: String, code: String, name: Option<String>) -> Result<Value, String> {
  from_this_machine(&app, &webview)?;
  let origin = list::origin(&address).ok_or("address")?;
  let shell = shell(&app);
  if shell.hosts.lock().unwrap().at_origin(&origin).is_some() {
    return Err("known".into());
  }
  let at = origin.clone();
  let (turn, outgoing, link) = prepare_pairing(&app, &webview, origin.clone(), code, move |app| {
    if super::shell(app).hosts.lock().unwrap().at_origin(&at).is_some() {
      return Err("known".into());
    }
    Ok(())
  }).await?;
  on_ui(app, move |app| {
    from_this_machine(app, &webview)?;
    pairing_still_current(app, turn, &outgoing)?;
    let id = {
      let mut hosts = shell.hosts.lock().unwrap();
      let mut added = hosts.clone();
      let host = added.add(name.as_deref().unwrap_or_default(), &origin)?;
      shell.save(&added)?;
      *hosts = added;
      host.id
    };
    let opened = finish_pairing(app, &id, &origin, link, outgoing);
    Ok(json!({ "id": id, "opened": opened }))
  })
  .await
}

/// Names host `id` `name`; blank gives it its default (the machine's or the host's name).
#[tauri::command]
pub fn rename_host(app: AppHandle, webview: Webview, id: String, name: String) -> Result<(), String> {
  from_this_machine(&app, &webview)?;
  let shell = shell(&app);
  {
    let mut hosts = shell.hosts.lock().unwrap();
    let mut renamed = hosts.clone();
    renamed.rename(&id, &name)?;
    shell.save(&renamed)?;
    *hosts = renamed;
  }
  changed(&app);
  Ok(())
}

/// Pairs remote host `id` again by `code`, at `address` where it is given (the host moves
/// there once the pairing went through). Seismic switches to its new login link where it can (`{ opened }`).
#[tauri::command]
pub async fn pair_host(app: AppHandle, webview: Webview, id: String, code: String, address: Option<String>) -> Result<Value, String> {
  from_this_machine(&app, &webview)?;
  let (before, revision) = on_ui(app.clone(), {
    let id = id.clone();
    move |app| {
      let shell = shell(app);
      let before = shell.hosts.lock().unwrap().get(&id).ok_or("unknown")?.origin.clone().ok_or("local")?;
      let revision = shell.views.lock().unwrap().revision(&id);
      Ok((before, revision))
    }
  })
  .await?;
  let origin = match address.as_deref().map(str::trim).filter(|a| !a.is_empty()) {
    Some(a) => list::origin(a).ok_or("address")?,
    None => before.clone(),
  };
  let shell = shell(&app);
  if shell.hosts.lock().unwrap().at_origin(&origin).is_some_and(|d| d.id != id) {
    return Err("known".into());
  }
  let (turn, outgoing, link) = prepare_pairing(&app, &webview, origin.clone(), code, {
    let (id, before) = (id.clone(), before.clone());
    move |app| {
      let state = super::shell(app);
      let hosts = state.hosts.lock().unwrap();
      if hosts.get(&id).and_then(|d| d.origin.as_deref()) != Some(before.as_str()) || state.views.lock().unwrap().revision(&id) != revision {
        return Err("unknown".into());
      }
      Ok(())
    }
  }).await?;
  on_ui(app, move |app| {
    from_this_machine(app, &webview)?;
    pairing_still_current(app, turn, &outgoing)?;
    {
      let mut hosts = shell.hosts.lock().unwrap();
      if hosts.get(&id).and_then(|d| d.origin.as_deref()) != Some(before.as_str()) || shell.views.lock().unwrap().revision(&id) != revision {
        return Err("unknown".into());
      }
      if origin != before {
        let mut moved = hosts.clone();
        moved.move_to(&id, &origin)?;
        shell.save(&moved)?;
        *hosts = moved;
      }
    }
    Ok(json!({ "opened": finish_pairing(app, &id, &origin, link, outgoing) }))
  })
  .await
}

/// The pairing was accepted and any list change saved. Opening its window is a separate outcome.
fn finish_pairing(app: &AppHandle, id: &str, origin: &str, link: Url, outgoing: Capture) -> bool {
  let opened = open_paired(app, id, origin, link, outgoing).map_err(|error| {
    eprintln!("seismic: the paired host at {origin} could not open: {error}");
  });
  changed(app);
  opened.is_ok()
}

/// Removes a remote host and its saved route and drafts.
#[tauri::command]
pub async fn remove_host(app: AppHandle, webview: Webview, id: String) -> Result<(), String> {
  from_this_machine(&app, &webview)?;
  on_ui(app, move |app| {
    from_this_machine(app, &webview)?;
    let shell = shell(app);
    {
      let mut hosts = shell.hosts.lock().unwrap();
      let mut removed = hosts.clone();
      removed.remove(&id)?;
      shell.save(&removed)?;
      *hosts = removed;
    }
    shell.views.lock().unwrap().invalidate(&id);
    changed(app);
    Ok(())
  })
  .await
}

fn status_window(app: &AppHandle, label: &str) -> Result<Webview, String> {
  let w = app.get_webview(label).filter(|_| shell(app).is_current(label)).ok_or("unknown")?;
  if w.url().is_ok_and(|url| url == crate::window::bundled_url("/status.html")) {
    Ok(w)
  } else {
    Err("unknown".into())
  }
}

/// The status page's "Try again": asks the calling window's host again whether it answers, and
/// where it does, the window opens the page that failed to load; else why not (`unreachable`, `notSeismic`).
#[tauri::command]
pub async fn retry_host(app: AppHandle, webview: Webview) -> Result<(), String> {
  let label = webview.label().to_string();
  let (origin, turn, load) = on_ui(app.clone(), {
    let label = label.clone();
    move |app| {
      status_window(app, &label)?;
      let state = shell(app);
      let mut views = state.views.lock().unwrap();
      let Some(Own::Remote(origin)) = views.active.as_ref().map(|v| v.own.clone()) else {
        return Err("unknown".into());
      };
      views.cancel();
      Ok((origin, views.turn, views.next_load))
    }
  }).await?;
  let at = origin.clone();
  let health = tauri::async_runtime::spawn_blocking(move || remote::health(&at))
    .await
    .map_err(|e| e.to_string())?;
  on_ui(app, move |app| {
    let w = status_window(app, &label)?;
    let state = shell(app);
    let mut views = state.views.lock().unwrap();
    if views.turn != turn || views.next_load != load {
      return Err("superseded".into());
    }
    let active = views.active.as_mut().ok_or("unknown")?;
    if health != remote::Health::Seismic {
      active.problem = Some(health.code());
      return Err(health.code().into());
    }
    let start = Url::parse(&format!("{origin}{}", active.retry_route())).map_err(|e| e.to_string())?;
    active.problem = None;
    active.revalidated = false;
    let token = views.load();
    views.active.as_mut().ok_or("unknown")?.loading = Some(token);
    drop(views);
    if let Err(error) = w.navigate(start) {
      let mut views = state.views.lock().unwrap();
      if let Some(active) = views.active.as_mut().filter(|v| v.label == label) {
        active.problem = Some("unreachable");
        active.loading = None;
      }
      return Err(error.to_string());
    }
    watch_load(app, &label, token);
    Ok(())
  }).await
}

#[cfg(test)]
mod tests {
  use super::hosts_page;

  #[test]
  fn the_hosts_page_is_named_by_its_path_or_its_former_one() {
    assert_eq!(hosts_page("/hosts").as_deref(), Some("/hosts"));
    assert_eq!(hosts_page("/hosts?edit=studio").as_deref(), Some("/hosts?edit=studio"));
    assert_eq!(hosts_page("/workspaces?new").as_deref(), Some("/hosts?new"));
    assert_eq!(hosts_page("/hostsx"), None);
    assert_eq!(hosts_page("/workspaces/x"), None);
    assert_eq!(hosts_page("/p/lab"), None);
  }
}
