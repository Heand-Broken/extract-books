import type { AppCtx } from '../app';
import { esc } from '../app';
import type { PageData } from '../reader';
import { parseBooks, type BookSpec } from '../lib/book-parser';
import {
  getList, addBooks, setSelected, setAllSelected, updateBook, removeBook, clearList,
  type BookEntry, type ListState,
} from '../lib/store';
import { toCsv, toMarkdown, toBibtex } from '../lib/exporter';
import { pickAd, dismissAd, trackImpression, trackClick, type AdCreative } from '../lib/ads';

type View = 'list' | 'export';

interface State {
  captured: BookSpec[];
  capturedHost: string;
  showDetails: boolean;
  capturing: boolean;
  error: string;
  list: ListState;
  view: View;
}

const state: State = {
  captured: [], capturedHost: '', showDetails: false, capturing: false, error: '',
  list: { books: [], updatedAt: 0 }, view: 'list',
};

async function readPage(): Promise<{ data: PageData | null; error: string }> {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab?.id || !tab.url || !/^https?:\/\//.test(tab.url)) return { data: null, error: 'need-tab' };
  const g = globalThis as unknown as { __MOCK_READ__?: () => unknown };
  if (g.__MOCK_READ__) return { data: g.__MOCK_READ__() as PageData, error: '' };
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['reader.js'] });
    const result = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => (window as unknown as { __EXTRACT_READER__?: unknown }).__EXTRACT_READER__,
    });
    const data = result?.[0]?.result as PageData | undefined;
    if (!data?.ok) return { data: null, error: data?.error || 'read-failed' };
    return { data, error: '' };
  } catch (err) {
    return { data: null, error: err instanceof Error ? err.message : String(err) };
  }
}

function sourceLabel(src: BookSpec['source'], t: AppCtx['t']): string {
  if (src === 'jsonld' || src === 'microdata') return t('jobs.source.jsonld');
  if (src === 'og') return t('jobs.source.og');
  if (src === 'dom') return t('jobs.source.dom');
  return t('jobs.source.manual');
}

function adHtml(ad: AdCreative | null, t: AppCtx['t']): string {
  if (!ad) return '';
  return `<div class="ad-card" data-ad-id="${esc(ad.id)}">
    <button class="ad-close" type="button" data-act="ad-dismiss" title="×">×</button>
    <div class="ad-sponsor">${esc(ad.sponsor)} · ${esc(t('ad.pro.title'))}</div>
    <div class="ad-body">${esc(t('ad.pro.body'))}</div>
    <a class="ad-cta" href="${esc(ad.url)}" target="_blank" rel="noopener">${esc(t('ad.pro.cta'))} →</a>
  </div>`;
}

function capturedCardHtml(ctx: AppCtx): string {
  const t = ctx.t;
  if (!state.captured.length) return '';
  const cards = state.captured.map((b, i) => {
    const rows = [
      ['jobs.field.company', b.authors],
      ['jobs.field.location', b.isbn],
      ['jobs.field.salary', b.publisher],
      ['jobs.field.type', b.published],
    ].map(([k, v]) => `<div class="job-fact"><span class="job-fact-k">${esc(t(k as Parameters<typeof t>[0]))}</span><span class="job-fact-v">${esc(v || t('jobs.field.unknown'))}</span></div>`).join('');
    const detail = state.showDetails ? `<div class="job-desc">${esc([b.language && `Language: ${b.language}`, b.pages && `Pages: ${b.pages}`, b.genre && `Genre: ${b.genre}`, b.url].filter(Boolean).join('\n'))}</div>` : '';
    return `<div class="job-card">
      <div class="job-head"><div class="job-title">${esc(b.title)}</div><div class="job-meta">${esc(state.capturedHost)} · ${esc(sourceLabel(b.source, t))}</div></div>
      <div class="job-facts">${rows}</div>${detail}<span class="capture-index">#${i + 1}</span>
    </div>`;
  }).join('');
  return `<div class="job-card found-head"><div class="job-title">${esc(t('jobs.foundHead'))} · ${state.captured.length}</div>${cards}</div>
    <button class="add-btn" type="button" data-act="add">${esc(t('jobs.addToList'))}</button>`;
}

