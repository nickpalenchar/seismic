fn main() {
  // with an app manifest, each command of the shell needs a permission a capability grants
  // (allow-hosts, ...): capabilities/ and the ones src/hosts/mod.rs grants each window as it is made
  let manifest = tauri_build::AppManifest::new().commands(&[
    "hosts", "open_host", "add_host", "rename_host", "pair_host", "remove_host", "retry_host", "desks", "open_desk", "host_start_dragging", "host_toggle_maximize",
    "host_draft_checkpoint", "host_restore_drafts", "os_permissions", "ask_os_permission", "open_os_permission", "foreign_server",
  ]);
  tauri_build::try_build(tauri_build::Attributes::new().app_manifest(manifest)).expect("tauri build");
}
