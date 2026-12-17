/** 书架的本地持久化。所有数据留在本机 chrome.storage.local。 */
import type { BookSpec } from './book-parser';

export interface BookEntry extends BookSpec {
  id: string;
  selected: boolean;
  note: string;
  addedAt: number;
}

export interface ListState {
  books: BookEntry[];
  updatedAt: number;
}

const KEY = 'books-list';
const EMPTY: ListState = { books: [], updatedAt: 0 };

export async function getList(): Promise<ListState> {
  const got = await chrome.storage.local.get(KEY);
  const raw = got[KEY] as ListState | undefined;
  if (!raw || !Array.isArray(raw.books)) return { ...EMPTY, books: [] };
  return raw;
}

export async function saveList(state: ListState): Promise<void> {
  await chrome.storage.local.set({ [KEY]: { ...state, updatedAt: Date.now() } });
}

function makeId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function identity(b: BookSpec): string {
  const isbn = b.isbn.replace(/[-\s]/g, '');
  if (isbn) return `isbn:${isbn}`;
  return `url:${b.url.replace(/[?#].*$/, '')}|${b.title.toLowerCase()}`;
}

export async function addBooks(specs: BookSpec[]): Promise<{ state: ListState; added: number }> {
  const cur = await getList();
  const keys = new Set(cur.books.map(identity));
  const next = [...cur.books];
  let added = 0;
  for (const s of specs) {
    const k = identity(s);
    if (keys.has(k)) continue;
    keys.add(k);
    next.push({ ...s, id: makeId(), selected: true, note: '', addedAt: Date.now() });
    added++;
  }
  const state: ListState = { books: next, updatedAt: Date.now() };
  if (added) await saveList(state);
  return { state, added };
}

export async function setSelected(id: string, selected: boolean): Promise<ListState> {
  const cur = await getList();
  const next = { ...cur, books: cur.books.map((x) => (x.id === id ? { ...x, selected } : x)) };
  await saveList(next);
  return next;
}

export async function setAllSelected(selected: boolean): Promise<ListState> {
  const cur = await getList();
  const next = { ...cur, books: cur.books.map((x) => ({ ...x, selected })) };
  await saveList(next);
  return next;
}

export async function updateBook(id: string, patch: Partial<BookSpec> & { note?: string }): Promise<ListState> {
  const cur = await getList();
  const next = { ...cur, books: cur.books.map((x) => (x.id === id ? { ...x, ...patch } : x)) };
  await saveList(next);
  return next;
}

export async function removeBook(id: string): Promise<ListState> {
  const cur = await getList();
  const next = { ...cur, books: cur.books.filter((x) => x.id !== id) };
  await saveList(next);
  return next;
}

export async function clearList(): Promise<void> {
  await saveList({ books: [], updatedAt: 0 });
}
