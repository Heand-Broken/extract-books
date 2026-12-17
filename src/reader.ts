/**
 * 注入到当前标签页的只读读取器。只读页面里已有的图书结构化数据原文与元信息，
 * 不 fetch、不上传、不改动页面 DOM。真正的解析在侧边栏侧完成。
 */

export interface PageData {
  ok: boolean;
  error?: string;
  jsonLd: string[];
  microdataHtml: string;
  og: Record<string, string>;
  domCandidates: string[];
  host: string;
  title: string;
  url: string;
  at: number;
}

const OG_KEYS = [
  'og:title', 'og:description', 'og:site_name', 'og:url',
  'books:author', 'books:isbn', 'books:publisher', 'books:release_date',
  'article:author',
];

const BOOK_ITEMTYPE = '[itemtype*="schema.org/Book"],[itemtype*="schema.org/EBook"],[itemtype*="schema.org/E Book"],[itemtype*="schema.org/AudioBook"]';

function collectDomCandidates(): string[] {
  const picked: string[] = [];
  for (const el of Array.from(document.querySelectorAll('[class*="book" i],[id*="book" i],[class*="isbn" i],[id*="isbn" i]'))) {
    const text = (el.textContent || '').trim();
    if (text.length < 10 || text.length > 20000) continue;
    const html = el.outerHTML.slice(0, 40000);
    if (html && /isbn|author|publisher|作者|出版社|ISBN/i.test(text + html)) picked.push(html);
    if (picked.length >= 10) break;
  }
  return picked;
}

function read(): PageData {
  const jsonLd: string[] = [];
  for (const s of Array.from(document.querySelectorAll<HTMLScriptElement>('script[type="application/ld+json"]'))) {
    const text = (s.textContent || '').trim();
    if (text) jsonLd.push(text.slice(0, 200000));
  }

  const og: Record<string, string> = {};
  for (const key of OG_KEYS) {
    const meta = document.querySelector<HTMLMetaElement>(`meta[property="${key}"], meta[name="${key}"]`);
    const v = meta?.getAttribute('content')?.trim();
    if (v) og[key] = v.slice(0, 2000);
  }

  let microdataHtml = '';
  const nodes = Array.from(document.querySelectorAll(BOOK_ITEMTYPE));
  if (nodes.length) microdataHtml = nodes.slice(0, 8).map((n) => n.outerHTML.slice(0, 40000)).join('\n');

  return {
    ok: true, jsonLd, microdataHtml, og,
    domCandidates: collectDomCandidates(),
    host: location.hostname, title: document.title, url: location.href, at: Date.now(),
  };
}

try {
  (window as unknown as { __EXTRACT_READER__: PageData }).__EXTRACT_READER__ = read();
} catch (err) {
  (window as unknown as { __EXTRACT_READER__: PageData }).__EXTRACT_READER__ = {
    ok: false, error: err instanceof Error ? err.message : String(err),
    jsonLd: [], microdataHtml: '', og: {}, domCandidates: [],
    host: location.hostname, title: document.title, url: location.href, at: Date.now(),
  };
}