function bookRowHtml(b: BookEntry, ctx: AppCtx): string {
  const t = ctx.t;
  return `<div class="job-row ${b.selected ? 'is-selected' : ''}" data-id="${esc(b.id)}">
    <button class="g-check" type="button" data-act="check" title="${esc(t('list.selectAll'))}">${b.selected ? '✓' : ''}</button>
    <div class="job-row-body">
      <div class="job-row-title">${esc(b.title)}</div>
      <div class="job-row-sub">${esc([b.authors, b.isbn, b.publisher].filter(Boolean).join(' · ') || t('jobs.field.unknown'))}</div>
    </div>
    <button class="job-edit" type="button" data-act="edit" title="${esc(t('list.edit'))}">✎</button>
    <button class="g-remove" type="button" data-act="remove" title="${esc(t('list.remove'))}">×</button>
  </div>`;
}

function editRowHtml(b: BookEntry, ctx: AppCtx): string {
  const t = ctx.t;
  const fields = ['title', 'authors', 'isbn', 'publisher', 'published', 'language', 'pages', 'genre', 'note'] as const;
  const labels: Record<string, string> = {
    title: t('jobs.field.title'), authors: t('jobs.field.company'), isbn: t('jobs.field.location'),
    publisher: t('jobs.field.salary'), published: t('jobs.field.type'), language: 'Language',
    pages: 'Pages', genre: 'Genre', note: t('list.edit'),
  };
  return `<div class="job-row is-editing" data-id="${esc(b.id)}">
    <div class="edit-grid">
      ${fields.map((f) => `<label class="edit-field"><span>${esc(labels[f])}</span><input type="text" data-field="${f}" value="${esc(b[f])}" /></label>`).join('')}
    </div>
    <div class="edit-actions">
      <button class="primary-btn" type="button" data-act="save">${esc(t('list.save'))}</button>
      <button class="ghost-btn" type="button" data-act="cancel">${esc(t('list.cancel'))}</button>
    </div>
  </div>`;
}

let editingId: string | null = null;

function listBodyHtml(ctx: AppCtx): string {
  const t = ctx.t;
  const selected = state.list.books.filter((x) => x.selected);
  if (!state.list.books.length) {
    return `<div class="idle"><div class="idle-title">${esc(t('list.empty'))}</div><div class="idle-hint">${esc(t('list.emptyHint'))}</div></div>`;
  }
  const rows = state.list.books.map((b) => (editingId === b.id ? editRowHtml(b, ctx) : bookRowHtml(b, ctx))).join('');
  return `<div class="list-head"><div class="list-title">${esc(t('list.title'))}</div><div class="list-sub">${esc(t('list.fromJobs', { n: state.list.books.length }))}</div></div>
    <div class="job-list">${rows}</div>
    <div class="list-actions">
      <div class="action-row">
        <button class="ghost-btn" type="button" data-act="select-all">${esc(t('list.selectAll'))}</button>
        <button class="ghost-btn" type="button" data-act="deselect-all">${esc(t('list.deselectAll'))}</button>
        <button class="ghost-btn danger" type="button" data-act="clear">${esc(t('list.clear'))}</button>
      </div>
      <div class="action-row"><button class="primary-btn" type="button" data-act="export" ${selected.length < 1 ? 'disabled' : ''}>${esc(t('list.compare', { n: selected.length }))}</button></div>
      ${ctx.settings.manualEntry ? `<div class="manual-row"><input id="manual-input" type="text" placeholder="${esc(t('list.manualPlaceholder'))}" /><button class="ghost-btn" type="button" data-act="manual-add">${esc(t('list.manualAdd'))}</button></div>` : ''}
    </div>`;
}

