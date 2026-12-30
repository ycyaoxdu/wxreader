use std::{
    fs::{self, File},
    io::{self, Read},
    path::{Path, PathBuf},
};
use tauri::{Manager, WebviewWindow};
use tauri_plugin_fs::FsExt;

fn same_contents(a: &Path, b: &Path) -> io::Result<bool> {
    let mut first = File::open(a)?;
    let mut second = File::open(b)?;
    if first.metadata()?.len() != second.metadata()?.len() {
        return Ok(false);
    }
    let mut left = [0; 32768];
    let mut right = [0; 32768];
    loop {
        let size = first.read(&mut left)?;
        if size == 0 {
            return Ok(true);
        }
        second.read_exact(&mut right[..size])?;
        if left[..size] != right[..size] {
            return Ok(false);
        }
    }
}

fn store(source: &Path, dir: &Path) -> io::Result<String> {
    let stem = source.file_stem().and_then(|s| s.to_str()).unwrap_or("");
    let ext = source
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if stem.is_empty() || !matches!(ext.as_str(), "epub" | "pdf" | "txt") {
        return Err(io::Error::other("仅支持 EPUB、PDF、TXT"));
    }
    let meta = source.metadata()?;
    if !meta.is_file() || meta.len() == 0 || meta.len() > 256 * 1024 * 1024 {
        return Err(io::Error::other("请选择大小在 256 MB 以内的非空文件"));
    }
    let mut name = format!("{stem}.{ext}");
    let mut n = 2;
    loop {
        let dest = dir.join(&name);
        match File::create_new(&dest) {
            Ok(mut out) => {
                let result =
                    File::open(source).and_then(|mut input| io::copy(&mut input, &mut out));
                if let Err(err) = result {
                    drop(out);
                    let _ = fs::remove_file(dest);
                    return Err(err);
                }
                return Ok(name);
            }
            Err(err) if err.kind() == io::ErrorKind::AlreadyExists => {
                if same_contents(source, &dest)? {
                    return Ok(name);
                }
                name = format!("{stem} ({n}).{ext}");
                n += 1;
            }
            Err(err) => return Err(err),
        }
    }
}

#[tauri::command]
pub async fn import_book(window: WebviewWindow, path: PathBuf) -> Result<String, String> {
    if window.label() != "main" || !window.fs_scope().is_allowed(&path) {
        return Err("请通过拖放或文件选择器导入书籍".into());
    }
    let dir = window
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("books");
    tauri::async_runtime::spawn_blocking(move || store(&path, &dir))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn same_name_and_size_do_not_overwrite_a_different_book() {
        let dir = std::env::temp_dir().join(format!("wx-read-{}", std::process::id()));
        fs::create_dir(&dir).unwrap();
        let source = dir.join("sample.TXT");
        let shelf = dir.join("books");
        fs::create_dir(&shelf).unwrap();
        fs::write(&source, b"first").unwrap();
        assert_eq!(store(&source, &shelf).unwrap(), "sample.txt");
        fs::write(&source, b"other").unwrap();
        assert_eq!(store(&source, &shelf).unwrap(), "sample (2).txt");
        assert_eq!(store(&source, &shelf).unwrap(), "sample (2).txt");
        assert_eq!(fs::read(shelf.join("sample.txt")).unwrap(), b"first");
        assert!(store(&dir.join("sample.js"), &shelf).is_err());
        fs::remove_dir_all(&dir).unwrap();
    }
}
