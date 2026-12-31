import './style.css';
import { openBackgroundSettings, toggleChameleon } from './background';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { open, confirm } from '@tauri-apps/plugin-dialog';
import { BaseDirectory, mkdir, readDir, readFile, remove } from '@tauri-apps/plugin-fs';
import { parseBook, type Book } from './formats';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const shelf = byId('library'),
  reader = byId('reader'),
  scroll = byId('scroll'),
  page = byId('page');
const chapters = byId<HTMLSelectElement>('chapters'),
  position = byId<HTMLInputElement>('position');
const dir = { baseDir: BaseDirectory.AppData };
const extensions = ['epub', 'pdf', 'txt'];
const ext = (name: string) => name.split('.').pop()!.toLowerCase();
const label = (name: string) => name.slice(0, name.lastIndexOf('.'));
const file = (name: string) => 'books/' + name;
const win = getCurrentWindow();
let toast = 0;
function message(text: string) {
  clearTimeout(toast);
  const status = byId('status');
  status.textContent = text;
  status.hidden = false;
  toast = window.setTimeout(() => (status.hidden = true), 4000);
}
function report(error: unknown) {
  console.error(error);
  message(error instanceof Error ? error.message : String(error));
}

interface Mark {
  index: number;
  fraction: number;
  percent: number;
  time: number;
}
function mark(name: string): Mark {
  return JSON.parse(localStorage.getItem('mark:' + name) || 'null') || { index: 0, fraction: 0, percent: 0, time: 0 };
}

const colors = ['#284961', '#597769', '#9c624b', '#546486', '#766578'];
function card(name: string) {
  const box = document.createElement('div');
  box.className = 'card';
  box.innerHTML =
    '<button class="book"><div class="cover"><b></b><span></span></div><strong></strong><small></small></button><button class="remove">移除</button>';
  const book = box.querySelector('button')!;
  const title = label(name);
  book.title = name;
  book.style.setProperty('--cover', colors[title.charCodeAt(0) % colors.length]);
  box.querySelector('b')!.textContent = title;
  box.querySelector('span')!.textContent = ext(name).toUpperCase();
  box.querySelector('strong')!.textContent = title;
  const saved = mark(name);
  box.querySelector('small')!.textContent = saved.time ? '已读 ' + saved.percent + '%' : '未读';
  book.onclick = () => load(name);
  box.querySelector<HTMLButtonElement>('.remove')!.onclick = async () => {
    if (
      await confirm('从本地书架移除《' + title + '》及其进度？原文件会保留。', {
        title: '移除书籍',
        okLabel: '移除',
        cancelLabel: '取消',
      })
    ) {
      try {
        await remove(file(name), dir);
        localStorage.removeItem('mark:' + name);
        await refresh();
      } catch (e) {
        report(e);
      }
    }
  };
  return box;
}

async function refresh() {
  const names = (await readDir('books', dir))
    .filter((entry) => entry.isFile && extensions.includes(ext(entry.name)))
    .map((entry) => entry.name);
  names.sort((a, b) => mark(b).time - mark(a).time || a.localeCompare(b, 'zh-CN'));
  byId('books').replaceChildren(...names.map(card));
  byId('empty').hidden = !!names.length;
  byId('count').textContent = names.length ? names.length + ' 本' : '';
}

let active: { name: string; book: Book; index: number } | undefined;
let revision = 0,
  rendering = false;
let font = Number(localStorage.getItem('font') || 20),
  zoom = 1;
function fraction() {
  return Math.min(1, Math.max(0, scroll.scrollTop / Math.max(1, scroll.scrollHeight - scroll.clientHeight)));
}
function save() {
  if (!active || rendering) return;
  const { name, index, book } = active;
  const offset = fraction();
  const percent = Math.round(
    (100 * (index + (scroll.scrollHeight <= scroll.clientHeight ? 1 : offset))) / book.sections.length,
  );
  byId('progress').textContent = index + 1 + ' / ' + book.sections.length;
  localStorage.setItem('mark:' + name, JSON.stringify({ index, fraction: offset, percent, time: Date.now() }));
}
function close() {
  save();
  revision++;
  active?.book.close?.();
  active = undefined;
  rendering = false;
  page.replaceChildren();
  reader.hidden = true;
  shelf.hidden = false;
}
function home() {
  close();
  refresh().catch(report);
}
async function render(index: number, offset = 0) {
  if (!active || index < 0 || index >= active.book.sections.length) return;
  const { book, name } = active;
  const token = ++revision;
  rendering = true;
  byId('progress').textContent = '载入中…';
  try {
    const result = await book.render(index, Math.floor(Math.min(scroll.clientWidth - 24, 940) * zoom));
    if (token !== revision) return;
    active.index = index;
    page.classList.toggle('pdf', ext(name) === 'pdf');
    page.style.fontSize = font + 'px';
    page.replaceChildren(result);
    chapters.options[index].text = book.sections[index];
    chapters.selectedIndex = index;
    position.value = String(index);
    byId<HTMLButtonElement>('prev').disabled = index === 0;
    byId<HTMLButtonElement>('next').disabled = index === book.sections.length - 1;
    scroll.scrollTop = (scroll.scrollHeight - scroll.clientHeight) * offset;
    scroll.scrollLeft = (scroll.scrollWidth - scroll.clientWidth) / 2;
    rendering = false;
    save();
  } catch (e) {
    if (token !== revision) return;
    rendering = false;
    if (!page.childElementCount) home();
    else {
      position.value = String(active.index);
      chapters.selectedIndex = active.index;
      save();
    }
    report(e);
  }
}
async function load(name: string) {
  close();
  const token = revision;
  try {
    const book = await parseBook(ext(name), await readFile(file(name), dir));
    if (token !== revision) {
      book.close?.();
      return;
    }
    const saved = mark(name);
    active = { book, name, index: Math.min(saved.index, book.sections.length - 1) };
    zoom = 1;
    chapters.replaceChildren(...book.sections.map((s, i) => new Option(s, String(i))));
    position.max = String(book.sections.length - 1);
    position.disabled = book.sections.length === 1;
    byId('title').textContent = label(name);
    reader.hidden = false;
    showTools();
    shelf.hidden = true;
    await render(active.index, saved.fraction);
  } catch (e) {
    if (token === revision) {
      home();
      report(e);
    }
  }
}