function exportBodyHtml(ctx: AppCtx): string {
  const t = ctx.t;
  const selected = state.list.books.filter((x) => x.selected);
  const rows = selected.map((b, i) => `<div class="job-card export-card">
      <div class="job-head"><div class="job-title">${i + 1}. ${esc(b.title)}</div><div class="job-meta">${esc(sourceLabel(b.source, t))}</div></div>
      <div class="job-facts">
        <div class="job-fact"><span class="job-fact-k">${esc(t('jobs.field.company'))}</span><span class="job-fact-v">${esc(b.authors || t('jobs.field.unknown'))}</span></div>
        <div class="job-fact"><span class="job-fact-k">${esc(t('jobs.field.location'))}</span><span class="job-fact-v">${esc(b.isbn || t('jobs.field.unknown'))}</span></div>
        <div class="job-fact"><span class="job-fact-k">${esc(t('jobs.field.salary'))}</span><span class="job-fact-v">${esc(b.publisher || t('jobs.field.unknown'))}</span></div>
        <div class="job-fact"><span class="job-fact-k">${esc(t('jobs.field.type'))}</span><span class="job-fact-v">${esc(b.published || t('jobs.field.unknown'))}</span></div>
        <div class="job-fact"><span class="job-fact-k">${esc(t('jobs.field.date'))}</span><span class="job-fact-v">${esc(b.url || t('jobs.field.unknown'))}</span></div>
      </div>
    </div>`).join('');
  return `<div class="list-head"><div class="list-title">${esc(t('list.title'))}</div><div class="list-sub">${esc(t('list.fromJobs', { n: selected.length }))}</div></div>
    <div class="export-preview">${rows}</div>
    <div class="list-actions">
      <div class="action-row"><button class="ghost-btn" type="button" data-act="back">← ${esc(t('nav.list'))}</button></div>
      <div class="action-row">
        <button class="primary-btn" type="button" data-act="copy">${esc(t('list.copy'))}</button>
        <button class="ghost-btn" type="button" data-act="download-bibtex">${esc(t('list.downloadBibtex'))}</button>
        <button class="ghost-btn" type="button" data-act="download-csv">${esc(t('list.downloadCsv'))}</button>
        <button class="ghost-btn" type="button" data-act="download-md">${esc(t('list.downloadMd'))}</button>
        <button class="ghost-btn" type="button" data-act="print">${esc(t('list.print'))}</button>
      </div>
    </div>`;
}

function selectedBooks(): BookEntry[] { return state.list.books.filter((x) => x.selected); }

