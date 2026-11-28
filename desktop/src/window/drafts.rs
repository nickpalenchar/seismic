use super::placed::Placed;
use tauri::{AppHandle, Webview};

const MAX_DRAFT_BYTES: usize = 32 * 1024 * 1024;

// Shared by restart sampling and the host's departure snapshot. Session storage also contains
// temporary UI state and pairing setup; only unsent work belongs in a durable copy.
pub const SESSION_DRAFTS: &str = r#"(entries) => {
  if (entries === undefined) {
    if (window.seismicSnapshotSession) entries = window.seismicSnapshotSession();
    else {
      let stored = [];
      try { stored = Object.entries(sessionStorage); } catch {}
      entries = stored;
    }
    if (window.seismicDraftOverflow) entries = [...new Map([...entries, ...window.seismicDraftOverflow])];
  }
  return entries.filter((entry) => Array.isArray(entry) && typeof entry[0] === 'string' && typeof entry[1] === 'string' &&
    /^seismic-(drafts|markups|setting-draft|kept|wish|config-draft)-/.test(entry[0]));
}"#;

// Playback can start before its play event sets the page's restart hold.
pub const RESTART_HELD: &str = r#"() => window.seismicRestartHeld?.() ||
  Array.from(document.querySelectorAll('video')).some(video => !video.paused && !video.ended)"#;

pub struct Sample {
  pub next: String,
  pub entries: Vec<(String, String)>,
  pub host: bool,
}

/// Sample route, drafts and document markers in one evaluation, even while verification is pending.
pub fn sample_expression() -> String {
  format!("[location.href, ({SESSION_DRAFTS})(), ({})()]", super::HOST_DOCUMENT)
}

pub fn parse_sample(value: &str, origin: &str) -> Option<Sample> {
  let (url, entries, host): (String, Vec<(String, String)>, bool) = serde_json::from_str(value).ok()?;
  let url = tauri::Url::parse(&url).ok()?;
  (url.origin().ascii_serialization() == origin).then(|| Sample { next: crate::next_of(&url), entries, host })
}

pub fn sample(webview: &Webview, origin: &str, timeout: std::time::Duration) -> Option<Sample> {
  sample_with_guard(webview, origin, timeout, false)
}

pub fn sample_for_rebuild(webview: &Webview, origin: &str) -> Option<Sample> {
  sample_with_guard(webview, origin, std::time::Duration::from_secs(2), true)
}

fn sample_with_guard(webview: &Webview, origin: &str, timeout: std::time::Duration, require_idle: bool) -> Option<Sample> {
  let (send, receive) = std::sync::mpsc::channel();
  let script = format!(
    r#"location.origin === {} && (!{require_idle} || !({RESTART_HELD})()) ? {} : null"#,
    serde_json::json!(origin),
    sample_expression(),
  );
  webview.eval_with_callback(script, move |value| {
    let _ = send.send(value);
  }).ok()?;
  parse_sample(&receive.recv_timeout(timeout).ok()?, origin)
}

#[tauri::command]
pub fn host_draft_checkpoint(app: AppHandle, webview: Webview, activation: f64, url: String, entries: Option<Vec<(String, String)>>, received: bool, host: bool) {
  receive(&crate::hosts::shell(&app), webview.label(), activation, &url, entries, received, host);
}

#[tauri::command]
pub fn host_restore_drafts(app: AppHandle, webview: Webview, activation: f64, settle: Option<bool>) -> Result<Option<crate::hosts::DraftOffer>, &'static str> {
  let shell = crate::hosts::shell(&app);
  if settle == Some(true) {
    crate::hosts::settle_departure(&shell, webview.label(), activation);
    return Ok(None);
  }
  crate::hosts::restore_departure(&shell, webview.label(), activation)
}

fn receive(shell: &crate::hosts::Shell, label: &str, activation: f64, url: &str, entries: Option<Vec<(String, String)>>, received: bool, host: bool) {
  if !activation.is_finite() || activation <= 0.0 {
    return;
  }
  let prefixes = ["seismic-drafts-", "seismic-markups-", "seismic-setting-draft-", "seismic-kept-", "seismic-wish-", "seismic-config-draft-"];
  let entries = entries.and_then(|mut entries| {
    entries.retain(|(key, _)| prefixes.iter().any(|prefix| key.starts_with(prefix)));
    (entries.iter().map(|(k, v)| k.len() + v.len()).sum::<usize>() <= MAX_DRAFT_BYTES).then_some(entries)
  });
  crate::hosts::departure(shell, label, activation, url, entries, received, host);
}

#[cfg(target_os = "linux")]
pub fn install(window: &tauri::Webview, token: String) -> tauri::Result<()> {
  use tauri::Manager;
  use webkit2gtk::{UserContentManagerExt, WebViewExt};

  // GTK does not identify the message's frame or origin. The content script gives only this
  // window's own top document a secret for this one-way channel. Generic IPC stays disabled.
  let label = window.label().to_string();
  let expected = format!("[\"{token}\",");
  let shell = std::sync::Arc::downgrade(&crate::hosts::shell(window.app_handle()));
  window.with_webview(move |webview| {
    let Some(manager) = webview.inner().user_content_manager() else { return };
    manager.connect_script_message_received(Some("seismicDrafts"), move |_, message| {
      let Some(value) = message.js_value() else { return };
      let message = value.to_string();
      if !message.starts_with(&expected) || message.len() > MAX_DRAFT_BYTES * 2 {
        return;
      }
      let Ok((_, activation, url, entries, received, host)) = serde_json::from_str::<(String, f64, String, Option<Vec<(String, String)>>, bool, bool)>(&message) else { return };
      if let Some(shell) = shell.upgrade() {
        receive(&shell, &label, activation, &url, entries, received, host);
      }
    });
    manager.register_script_message_handler("seismicDrafts");
  })
}