async function importBooks(paths: string[]) {
  const added: string[] = [];
  const problems: string[] = [];
  for (const path of paths) {
    const name = path.split(/[\\/]/).pop()!;
    try {
      added.push(await invoke<string>('import_book', { path }));
    } catch (e) {
      problems.push(name + ' · ' + String(e));
    }
  }
  await refresh();
  if (added.length === 1) await load(added[0]);
  else if (added.length) home();
  if (problems.length) message(problems[0]);
}
async function choose() {
  try {
    const paths = await open({ multiple: true, filters: [{ name: '电子书', extensions }] });
    if (paths?.length) await importBooks(paths);
  } catch (e) {
    report(e);
  }
}

function resize(step: number) {
  if (!active) return;
  const offset = fraction();
  if (ext(active.name) === 'pdf') zoom = Math.max(0.5, Math.min(3, zoom + step * 0.2));
  else {
    font = Math.max(14, Math.min(40, font + step * 2));
    localStorage.setItem('font', String(font));
  }
  render(active.index, offset);
}
function turn(delta: number) {
  if (active && !rendering) render(active.index + delta);
}
byId('import').onclick = byId('empty').onclick = choose;
byId('online').onclick = () => invoke('open_online').catch(report);
byId('return').onclick = home;
byId('less').onclick = () => resize(-1);
byId('more').onclick = () => resize(1);
document.documentElement.classList.toggle('dark', localStorage.getItem('dark') === 'true');
byId('theme').onclick = () => localStorage.setItem('dark', String(document.documentElement.classList.toggle('dark')));
byId('prev').onclick = () => turn(-1);
byId('next').onclick = () => turn(1);
chapters.onchange = () => render(chapters.selectedIndex);
position.onchange = () => render(Number(position.value));
scroll.onscroll = save;
window.addEventListener('pagehide', save);
let resizing = 0;
window.onresize = () => {
  clearTimeout(resizing);
  resizing = window.setTimeout(() => {
    if (active && ext(active.name) === 'pdf') render(active.index, fraction());
  }, 180);
};
document.addEventListener('keydown', (event) => {
  if (!active || event.altKey || event.metaKey || event.ctrlKey) return;
  if (event.key === 'Escape') return home();
  if (event.target instanceof HTMLSelectElement || event.target instanceof HTMLInputElement) return;
  if (event.key === 'ArrowLeft') turn(-1);
  if (event.key === 'ArrowRight') turn(1);
  if (['PageDown', 'PageUp', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
    event.preventDefault();
    const delta = ['PageDown', 'ArrowDown'].includes(event.key) ? 1 : -1;
    if (
      (delta === 1 && scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 2) ||
      (delta === -1 && scroll.scrollTop <= 0)
    )
      turn(delta);
    else scroll.scrollTop += delta * (event.key.startsWith('Page') ? scroll.clientHeight * 0.9 : 64);
  }
});
async function receiveBooks() {
  const paths = await invoke<string[]>('take_opened_books');
  if (paths.length) await importBooks(paths);
}

async function init() {
  await mkdir('books', { ...dir, recursive: true });
  await win.onDragDropEvent(({ payload }) => {
    byId('drop').hidden = payload.type !== 'enter' && payload.type !== 'over';
    if (payload.type === 'drop') importBooks(payload.paths).catch(report);
  });
  await win.listen<string>('reader-menu', ({ payload }) => {
    if (payload === 'chameleon') return toggleChameleon();
    if (payload === 'appearance') return openBackgroundSettings();
    if (payload === 'import') return choose();
    if (payload === 'shelf') home();
  });
  await win.listen<string[]>('import-books', ({ payload }) => importBooks(payload).catch(report));
  await refresh();
  await win.listen('books-opened', () => receiveBooks().catch(report));
  await receiveBooks();
}
init().catch(report);

let idle = 0;
function showTools() {
  reader.classList.remove('quiet');
  clearTimeout(idle);
  idle = window.setTimeout(() => reader.classList.add('quiet'), 2600);
}
reader.addEventListener('pointermove', showTools);
reader.addEventListener('pointerdown', showTools);
reader.addEventListener('focusin', showTools);
