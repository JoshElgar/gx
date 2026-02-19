use std::fs;
use std::path::PathBuf;

#[tauri::command]
fn get_export_dir() -> Result<String, String> {
  let home = dirs::home_dir().ok_or("Could not find home directory")?;
  let dir = home.join("Downloads").join("gx");
  fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
  Ok(dir.to_string_lossy().to_string())
}

#[tauri::command]
fn save_png(path: String, data: Vec<u8>) -> Result<(), String> {
  let p = PathBuf::from(&path);
  if let Some(parent) = p.parent() {
    fs::create_dir_all(parent).map_err(|e| e.to_string())?;
  }
  fs::write(&p, &data).map_err(|e| e.to_string())?;
  Ok(())
}

#[tauri::command]
fn set_wallpaper(path: String) -> Result<(), String> {
  #[cfg(target_os = "macos")]
  {
    use std::process::Command;
    let script = format!(
      r#"tell application "System Events" to tell every desktop to set picture to POSIX file "{}""#,
      path
    );
    Command::new("osascript")
      .args(["-e", &script])
      .output()
      .map_err(|e| e.to_string())?;
  }
  Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  #[cfg(target_os = "macos")]
  {
    use std::process::Command;
    let _ = Command::new("defaults")
      .args(["write", "com.wash.app", "WebGPUEnabled", "-bool", "YES"])
      .output();
  }

  tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![get_export_dir, save_png, set_wallpaper])
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}