pub fn script(origin: &str, restore: Option<&Placed>, message_key: &str) -> String {
  let checkpoint = restore.and_then(|p| p.draft_checkpoint).map(|id| id.to_string());
  let drafts = restore.map(|p| p.drafts.as_slice()).unwrap_or_default();
  format!(
    r#"(() => {{
      if (window.top !== window || location.origin !== {}) return;
      const key = 'seismic-desktop-departed-drafts';
      const oldCheckpoint = {};
      const save = {SESSION_DRAFTS};
      const messageKey = {};
      const api = window.__TAURI_INTERNALS__;
      const usesTauri = {};
      const bridge = usesTauri ? window.ipc : window.webkit?.messageHandlers?.seismicDrafts;
      const post = bridge?.postMessage?.bind(bridge);
      const stringify = JSON.stringify.bind(JSON);
      const command = 'host_draft_checkpoint';
      const received = 'seismic-desktop-restored';
      let activation;
      let reloading = false;
      function send(entries, received = false) {{
        const url = location.href;
        let host = false;
        if (entries !== null) try {{ host = ({host_document})(); }} catch {{}}
        const payload = {{ activation, url, entries, received, host }};
        // Hand the data to the native message queue before the document goes away.
        if (usesTauri) {{
          const callback = api.transformCallback(() => {{}}, true);
          post?.(stringify({{ cmd: command, callback, error: callback, payload, __TAURI_INVOKE_KEY__: messageKey }}));
        }} else {{
          post?.(stringify([messageKey, activation, url, entries, received, host]));
        }}
      }}
      function begin() {{
        activation = performance.timeOrigin + performance.now();
        send(null);
      }}
      function apply(entries, overwrite) {{
        const overflow = new Map(window.seismicDraftOverflow ?? []);
        for (const [key, value] of entries) {{
          try {{
            if (overwrite || sessionStorage.getItem(key) === null) {{
              sessionStorage.setItem(key, value);
              overflow.delete(key);
            }}
          }} catch {{ overflow.set(key, value); }}
        }}
        window.seismicDraftOverflow = overflow.size ? [...overflow] : undefined;
      }}
      async function restoreDeparture(active, resumedFrom) {{
        // The native activation message and this request may arrive on different transports.
        // Wait briefly for that exact activation, without holding startup if IPC is unavailable.
        const deadline = performance.now() + 1000;
        while (active === activation && performance.now() < deadline) {{
          let timeout;
          try {{
            const offer = await Promise.race([
              api.invoke('host_restore_drafts', {{ activation: active }}),
              new Promise((resolve) => {{ timeout = setTimeout(resolve, deadline - performance.now()); }}),
            ]);
            if (!offer || active !== activation) return;
            const [from, entries] = offer;
            const confirm = () => {{
              if (activation === active) try {{ send(null, true); }} catch {{}}
            }};
            if (resumedFrom !== undefined) {{
              // Forward can revive the exact document that made the copy. If history revives an
              // older one, restart its editors with the current copy and keep the backup until then.
              if (from === resumedFrom) confirm();
              else {{
                send([]);
                reloading = true;
                location.reload();
              }}
              return;
            }}
            for (const [key] of entries) window.seismicRestoredDrafts.add(key);
            apply(entries, true);
            if (window.seismicDraftOverflow) window.seismicConfirmDeparture = confirm;
            else confirm();
            return;
          }} catch (error) {{
            if (error !== 'pending') return;
            await new Promise((resolve) => setTimeout(resolve, 25));
          }} finally {{ clearTimeout(timeout); }}
        }}
        // The editors start without the copy. One that comes later fills only what this document lacks.
        if (active === activation) api.invoke('host_restore_drafts', {{ activation: active, settle: true }}).catch(() => {{}});
      }}
      let entries = {};
      if (oldCheckpoint) try {{
        // Recover copies published by the earlier shell before its next restart consumes them.
        const checkpoint = JSON.parse(localStorage.getItem(key));
        if (checkpoint?.windowId === oldCheckpoint && Array.isArray(checkpoint.entries)) entries = save(checkpoint.entries);
      }} catch {{}}
      window.seismicRestoredDrafts = new Set(entries.map(([key]) => key));
      let alreadyRestored = false;
      try {{
        alreadyRestored = sessionStorage.getItem(received) === '1';
        // Reserve the marker before the restored drafts can fill the store.
        if (!alreadyRestored) sessionStorage.setItem(received, '1');
      }} catch {{}}
      if (!alreadyRestored) {{
        apply(entries, false);
      }}
      if (!window.seismicDraftOverflow) {{
        window.seismicDraftsReceived = true;
        // Clean up the previous shell's departure copy after restoring the session.
        try {{ localStorage.removeItem(key); }} catch {{}}
      }}
      window.seismicDraftActivation = () => activation;
      begin();
      window.seismicDraftsReady = restoreDeparture(activation);
      addEventListener('pageshow', (event) => {{
        if (event.persisted) {{
          const previous = activation;
          begin();
          const root = document.documentElement;
          const inert = root.inert;
          root.inert = true;
          void restoreDeparture(activation, previous).finally(() => {{ root.inert = inert; }});
        }}
      }});
      addEventListener('pagehide', () => {{
        if (!reloading) try {{ send(save()); }} catch {{}}
      }});
    }})();"#,
    serde_json::json!(origin),
    serde_json::json!(checkpoint),
    serde_json::json!(message_key),
    !cfg!(target_os = "linux"),
    serde_json::json!(drafts),
    host_document = super::HOST_DOCUMENT,
  )
}
