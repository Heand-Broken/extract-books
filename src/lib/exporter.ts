/** 图书导出：CSV / Markdown / BibTeX。零依赖、纯函数。 */
import type { BookEntry } from './store';

function csvCell(v: string): string {
  if (/[",\n\r]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}

function bibtexKey(b: BookEntry, i: number): string {
  const author = (b.authors.split(/[,，]/)[0] || '').trim().split(/\s+/).pop() || 'book';
  const year = (b.published.match(/\d{4}/) || [])[0] || 'nd';
  const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 18) || 'book';
  return `${clean(author)}${year}${i}`;
}

export function toCsv(items: BookEntry[]): string {
  const header = ['Title', 'Authors', 'ISBN', 'Publisher', 'Published', 'Language', 'Pages', 'Genre', 'URL', 'Source'];
  const body = items.map((b) => [b.title, b.authors, b.isbn, b.publisher, b.published, b.language, b.pages, b.genre, b.url, b.source]);
  return [header, ...body].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export function toMarkdown(items: BookEntry[], lang: 'zh' | 'en'): string {
  const out: string[] = [lang === 'zh' ? '# 拾书书架' : '# Extract Books', ''];
  for (const b of items) {
    out.push(`## ${b.title}`);
    const fields: [string, string][] = [
      [lang === 'zh' ? '作者' : 'Authors', b.authors],
      ['ISBN', b.isbn],
      [lang === 'zh' ? '出版社' : 'Publisher', b.publisher],
      [lang === 'zh' ? '出版日期' : 'Published', b.published],
      [lang === 'zh' ? '语言' : 'Language', b.language],
      [lang === 'zh' ? '页数' : 'Pages', b.pages],
      [lang === 'zh' ? '分类' : 'Genre', b.genre],
      [lang === 'zh' ? '来源' : 'Source', `${b.source}${b.url ? ` · ${b.url}` : ''}`],
    ].filter(([, v]) => v) as [string, string][];
    for (const [k, v] of fields) out.push(`- ${k}: ${v}`);
    out.push('');
  }
  return out.join('\n') + '\n';
}

export function toBibtex(items: BookEntry[]): string {
  return items.map((b, i) => {
    const lines = [`@book{${bibtexKey(b, i)},`];
    lines.push(`  title = {${b.title}},`);
    if (b.authors) lines.push(`  author = {${b.authors.replace(/[,，]/g, ' and ')}},`);
    if (b.publisher) lines.push(`  publisher = {${b.publisher}},`);
    if (b.published) lines.push(`  year = {${(b.published.match(/\d{4}/) || [])[0] || b.published}},`);
    if (b.isbn) lines.push(`  isbn = {${b.isbn}},`);
    if (b.language) lines.push(`  language = {${b.language}},`);
    if (b.url) lines.push(`  url = {${b.url}},`);
    lines.push('}');
    return lines.join('\n');
  }).join('\n\n') + '\n';
}