async function download(text: string, mime: string, filename: string): Promise<void> {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  await chrome.downloads.download({ url, filename, conflictAction: 'uniquify' });
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function mountList(root: HTMLElement, ctx: AppCtx): Promise<void> {
  const t = ctx.t;
  state.list = await getList();
  state.view = 'list';
  editingId = null;
  root.innerHTML = `
    <div class="grocery-toolbar">
      <button class="scan-btn" id="read-btn" type="button">${esc(t('jobs.capture'))}</button>
      <div class="tool-badges"><span class="tool-badge">${esc(t('jobs.badge.structured'))}</span><span class="tool-badge">${esc(t('jobs.badge.local'))}</span></div>
    </div>
    <div class="grocery-scroll" id="grocery-scroll"><div id="job-slot"></div><div id="list-slot"></div><div id="ad-slot"></div></div>`;

  const jobSlot = root.querySelector<HTMLElement>('#job-slot')!;
  const listSlot = root.querySelector<HTMLElement>('#list-slot')!;
  const adSlot = root.querySelector<HTMLElement>('#ad-slot')!;
  const readBtn = root.querySelector<HTMLButtonElement>('#read-btn')!;
  const scroll = root.querySelector<HTMLElement>('#grocery-scroll')!;

  function renderCaptured() { jobSlot.innerHTML = state.captured.length ? capturedCardHtml(ctx) : ''; }
  function renderList() {
    listSlot.innerHTML = state.view === 'export' ? exportBodyHtml(ctx) : listBodyHtml(ctx);
    readBtn.style.display = state.view === 'export' ? 'none' : '';
  }
  function noBookHtml() {
    return `<div class="no-job"><div class="idle-title">${esc(t('jobs.noJob'))}</div><div class="idle-hint">${esc(t('jobs.noJobHint'))}</div></div>`;
  }

  async function loadAd() {
    const ad = await pickAd('list-footer', ctx.settings.showAds);
    adSlot.innerHTML = adHtml(ad, t);
    if (ad) trackImpression(ad.id).catch(() => {});
  }
  await loadAd();
  renderCaptured();
  renderList();

  readBtn.addEventListener('click', async () => {
    if (state.capturing) return;
    state.capturing = true;
    readBtn.disabled = true;
    readBtn.textContent = t('jobs.capturing');
    const { data, error } = await readPage();
    readBtn.disabled = false;
    readBtn.textContent = t('jobs.recapture');
    state.capturing = false;
    if (!data) { state.error = error; state.captured = []; jobSlot.innerHTML = noBookHtml(); return; }
    const books = parseBooks(data.jsonLd, data.microdataHtml, data.og, data.domCandidates, data.title, data.url);
    state.capturedHost = data.host;
    if (!books.length) { state.captured = []; jobSlot.innerHTML = noBookHtml(); return; }
    state.captured = books;
    state.showDetails = false;
    renderCaptured();
    scroll.scrollTop = 0;
  });

  scroll.addEventListener('click', async (e) => {
    const target = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (!target) return;
    const act = target.dataset.act;
    if (act === 'add') {
      const { state: next, added } = await addBooks(state.captured);
      state.list = next; renderList(); renderCaptured();
      ctx.toast(t(added ? 'jobs.added' : 'list.dupHint')); return;
    }
    if (act === 'check') {
      const id = target.closest<HTMLElement>('[data-id]')?.dataset.id;
      const b = state.list.books.find((x) => x.id === id);
      if (!id || !b) return;
      state.list = await setSelected(id, !b.selected); renderList(); return;
    }
    if (act === 'select-all' || act === 'deselect-all') { state.list = await setAllSelected(act === 'select-all'); renderList(); return; }
    if (act === 'remove') {
      const id = target.closest<HTMLElement>('[data-id]')?.dataset.id;
      if (!id) return; state.list = await removeBook(id); renderList(); return;
    }
    if (act === 'edit') { editingId = target.closest<HTMLElement>('[data-id]')?.dataset.id || null; renderList(); return; }
    if (act === 'cancel') { editingId = null; renderList(); return; }
    if (act === 'save') {
      const row = target.closest<HTMLElement>('[data-id]');
      const id = row?.dataset.id; if (!id) return;
      const patch: Record<string, string> = {};
      row?.querySelectorAll<HTMLInputElement>('input[data-field]').forEach((inp) => { patch[inp.dataset.field || ''] = inp.value; });
      state.list = await updateBook(id, patch as Parameters<typeof updateBook>[1]); editingId = null; renderList(); return;
    }
    if (act === 'clear') {
      if (!window.confirm(t('list.clearConfirm'))) return;
      await clearList(); state.list = { books: [], updatedAt: 0 }; editingId = null; renderList(); return;
    }
    if (act === 'manual-add') {
      const input = root.querySelector<HTMLInputElement>('#manual-input');
      const raw = input?.value.trim() || ''; if (!raw) return;
      const parts = raw.split(/\s*[—–|｜]\s*/).map((s) => s.trim()).filter(Boolean);
      const manual: BookSpec = {
        title: parts[0] || raw, authors: parts[1] || '', isbn: parts[2] || '', publisher: '',
        published: '', language: '', pages: '', genre: '', url: '', source: 'manual',
      };
      const { state: next, added } = await addBooks([manual]);
      state.list = next; input!.value = ''; renderList(); ctx.toast(t(added ? 'jobs.added' : 'list.dupHint')); return;
    }
    if (act === 'export') {
      if (!selectedBooks().length) { ctx.toast(t('list.compareEmpty')); return; }
      state.view = 'export'; renderList(); scroll.scrollTop = 0; return;
    }
    if (act === 'back') { state.view = 'list'; renderList(); return; }
    if (act === 'copy') {
      const text = toMarkdown(selectedBooks(), ctx.lang);
      try { await navigator.clipboard.writeText(text); }
      catch {
        const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta);
        ta.select(); document.execCommand('copy'); ta.remove();
      }
      ctx.toast(t('list.copied')); return;
    }
    if (act === 'download-bibtex' || act === 'download-csv' || act === 'download-md') {
      const items = selectedBooks();
      const isBib = act === 'download-bibtex'; const isCsv = act === 'download-csv';
      const text = isBib ? toBibtex(items) : isCsv ? toCsv(items) : toMarkdown(items, ctx.lang);
      const mime = isBib ? 'application/x-bibtex' : 'text/plain';
      const ext = isBib ? 'bib' : isCsv ? 'csv' : 'md';
      await download(text, mime, `Extract Books/books.${ext}`);
      ctx.toast(t('list.downloaded')); return;
    }
    if (act === 'print') {
      const text = toMarkdown(selectedBooks(), ctx.lang).replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const w = window.open('', '_blank');
      if (w) { w.document.write(`<html><head><title>${esc(t('list.title'))}</title></head><body><pre style="font:14px/1.6 system-ui;white-space:pre-wrap">${text}</pre></body></html>`); w.document.close(); w.print(); }
      return;
    }
    if (act === 'ad-dismiss') {
      const card = target.closest<HTMLElement>('[data-ad-id]');
      if (card?.dataset.adId) {
        await dismissAd(card.dataset.adId); card.remove();
        const ad = await pickAd('list-footer', ctx.settings.showAds);
        if (ad) trackClick(ad.id).catch(() => {});
      }
      return;
    }
    if (act === 'ad-cta') {
      const card = target.closest<HTMLElement>('[data-ad-id]');
      if (card?.dataset.adId) trackClick(card.dataset.adId).catch(() => {});
    }
  });
  (ctx as unknown as { _rerun?: () => void })._rerun = () => { renderList(); };
}
