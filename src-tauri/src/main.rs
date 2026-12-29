#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod overlay;
use std::{io::Write, os::windows::process::CommandExt, process::{Command, Stdio}};
use serde_json::{json, Value};

fn read_library(request: Value) -> Result<Value, String> {
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR"));
    let python = option_env!("OSU_ANALYZER_PYTHON").unwrap_or("python.exe");
    let mut child = Command::new(python)
        .args(["-I", "-B", "-X", "utf8", "-c",
            "import json,sys; script,request=json.load(sys.stdin);__file__='replay.py';exec(compile(script,__file__,'exec'))"])
        .current_dir(dir)
        .creation_flags(0x08000000)
        .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped())
        .spawn().map_err(|e|format!("Python 3: {e}"))?;
    let input = json!([concat!(include_str!("../patterns.py"),"\n",include_str!("../skins.py"),"\n",include_str!("../replay.py")),request]);
    child.stdin.take().unwrap().write_all(input.to_string().as_bytes()).map_err(|e|e.to_string())?;
    let output=child.wait_with_output().map_err(|e|e.to_string())?;
    if !output.status.success() {
        let message=String::from_utf8_lossy(&output.stderr);
        return Err(message.lines().last().unwrap_or("Ошибка чтения реплея").to_owned());
    }
    serde_json::from_slice(&output.stdout).map_err(|e|e.to_string())
}

#[tauri::command]
async fn replays(request: Value) -> Result<Value,String> {
    tauri::async_runtime::spawn_blocking(move || read_library(request))
        .await.map_err(|e|e.to_string())?
}

#[tauri::command]
fn open_preferences() -> bool { std::env::args().any(|arg| arg=="--settings") }

fn main() {
    tauri::Builder::default()
        .manage(std::sync::Mutex::new(overlay::Policy::default()))
        .setup(|app| { overlay::install(app)?; Ok(()) })
        .invoke_handler(tauri::generate_handler![replays,overlay::window_policy,overlay::set_tray_language,open_preferences])
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .run(tauri::generate_context!())
        .expect("Failed to start osu!analyzer");
}