//! WindowServer composites the windows behind our WebView. A CSS blur would
//! only see content inside the WebView.
use tauri::WebviewWindow;

#[cfg(target_os = "macos")]
mod mac {
    use super::WebviewWindow;
    use objc2_app_kit::NSWindow;
    use std::sync::OnceLock;

    type Connection = unsafe extern "C" fn() -> i32;
    type SetRadius = unsafe extern "C" fn(i32, u32, i32) -> i32;

    // These CoreGraphics symbols are private. Resolve both at runtime so an
    // OS update can disable the control without preventing the app launching.
    fn api() -> Option<(Connection, SetRadius)> {
        static API: OnceLock<Option<(Connection, SetRadius)>> = OnceLock::new();
        *API.get_or_init(|| unsafe {
            let connection = libc::dlsym(libc::RTLD_DEFAULT, c"CGSMainConnectionID".as_ptr());
            let set_radius = libc::dlsym(
                libc::RTLD_DEFAULT,
                c"CGSSetWindowBackgroundBlurRadius".as_ptr(),
            );
            if connection.is_null() || set_radius.is_null() {
                return None;
            }
            // The symbols have the C signatures above and live for the process lifetime.
            Some((
                std::mem::transmute::<*mut libc::c_void, Connection>(connection),
                std::mem::transmute::<*mut libc::c_void, SetRadius>(set_radius),
            ))
        })
    }

    pub fn available() -> bool {
        api().is_some()
    }

    pub fn apply(window: &WebviewWindow, strength: u8) {
        let Some((connection, set_radius)) = api() else {
            return;
        };
        let radius = i32::from(strength) * 40 / 100;
        // with_webview keeps the native window alive on the AppKit main thread.
        if let Err(err) = window.with_webview(move |webview| {
            let Some(window) = (unsafe { webview.ns_window().cast::<NSWindow>().as_ref() }) else {
                return;
            };
            let Ok(id) = u32::try_from(window.windowNumber()) else {
                return;
            };
            let result = unsafe { set_radius(connection(), id, radius) };
            if result != 0 {
                eprintln!("无法设置窗口背景模糊: {result}");
            }
        }) {
            eprintln!("无法访问阅读窗口: {err}");
        }
    }
}

#[cfg(target_os = "macos")]
pub use mac::{apply, available};

#[cfg(not(target_os = "macos"))]
pub fn available() -> bool {
    false
}

#[cfg(not(target_os = "macos"))]
pub fn apply(_window: &WebviewWindow, _strength: u8) {}
