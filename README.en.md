# Weixin Read Desktop

[中文](./README.md) | **English**

Read EPUB, PDF and TXT files offline or open Weixin Read in a separate window. The desktop app uses Tauri 2 and the system WebKit engine on macOS.

## License and disclaimer

**For individual study, research and testing only. Commercial use is prohibited.** Organizational use and redistribution of source code, modified versions or installers require prior written permission. See the [Personal Study License](./LICENSE). Third-party components retain their own licenses.

This unofficial project is independent of Tencent and Weixin Read and has no partnership with or endorsement from them. Use only content you are authorized to access, follow the relevant service terms and back up important files. The software is provided as is, without guarantees of availability or data preservation.

## Reading

In Finder, right-click an EPUB and choose **Open With → 微信读书** to import and read it. Your existing default reader stays selected.

Drop EPUB, PDF or TXT files into the window or use **⌘ O**. A single import opens immediately. Multiple imports appear on the local shelf. The reader saves your place and keeps a private copy of each book. Removing it from the shelf leaves the original file intact.

- Use **⌘ 1** for the local shelf, **⌘ 2** for Weixin Read and **⌘ Shift L** to toggle compact mode online. On Windows use Ctrl in place of Command.
- In the local reader, use the left and right arrow keys to change sections or PDF pages. Press Escape to return to the shelf.
- Use unencrypted files up to 256 MiB. EPUB uses simplified text and image layout. Publisher scripts and styles are ignored. PDF pages render locally. TXT supports UTF-8 and GB18030.

On macOS, copies are kept in `~/Library/Application Support/com.electron.wx-read/books/`. Local books and positions stay on your device. Account data and online progress are managed by Weixin Read.

### Chameleon mode

Click **变色龙** on the shelf or the layers icon in the local reader. Press **⌘ Shift B** to toggle the effect or **⌘ Shift ,** to open its settings. The desktop and windows behind the reader show through in real time without screen recording. Transparency starts at 25%. Setting it to 0% disables the effect and remembers the previous level. At 100%, the background tint is fully transparent. Text protection and blur still follow their own settings.

On supported Macs, **背景模糊度** blurs only the desktop and windows behind the reader. It starts at 40%. Raise it toward 100% to soften distracting text or set it to 0% for a clear view. Blur and transparency are saved separately. The slider is hidden if the private macOS window API is unavailable.

Text protection (**正文保护**) is on by default. It softens the background under EPUB, TXT and online text. PDF pages stay opaque. The online home page and reader use the same settings as the local window. Consider switching off the effect when sharing your screen.

## Development

Install Node.js 24, stable Rust and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

```sh
npm ci
npm start
```

Run `npm run lint`, `npm run build` and `cargo test --manifest-path src-tauri/Cargo.toml` to check the frontend and import logic.

On macOS, `npm run pack-mac` produces an ad hoc signed, unnotarized app in `src-tauri/target/release/bundle/macos/`. Use `npm run pack-win` on Windows.
