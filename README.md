# 微信读书桌面版

**中文** | [English](./README.en.md)

本地书架支持离线阅读 EPUB、PDF 和 TXT，也可以单独打开微信读书网页版。桌面端采用 Tauri 2，在 macOS 上使用系统 WebKit。

## 阅读

在 macOS 的 Finder 中，右键点击 EPUB 文件，选择「打开方式」→「微信读书」即可导入并阅读。安装应用会保留原有的默认阅读器。

将文件拖到应用窗口，或点击「导入书籍」。导入一本会直接打开，导入多本会显示书架。应用会保留副本，按最近阅读时间排序，重新打开时恢复章节、页码和滚动位置。移除书籍只会删除应用副本和对应进度。

- EPUB 按书中顺序显示章节、文字和常见图片，使用统一排版。脚本和出版商自定义样式不会运行。
- PDF 按页渲染，支持缩放。TXT 支持 UTF-8 和 GB18030，按章节或长度分段。
- 单个文件最大 256 MiB。请使用无 DRM、无需密码的文件。复杂版式、加密文档和固定布局 EPUB 可能无法正常显示。

点击「在线阅读」打开微信读书网页版。登录、在线书架和进度由微信读书提供。本地文件不会自动上传或与账号同步。macOS 上的书籍副本存放在 `~/Library/Application Support/com.electron.wx-read/books/`。

| 快捷键（Windows 上将 ⌘ 换成 Ctrl） | 操作 |
| --- | --- |
| ⌘ O | 选择本地文件 |
| ⌘ 1 / ⌘ 2 | 返回本地书架 / 打开在线阅读 |
| ← / → | 上一节或下一节，PDF 切换页码 |
| Esc | 退出本地阅读 |
| ⌘ Shift L | 切换在线简洁模式 |
| ⌘ [ / ⌘ R | 在线返回 / 刷新 |

## 开发与打包

准备 Node.js 24、Rust stable 和 [Tauri 系统依赖](https://v2.tauri.app/start/prerequisites/)。在 Mac 上建议使用与机器芯片一致的 Rust 工具链。

```sh
npm ci
npm start
```

`npm run lint` 检查代码格式，`npm run build` 编译前端。运行 `cargo test --manifest-path src-tauri/Cargo.toml` 检查本地导入逻辑。

在 macOS 运行 `npm run pack-mac` 生成 `src-tauri/target/release/bundle/macos/微信读书.app`。本地构建使用临时签名，未经过 Apple 公证。Windows 构建命令为 `npm run pack-win`。
