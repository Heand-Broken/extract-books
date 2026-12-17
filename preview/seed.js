(function () {
  const q = new URLSearchParams(location.search);
  const theme = q.get('theme') || 'light';
  const lang = q.get('lang') || 'en';
  const view = q.get('view') || 'list';

  chrome.storage.local.set({ settings: {
    theme, showAds: q.get('ads') !== '0', locale: lang, manualEntry: true,
  }});

  const bookA = {
    '@context': 'https://schema.org', '@type': 'Book',
    name: 'Thinking, Fast and Slow',
    author: { '@type': 'Person', name: 'Daniel Kahneman' },
    isbn: '978-0-374-27563-1',
    publisher: 'Farrar, Straus and Giroux',
    datePublished: '2011-10-25', inLanguage: 'en', numberOfPages: '499',
    genre: 'Psychology', url: 'https://books.example.com/thinking-fast-slow',
  };
  const bookB = {
    '@context': 'https://schema.org', '@type': 'Book',
    name: 'Designing Data-Intensive Applications',
    author: [{ '@type': 'Person', name: 'Martin Kleppmann' }],
    isbn: '9781449373320', publisher: "O'Reilly Media",
    datePublished: '2017', inLanguage: 'en', numberOfPages: '590',
    genre: 'Computer Science', url: 'https://books.example.org/ddia',
  };
  const bookC = {
    '@context': 'https://schema.org', '@type': 'Book',
    name: '本地优先软件设计',
    author: 'Alice Chen', isbn: '978-7-111-65000-1',
    publisher: '机械工业出版社', datePublished: '2020-06',
    inLanguage: 'zh-CN', numberOfPages: '320', genre: '软件工程',
    url: 'https://books.example.net/local-first',
  };
  const pages = [
    { host: 'books.example.com', title: bookA.name, url: bookA.url, jsonLd: [JSON.stringify(bookA)] },
    { host: 'books.example.org', title: bookB.name, url: bookB.url, jsonLd: [JSON.stringify(bookB)] },
    { host: 'books.example.net', title: bookC.name, url: bookC.url, jsonLd: [JSON.stringify(bookC)] },
    {
      host: 'catalog.example.edu', title: 'The Pragmatic Programmer', url: 'https://catalog.example.edu/pragmatic',
      jsonLd: [], og: {
        'og:title': 'The Pragmatic Programmer', 'books:author': 'Andrew Hunt, David Thomas',
        'books:isbn': '978-0201616224', 'books:publisher': 'Addison-Wesley',
        'books:release_date': '1999', 'og:url': 'https://catalog.example.edu/pragmatic',
      },
    },
  ];
  let idx = 0;
  window.__MOCK_READ__ = () => {
    const p = pages[idx % pages.length];
    idx++;
    return {
      ok: true, jsonLd: p.jsonLd || [], microdataHtml: '', og: p.og || {},
      domCandidates: [], host: p.host, title: p.title, url: p.url, at: Date.now(),
    };
  };

  const waitFor = (fn, cb, tries = 100) => {
    let n = 0;
    const timer = setInterval(() => {
      const hit = fn();
      if (hit) { clearInterval(timer); cb(hit); }
      else if (++n > tries) { clearInterval(timer); document.body.dataset.ready = 'timeout'; }
    }, 100);
  };

  waitFor(() => document.querySelector('.tab[data-view]'), () => {
    document.documentElement.dataset.theme = theme;
    if (view === 'settings') {
      document.querySelector('.tab[data-view="settings"]').click();
      document.body.dataset.ready = '1';
      return;
    }
    if (view === 'export') {
      const clickAndAdd = () => {
        document.querySelector('#read-btn').click();
        waitFor(() => document.querySelector('[data-act="add"]'), () => document.querySelector('[data-act="add"]').click(), 30);
      };
      clickAndAdd();
      waitFor(() => document.querySelectorAll('.job-row').length >= 1, () => {
        clickAndAdd();
        waitFor(() => document.querySelectorAll('.job-row').length >= 2, () => {
          document.querySelector('[data-act="select-all"]').click();
          waitFor(() => document.querySelector('[data-act="export"]:not([disabled])'), () => {
            document.querySelector('[data-act="export"]').click();
            waitFor(() => document.querySelector('.compare-table'), () => { document.body.dataset.ready = '1'; }, 30);
          }, 30);
        }, 30);
      }, 30);
      return;
    }
    const seedAll = () => {
      document.querySelector('#read-btn').click();
      waitFor(() => document.querySelector('[data-act="add"]'), () => document.querySelector('[data-act="add"]').click(), 30);
    };
    seedAll();
    waitFor(() => document.querySelectorAll('.job-row').length >= 1, () => {
      seedAll();
      waitFor(() => document.querySelectorAll('.job-row').length >= 2, () => {
        seedAll();
        waitFor(() => document.querySelectorAll('.job-row').length >= 3, () => {
          seedAll();
          waitFor(() => document.querySelectorAll('.job-row').length >= 4, () => {
            document.body.dataset.ready = '1';
          }, 30);
        }, 30);
      }, 30);
    }, 30);
  });
})();
