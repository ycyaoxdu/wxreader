#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod library;

use std::{path::PathBuf, sync::Mutex};
use tauri_plugin_fs::FsExt;

use tauri::{
    menu::{Menu, MenuItem, Submenu},
    webview::{NewWindowResponse, PageLoadEvent},
    AppHandle, DragDropEvent, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    WindowEvent,
};

const HOME: &str = "https://weread.qq.com/";

// The local window owns the preferences. Only send bounded numbers to the website.
#[derive(Default, Clone, Copy)]
struct Background {
    transparency: u8,
    protection: u8,
}

fn apply_online_background(win: &WebviewWindow) -> tauri::Result<()> {
    let bg = *win.state::<Mutex<Background>>().lock().unwrap();
    win.eval(format!(
        "window.dispatchEvent(new CustomEvent('wx-background', {{detail: [{}, {}]}}))",
        bg.transparency, bg.protection
    ))
}

#[tauri::command]
fn set_background(window: WebviewWindow, transparency: u8, protection: u8) -> Result<(), String> {
    if window.label() != "main" || transparency > 60 || protection > 100 {
        return Err("无效的背景设置".into());
    }
    *window.state::<Mutex<Background>>().lock().unwrap() = Background {
        transparency,
        protection,
    };
    if let Some(online) = window.get_webview_window("online") {
        apply_online_background(&online).map_err(|err| err.to_string())?;
    }
    Ok(())
}

fn focus(win: &WebviewWindow) -> tauri::Result<()> {
    win.show()?;
    win.unminimize()?;
    win.set_focus()
}

fn show_online(app: &AppHandle) -> tauri::Result<()> {
    if let Some(win) = app.get_webview_window("online") {
        return focus(&win);
    }
    let handle = app.clone();
    let style = serde_json::to_string(include_str!("../../src/compact.css")).unwrap();
    WebviewWindowBuilder::new(app, "online", WebviewUrl::External(HOME.parse().unwrap()))
        .title("微信读书 · 在线")
        .inner_size(1120., 800.)
        .transparent(true)
        .on_page_load(|win, event| {
            if event.event() == PageLoadEvent::Finished
                && event.url().host_str() == Some("weread.qq.com")
            {
                let _ = apply_online_background(&win);
            }
        })
        .on_navigation(|url| url.scheme() == "https")
        .on_new_window(move |url, _| {
            if url.scheme() == "https" && url.host_str() == Some("weread.qq.com") {
                if let Some(win) = handle.get_webview_window("online") {
                    let _ = win.navigate(url);
                }
            }
            NewWindowResponse::Deny
        })
        .initialization_script(
            include_str!("online.js")
                .replace("__COMPACT_CSS__", &style)
                .replace(
                    "__BACKGROUND_CSS__",
                    &serde_json::to_string(include_str!("online-background.css")).unwrap(),
                ),
        )
        .build()?;
    Ok(())
}

#[tauri::command]
async fn open_online(window: WebviewWindow) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Only the local bookshelf can open this window".into());
    }
    show_online(window.app_handle()).map_err(|e| e.to_string())
}

// Finder may send an open request before the shelf has installed its event listener.
#[derive(Default)]
struct PendingBooks(Mutex<Vec<PathBuf>>);

#[tauri::command]
fn take_opened_books(
    window: WebviewWindow,
    pending: tauri::State<PendingBooks>,
) -> Result<Vec<PathBuf>, String> {
    if window.label() != "main" {
        return Err("仅本地书架可以接收文件".into());
    }
    let mut paths = pending.0.lock().unwrap();
    for path in paths.iter() {
        window
            .fs_scope()
            .allow_file(path)
            .map_err(|e| e.to_string())?;
    }
    Ok(std::mem::take(&mut *paths))
}

#[cfg(target_os = "macos")]
fn open_epubs(app: &AppHandle, urls: Vec<tauri::Url>) {
    let paths: Vec<_> = urls
        .into_iter()
        .filter_map(|url| url.to_file_path().ok())
        .filter(|path| {
            path.extension()
                .is_some_and(|ext| ext.eq_ignore_ascii_case("epub"))
                && path.is_file()
        })
        .collect();
    if paths.is_empty() {
        return;
    }
    app.state::<PendingBooks>().0.lock().unwrap().extend(paths);
    if let Some(main) = app.get_webview_window("main") {
        let _ = focus(&main);
        let _ = app.emit_to("main", "books-opened", ());
    }
}

fn main() {
    tauri::Builder::default()
        .manage(PendingBooks::default())
        .manage(Mutex::new(Background::default()))
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            open_online,
            set_background,
            library::import_book,
            take_opened_books
        ])
        .menu(|app| {
            let menu = Menu::default(app)?;
            let reading = Submenu::new(app, "阅读", true)?;
            for (id, title, key) in [
                ("shelf", "本地书架", "CmdOrCtrl+1"),
                ("import", "导入书籍…", "CmdOrCtrl+O"),
                ("online", "微信读书", "CmdOrCtrl+2"),
                ("chameleon", "切换变色龙模式", "CmdOrCtrl+Shift+B"),
                ("appearance", "背景设置…", "CmdOrCtrl+Shift+,"),
                ("compact", "切换在线简洁模式", "CmdOrCtrl+Shift+L"),
                ("back", "在线返回", "CmdOrCtrl+["),
                ("reload", "刷新在线页面", "CmdOrCtrl+R"),
            ] {
                reading.append(&MenuItem::with_id(app, id, title, true, Some(key))?)?;
            }
            menu.insert(&reading, 2)?;
            Ok(menu)
        })
        .on_menu_event(|app, event| {
            let id = event.id().as_ref();
            match id {
                "chameleon" => {
                    let _ = app.emit_to("main", "reader-menu", id);
                }
                "shelf" | "import" | "appearance" => {
                    if let Some(main) = app.get_webview_window("main") {
                        let _ = focus(&main);
                        let _ = main.emit("reader-menu", id);
                    }
                }
                "online" => {
                    if let Err(err) = show_online(app) {
                        eprintln!("{err}");
                    }
                }
                "compact" | "back" | "reload" => {
                    if let Some(win) = app.get_webview_window("online") {
                        let _ = win.eval(match id {
                            "compact" => "window.dispatchEvent(new Event('wx-toggle-compact'))",
                            "back" => "history.back()",
                            _ => "location.reload()",
                        });
                    }
                }
                _ => {}
            }
        })
        .on_window_event(|win, event| {
            if win.label() == "online" {
                if let WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) = event {
                    if let Some(main) = win.app_handle().get_webview_window("main") {
                        let _ = focus(&main);
                        let _ = main.emit("import-books", paths);
                    }
                }
            } else if let WindowEvent::Destroyed = event {
                if let Some(online) = win.app_handle().get_webview_window("online") {
                    let _ = online.close();
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("无法启动微信读书")
        .run(|_app, _event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = _event {
                open_epubs(_app, urls);
            }
        });
}
