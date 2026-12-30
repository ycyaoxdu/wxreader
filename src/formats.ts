import { unzipSync, strFromU8 } from 'fflate';
import worker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

export interface Book {
  sections: string[];
  render(index: number, width: number): Promise<HTMLElement>;
  close?(): void;
}

function textBook(bytes: Uint8Array): Book {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder('gb18030').decode(bytes);
  }
  if (!text.trim()) throw Error('文本为空');
  const chunks: string[] = [];
  const sections: string[] = [];
  let chunk = '';
  function finish() {
    if (chunk.trim()) {
      chunks.push(chunk);
      sections.push(chunk.trim().split('\n', 1)[0].slice(0, 32));
    }
    chunk = '';
  }
  for (const line of text.split(/\r\n?|\n/)) {
    if (/^\s*(第.{1,12}[章回节卷篇]|chapter\s+\d+)/i.test(line) || chunk.length > 8000) finish();
    for (let i = 0; i < line.length; i += 10000) {
      if (i) finish();
      chunk += line.slice(i, i + 10000);
    }
    chunk += '\n';
  }
  finish();
  return {
    sections,
    async render(index) {
      const div = document.createElement('div');
      div.style.whiteSpace = 'pre-wrap';
      div.textContent = chunks[index];
      return div;
    },
  };
}

function epubBook(bytes: Uint8Array): Book {
  let size = 0;
  const files = unzipSync(bytes, {
    filter(entry) {
      if (!/\.(xml|opf|ncx|x?html?|jpe?g|png|gif|webp|avif)$/i.test(entry.name)) return false;
      size += entry.originalSize;
      if (size > 256 * 1024 * 1024) throw Error('EPUB 解压后过大');
      return true;
    },
  });
  function xml(path: string) {
    if (!files[path]) throw Error('EPUB 缺少文件：' + path);
    const doc = new DOMParser().parseFromString(
      strFromU8(files[path]).replaceAll('&nbsp;', '&#160;'),
      'application/xml',
    );
    if (doc.querySelector('parsererror')) throw Error('无法解析 EPUB 章节：' + path);
    return doc;
  }
  function resolve(base: string, link: string) {
    const url = new URL(link, new URL(base, 'https://book.invalid/'));
    return decodeURIComponent(url.pathname.slice(1));
  }
  const root = xml('META-INF/container.xml').querySelector('rootfile')?.getAttribute('full-path');
  if (!root) throw Error('无效的 EPUB 文件');
  const opf = xml(root);
  const manifest = new Map(
    Array.from(opf.querySelectorAll('manifest > item'), (item) => [
      item.id,
      resolve(root, item.getAttribute('href') || ''),
    ]),
  );
  const paths = Array.from(opf.querySelectorAll('spine > itemref'), (item) =>
    manifest.get(item.getAttribute('idref') || ''),
  ).filter((p): p is string => !!p);
  if (!paths.length) throw Error('未找到可读章节');
  const names = new Map<string, string>();
  const nav = opf.querySelector('item[properties~="nav"],item[media-type="application/x-dtbncx+xml"]');
  const toc = nav && manifest.get(nav.id);
  if (toc && files[toc]) {
    // Some editions have a broken navigation file but a usable spine.
    try {
      for (const link of xml(toc).querySelectorAll('nav a[href],navPoint > content[src]')) {
        const href = link.getAttribute('href') || link.getAttribute('src');
        const text =
          link.localName === 'a' ? link.textContent : link.parentElement?.querySelector('navLabel')?.textContent;
        if (!href || !text?.trim()) continue;
        const target = resolve(toc, href);
        if (!names.has(target)) names.set(target, text.trim().slice(0, 60));
      }
    } catch {
      console.warn('无法解析 EPUB 目录，使用章节顺序');
    }
  }
  const sections = paths.map((path, i) => names.get(path) || '第 ' + (i + 1) + ' 节');
  const urls = new Set<string>();
  function release() {
    for (const url of urls) URL.revokeObjectURL(url);
    urls.clear();
  }
  return {
    sections,
    close: release,
    async render(index) {
      release();
      const path = paths[index],
        doc = xml(path);
      const title = doc.querySelector('h1,h2,h3,title')?.textContent?.trim();
      if (title && !names.has(path)) sections[index] = title.slice(0, 60);
      const page = document.createElement('div');
      // Rebuild a small, inert subset. Never insert publisher HTML, scripts, URLs or styles.
      function append(parent: HTMLElement, node: Node) {
        if (node.nodeType === Node.TEXT_NODE) {
          parent.append(node.textContent || '');
          return;
        }
        if (node.nodeType !== Node.ELEMENT_NODE) return;
        const el = node as Element,
          tag = el.localName.toLowerCase();
        if (['script', 'style', 'iframe', 'object', 'head', 'form', 'noscript', 'audio', 'video'].includes(tag)) return;
        if (tag === 'img' || tag === 'image') {
          const src = el.getAttribute('src') || el.getAttribute('xlink:href') || el.getAttribute('href');
          if (!src) return;
          const file = resolve(path, src),
            data = files[file];
          if (!data || !/\.(jpe?g|png|gif|webp|avif)$/i.test(file)) return;
          const img = new Image();
          img.src = URL.createObjectURL(
            new Blob([new Uint8Array(data)], {
              type: 'image/' + file.split('.').pop()!.toLowerCase().replace(/^jpg$/, 'jpeg'),
            }),
          );
          urls.add(img.src);
          parent.append(img);
          return;
        }
        if (/^(p|div|br|h[1-6]|strong|b|em|i|blockquote|pre|ul|ol|li|sup|sub|ruby|rt|table|tr|td|th|hr)$/.test(tag)) {
          const child = document.createElement(tag);
          parent.append(child);
          parent = child;
        }
        for (const child of el.childNodes) append(parent, child);
      }
      append(page, doc.querySelector('body') || doc.documentElement);
      await Promise.all(Array.from(page.querySelectorAll('img'), (img) => img.decode().catch(() => {})));
      return page;
    },
  };
}

async function pdfBook(bytes: Uint8Array<ArrayBuffer>): Promise<Book> {
  const pdf = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdf.GlobalWorkerOptions.workerSrc = worker;
  const task = pdf.getDocument({
    data: bytes,
    cMapUrl: '/pdf/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: '/pdf/standard_fonts/',
    wasmUrl: '/pdf/wasm/',
    useWorkerFetch: false,
  });
  const doc = await task.promise;
  return {
    sections: Array.from({ length: doc.numPages }, (_, i) => '第 ' + (i + 1) + ' 页'),
    close() {
      void task.destroy();
    },
    async render(index, width) {
      const page = await doc.getPage(index + 1);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(devicePixelRatio, 2, Math.sqrt((12000000 * base.width) / base.height) / width);
      const viewport = page.getViewport({ scale: (width * scale) / base.width });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      canvas.style.width = width + 'px';
      await page.render({ canvas, viewport }).promise;
      page.cleanup();
      return canvas;
    },
  };
}

export function parseBook(ext: string, data: Uint8Array<ArrayBuffer>): Book | Promise<Book> {
  if (ext === 'pdf') return pdfBook(data);
  if (ext === 'epub') return epubBook(data);
  return textBook(data);
}
