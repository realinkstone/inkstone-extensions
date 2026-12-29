const SITES = ['https://comix.li', 'https://comix.st', 'https://comix.ws'];
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const MAX_CHAPTER_PAGES = 120;
const CHAPTER_WALK_BUDGET_MS = 90000;
const PAGES_TTL_MS = 30 * 60 * 1000;

function extractInitialData(html) {
  const match = /<script[^>]*id="initial-data"[^>]*>([\s\S]*?)<\/script>/.exec(html);
  if (!match) throw new Error('Comix: no initial-data in page');
  return JSON.parse(match[1]);
}

function findQueryValue(initialData, ...needles) {
  const queries = (initialData && initialData.queries) || {};
  const key = Object.keys(queries).find((k) => needles.every((n) => k.includes(n)));
  return key ? queries[key] : undefined;
}

function itemsOf(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  if (Array.isArray(value.items)) return value.items;
  return [];
}

function mapStatus(status) {
  switch (String(status || '').toLowerCase()) {
    case 'releasing':
      return 'ONGOING';
    case 'on_hiatus':
      return 'HIATUS';
    case 'finished':
      return 'COMPLETED';
    case 'discontinued':
    case 'cancelled':
      return 'CANCELLED';
    default:
      return 'UNKNOWN';
  }
}

function ageRatingFor(contentRating) {
  switch (String(contentRating || '').toLowerCase()) {
    case 'safe':
      return 0;
    case 'suggestive':
      return 16;
    case 'erotica':
    case 'pornographic':
      return 18;
    default:
      return undefined;
  }
}

function names(terms) {
  return (Array.isArray(terms) ? terms : []).map((t) => t && t.title).filter(Boolean);
}

function relativeTime(text) {
  const m = /(\d+)\s*(s|sec|m|min|h|hr|d|w|mo|y|yr)\b/i.exec(String(text || ''));
  if (!m) return undefined;
  const unit = { s: 1, sec: 1, m: 60, min: 60, h: 3600, hr: 3600, d: 86400, w: 604800, mo: 2592000, y: 31536000, yr: 31536000 }[
    m[2].toLowerCase()
  ];
  return Date.now() - Number(m[1]) * unit * 1000;
}

const PREAMBLE = `
  var __cachedClient = null;
  function __findQueryClient() {
    if (!__cachedClient) __cachedClient = __scanForQueryClient();
    return __cachedClient;
  }

  function __scanForQueryClient() {
    var el = document.getElementById('app-root') || document.body && document.body.firstElementChild;
    if (!el) return null;
    var key = null, keys = Object.keys(el);
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].indexOf('__reactContainer$') === 0 || keys[i].indexOf('__reactFiber$') === 0) { key = keys[i]; break; }
    }
    if (!key) return null;
    var node = el[key], steps = 0;
    while (node && steps < 40000) {
      steps++;
      var props = node.memoizedProps;
      if (props && typeof props === 'object') {
        var pk = Object.keys(props);
        for (var j = 0; j < pk.length; j++) {
          var v = props[pk[j]];
          if (v && typeof v === 'object' && typeof v.getQueryCache === 'function') return v;
        }
      }
      var st = node.memoizedState;
      if (st && st.memoizedState && typeof st.memoizedState.getQueryCache === 'function') return st.memoizedState;
      if (node.child) { node = node.child; continue; }
      while (node && !node.sibling) node = node.return;
      node = node ? node.sibling : null;
    }
    return null;
  }

  /** Every settled cache entry whose serialised key contains all of needles. */
  function __matchingEntries(needles) {
    var qc = __findQueryClient();
    if (!qc) return [];
    return qc.getQueryCache().getAll().filter(function (q) {
      var key = JSON.stringify(q.queryKey);
      for (var i = 0; i < needles.length; i++) if (key.indexOf(needles[i]) === -1) return false;
      return q.state && q.state.data;
    }).map(function (q) { return { key: q.queryKey, data: q.state.data }; });
  }

  /** The list inside a response, whatever its property is called. */
  function __itemsOf(data) {
    if (!data || typeof data !== 'object') return null;
    if (Array.isArray(data)) return data;
    if (Array.isArray(data.items)) return data.items;
    var keys = Object.keys(data);
    for (var i = 0; i < keys.length; i++) {
      var v = data[keys[i]];
      if (Array.isArray(v) && (v.length === 0 || (v[0] && typeof v[0] === 'object'))) return v;
    }
    return null;
  }

  /** The paging object next to the list: a plain meta, else the first object
   *  property that is not the list. */
  function __metaOf(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    if (data.meta && typeof data.meta === 'object') return data.meta;
    var keys = Object.keys(data);
    for (var i = 0; i < keys.length; i++) {
      var v = data[keys[i]];
      if (v && typeof v === 'object' && !Array.isArray(v)) return v;
    }
    return null;
  }

  /** The total the site reports: the largest number in the paging object (it
   *  also holds the page, the page size and the last page, all smaller). */
  function __totalOf(data) {
    var meta = __metaOf(data);
    if (!meta) return 0;
    var total = 0;
    Object.keys(meta).forEach(function (k) {
      if (typeof meta[k] === 'number' && meta[k] > total) total = meta[k];
    });
    return total;
  }

  /** Whether a page after this one exists. seenCount is how many items the
   *  walk holds including this page and perPage the size of a full page (the
   *  query key says it: {page, limit}). A short page is the last one; after a
   *  full page the total decides, and the largest number in the paging object
   *  is the total then (it is at least the page size and the last page). */
  function __hasMore(data, seenCount, perPage) {
    var meta = __metaOf(data);
    if (meta && typeof meta.hasNext === 'boolean') return meta.hasNext;
    var items = __itemsOf(data) || [];
    if (items.length === 0 || items.length < perPage) return false;
    var total = __totalOf(data);
    return total > 0 ? seenCount < total : true;
  }

  /** The pages of a chapter, whatever the names: an object holding an https
   *  URL. The old shapes (a plain array, or { baseUrl, items }) still work. */
  function __pagesOf(d) {
    var pages = [];
    var raw = d && d.pages;
    if (raw && !Array.isArray(raw) && raw.items) {
      var prefix = raw.baseUrl || '';
      for (var j = 0; j < raw.items.length; j++) {
        var it = raw.items[j];
        pages.push({ url: prefix + it.url, scramble: it.s === 1 || it.scramble === true });
      }
      return pages;
    }
    var list = Array.isArray(raw) ? raw : null;
    if (!list) {
      var keys = Object.keys(d || {});
      for (var k = 0; k < keys.length && !list; k++) {
        var v = d[keys[k]];
        if (Array.isArray(v) && v.length && v[0] && typeof v[0] === 'object') {
          var ok = false;
          var vals = Object.keys(v[0]);
          for (var m = 0; m < vals.length; m++) {
            if (typeof v[0][vals[m]] === 'string' && /^https?:\\/\\//.test(v[0][vals[m]])) ok = true;
          }
          if (ok) list = v;
        }
      }
    }
    if (!list) return pages;
    for (var n = 0; n < list.length; n++) {
      var p = list[n];
      if (!p || typeof p !== 'object') continue;
      var url = p.url;
      if (typeof url !== 'string') {
        var pk = Object.keys(p);
        url = null;
        for (var q = 0; q < pk.length; q++) {
          if (typeof p[pk[q]] === 'string' && /^https?:\\/\\//.test(p[pk[q]])) { url = p[pk[q]]; break; }
        }
      }
      if (url) pages.push({ url: url, scramble: p.s === 1 || p.scramble === true });
    }
    return pages;
  }

  /** Reports as soon as pick() returns something. pick() sees every matching
   *  cache entry and decides whether it has enough yet, which is how the
   *  chapter walk below accumulates pages across several refetches.
   *
   *  Nothing here waits on a timer for its pace. In a web view nobody is looking
   *  at (the app's runs off screen, and a browser tab without focus does the
   *  same) setTimeout is held back to about a second, and the chapter walk makes
   *  one step per wake-up: 25 pages took 27 seconds on timers and 6.4 seconds
   *  when the wake-ups are MessageChannel messages (a message is not throttled),
   *  in the same tab, against the same site, a minute apart. So the poll is
   *  woken by events: react-query publishes a cache event the moment it commits
   *  a decrypted response, a MutationObserver reports the page changing while
   *  it hydrates, and each wake-up is a message. The 200 ms timer stays only as
   *  a backstop for an event nothing announced. */
  function __pollFor(needles, timeoutMs, pick) {
    var deadline = Date.now() + timeoutMs;
    var done = false;
    var unsubscribe = null;
    var subscribed = false;
    var timer = null;
    var observer = null;
    var queued = false;
    var channel = new MessageChannel();

    function stop() {
      done = true;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      if (observer) {
        try {
          observer.disconnect();
        } catch (e) {}
        observer = null;
      }
      if (unsubscribe) {
        try {
          unsubscribe();
        } catch (e) {}
        unsubscribe = null;
      }
      try {
        channel.port1.close();
      } catch (e) {}
    }

    /** Runs attempt() on the next message: soon, and never inside the
     *  notification that asked for it (the chapter walk's pick() calls
     *  history.pushState, which is not safe to start from inside react-query's
     *  own cache update). Wake-ups that arrive while one is queued are one. */
    function soon() {
      if (done || queued) return;
      queued = true;
      channel.port2.postMessage(0);
    }

    channel.port1.onmessage = function () {
      queued = false;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      attempt();
    };

    function arm(delay) {
      if (done || timer !== null) return;
      timer = setTimeout(function () {
        timer = null;
        attempt();
      }, delay);
    }

    function attempt() {
      if (done) return;
      var result;
      try {
        result = pick(__matchingEntries(needles));
      } catch (e) {
        stop();
        return __reportError('oracle failed: ' + (e && e.message ? e.message : String(e)));
      }
      if (result !== undefined && result !== null) {
        stop();
        return __reportResult(result);
      }
      if (Date.now() > deadline) {
        stop();
        return __reportError('oracle timed out waiting for ' + needles.join('+'));
      }
      if (!subscribed) {
        // Swallowed, not reported: failing to subscribe costs only the
        // acceleration, and this runs where an escaping throw would strand the
        // oracle with no result at all.
        try {
          var cache = __findQueryClient();
          cache = cache && cache.getQueryCache();
          if (cache && typeof cache.subscribe === 'function') {
            subscribed = true;
            unsubscribe = cache.subscribe(soon);
          }
        } catch (e) {}
      }
      arm(200);
    }

    try {
      observer = new MutationObserver(soon);
      observer.observe(document, { childList: true, subtree: true });
    } catch (e) {}

    attempt();
  }
`;

const POLL = `
  function __run(timeoutMs, fn) {
    var deadline = Date.now() + timeoutMs, done = false, queued = false, timer = null, observer = null;
    var channel = new MessageChannel();
    function stop() {
      done = true;
      if (timer !== null) { clearTimeout(timer); timer = null; }
      if (observer) { try { observer.disconnect(); } catch (e) {} observer = null; }
      try { channel.port1.close(); } catch (e) {}
    }
    function soon() { if (done || queued) return; queued = true; channel.port2.postMessage(0); }
    function attempt() {
      if (done) return;
      var out;
      try { out = fn(); } catch (e) { stop(); return __reportError('script failed: ' + (e && e.message ? e.message : String(e))); }
      if (out !== undefined && out !== null) { stop(); return __reportResult(out); }
      if (Date.now() > deadline) { stop(); return __reportError('timed out'); }
      if (timer === null) timer = setTimeout(function () { timer = null; soon(); }, 200);
    }
    channel.port1.onmessage = function () { queued = false; attempt(); };
    try { observer = new MutationObserver(soon); observer.observe(document, { childList: true, subtree: true, attributes: true }); } catch (e) {}
    attempt();
  }
`;

const SEARCH_SCRIPT = `
  __run(40000, function () {
    var rows = document.querySelectorAll('.lrow');
    if (!rows.length) {
      var text = (document.body && document.body.innerText) || '';
      if (/(^|\\n)\\s*0 items?/i.test(text) && !document.querySelector('[class*=skeleton]')) return { rows: [], more: false };
      return null;
    }
    var out = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var link = r.querySelector('a.lrow__title-link') || r.querySelector('a[href^="/title/"]');
      if (!link) continue;
      var img = r.querySelector('img');
      var q = function (s) { var e = r.querySelector(s); return e ? e.textContent.trim() : ''; };
      out.push({
        href: link.getAttribute('href'),
        title: q('.lrow__title'),
        image: img ? (img.currentSrc || img.src) : '',
        type: q('.lrow__type'),
        year: q('.lrow__year'),
        status: q('.lrow__status'),
        desc: q('.lrow__desc'),
        rating: q('.lrow__rating')
      });
    }
    var next = document.querySelector('button[aria-label="Next page"]');
    return { rows: out, more: !!(next && !next.disabled) };
  });
`;

const CHAPTERS_SCRIPT = `
  var seen = {}, items = [], pages = 0, lastSig = '', clickedAt = 0, waitingFor = '';
  var deadline = Date.now() + __BUDGET__, truncated = false;
  function rowsNow() { return document.querySelectorAll('.mchap-row'); }
  function sigNow() { var r = rowsNow(); if (!r.length) return ''; var a = r[0].querySelector('a'); return (a ? a.getAttribute('href') : '') + '|' + r.length; }
  function collect() {
    var rows = rowsNow();
    for (var i = 0; i < rows.length; i++) {
      var a = rows[i].querySelector('a.mchap-row__primary') || rows[i].querySelector('a');
      if (!a) continue;
      var href = a.getAttribute('href') || '';
      if (seen[href]) continue;
      seen[href] = 1;
      var g = rows[i].querySelector('.mchap-row__group');
      var t = rows[i].querySelector('.mchap-row__time');
      var c = rows[i].querySelector('.mchap-row__ch');
      items.push({ href: href, ch: c ? c.textContent.trim() : '', group: g ? g.textContent.trim() : '', official: !!(g && /is-official/.test(g.className)), time: t ? t.textContent.trim() : '' });
    }
  }
  __run(__BUDGET__ + 5000, function () {
    var sig = sigNow();
    if (!sig) return null;
    if (waitingFor && sig === waitingFor) {
      if (Date.now() - clickedAt > 20000) return { items: items, pages: pages, truncated: true };
      return null;
    }
    if (waitingFor || !pages || sig !== lastSig) {
      collect();
      pages++;
      lastSig = sig;
      waitingFor = '';
    }
    var next = document.querySelector('button[aria-label="Next page"]');
    if (!next || next.disabled) return { items: items, pages: pages, truncated: false };
    if (pages >= __MAXPAGES__ || Date.now() > deadline) return { items: items, pages: pages, truncated: true };
    waitingFor = sig;
    clickedAt = Date.now();
    next.click();
    return null;
  });
`;

const PAGES_SCRIPT = `
  var wanted = __ID__;
  __run(40000, function () {
    var entries = __matchingEntries(['"chapters"', '"detail"', String(wanted)]);
    for (var i = 0; i < entries.length; i++) {
      var pages = __pagesOf(entries[i].data);
      if (pages.length) return { pages: pages };
    }
    return null;
  });
`;

class Source {
  constructor() {
    this._site = 0;
    this._pages = new Map();
    this._pagesAt = new Map();
    this._htmlMemo = new Map();
  }

  getSourceFeeds() {
    return [
      { id: 'latest', name: 'Latest' },
      { id: 'popular', name: 'Most Followed' },
      { id: 'rating', name: 'Trending' },
      { id: 'new', name: 'Recently Added' },
    ];
  }

  _manager() {
    return App.createRequestManager({});
  }

  async _fetchHtml(path) {
    let lastError = null;
    for (let k = 0; k < SITES.length; k++) {
      const index = (this._site + k) % SITES.length;
      try {
        const response = await this._manager().schedule(
          App.createRequest({ url: SITES[index] + path, method: 'GET', headers: { 'User-Agent': UA } }),
        );
        const text = String(response.data || '');
        if (/<title>\s*Just a moment/i.test(text.slice(0, 4000))) {
          lastError = { message: 'Comix: Cloudflare check', kind: 'challenge', origin: SITES[index] };
          continue;
        }
        if (response.status < 200 || response.status >= 300) {
          lastError = new Error(`Comix HTTP ${response.status} for ${path}`);
          if (response.status === 404) break;
          continue;
        }
        this._site = index;
        return { html: text, base: SITES[index] };
      } catch (e) {
        lastError = e;
      }
    }
    throw lastError || new Error('Comix: no domain answered');
  }

  _titleHtml(path) {
    const hit = this._htmlMemo.get(path);
    if (hit && Date.now() - hit.at < 60000) return hit.promise;
    const promise = this._fetchHtml(path).catch((e) => {
      this._htmlMemo.delete(path);
      throw e;
    });
    this._htmlMemo.set(path, { at: Date.now(), promise });
    return promise;
  }

  async _run(path, script, timeoutMs) {
    const started = Date.now();
    const { html, base } = await this._fetchHtml(path);
    const result = await App.executeInWebView({
      html,
      baseUrl: base + path,
      script: PREAMBLE + POLL + script,
      timeoutMs: timeoutMs || 45000,
      runBeforePageScripts: true,
    });
    console.warn(`[comix] ${path} took ${Date.now() - started}ms`);
    if (result && 'error' in result) throw new Error(`Comix web view failed for ${path}: ${result.error}`);
    return result.value;
  }

  toManga(raw) {
    if (!raw || !raw.hid || !raw.title) return null;
    const poster = raw.poster || {};
    const authors = [...names(raw.authors), ...names(raw.artists)];
    const manga = {
      mangaId: String(raw.hid),
      title: String(raw.title),
      image: poster.large || poster.medium ? SITES[this._site] + (poster.medium || poster.large) : undefined,
      author: authors.length ? authors.join(' / ') : undefined,
      summary: raw.synopsis || undefined,
      tags: [...names(raw.genres), ...names(raw.demographics)],
      medium: 'comics',
      ageRating: ageRatingFor(raw.contentRating),
      completed: raw.status === 'finished',
      releaseDate: raw.year ? String(raw.year) : undefined,
      rating: typeof raw.ratedAvg === 'number' && raw.ratedAvg > 0 ? raw.ratedAvg : undefined,
      webURL: `${SITES[this._site]}/title/${raw.hid}`,
    };
    return manga;
  }

  async getSearchResults(request, metadata) {
    const title = String((request && request.title) || '').trim();
    const feed = (request && request.feed) || 'popular';
    const page = (metadata && metadata.page) || 1;

    if (title) {
      const path = `/browse?q=${encodeURIComponent(title)}&page=${page}`;
      const value = await this._run(path, SEARCH_SCRIPT, 45000);
      const results = [];
      ((value && value.rows) || []).forEach((row) => {
        const m = /^\/title\/([a-z0-9]+)/i.exec(row.href || '');
        if (!m || !row.title) return;
        const manga = {
          mangaId: m[1],
          title: row.title,
          image: row.image || undefined,
          summary: row.desc ? row.desc.replace(/[*_`#>]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 280) : undefined,
          medium: 'comics',
          completed: /finished|completed/i.test(row.status || ''),
          releaseDate: /^\d{4}$/.test(row.year || '') ? row.year : undefined,
          webURL: `${SITES[this._site]}/title/${m[1]}`,
        };
        const rate = parseFloat(row.rating);
        if (rate > 0) manga.rating = rate;
        results.push(manga);
      });
      return { results, metadata: value && value.more && results.length ? { page: page + 1 } : undefined };
    }

    const { html } = await this._fetchHtml('/');
    const data = extractInitialData(html);
    const value =
      feed === 'latest'
        ? findQueryValue(data, '"manga"', '"list"', '"chapter_updated_at"')
        : feed === 'new'
          ? findQueryValue(data, '"manga"', '"list"', '"created_at"')
          : feed === 'rating'
            ? findQueryValue(data, '"manga"', '"top"', '"trending"')
            : findQueryValue(data, '"manga"', '"top"', '"follows"');
    const results = itemsOf(value)
      .map((m) => this.toManga(m))
      .filter(Boolean);
    return { results, metadata: undefined };
  }

  async getMangaDetails(mangaId) {
    const { html } = await this._titleHtml(`/title/${encodeURIComponent(mangaId)}`);
    const raw = findQueryValue(extractInitialData(html), '"manga"', '"detail"');
    if (!raw) throw new Error('Comix: title not found');
    const manga = this.toManga(raw);
    const extra = [...names(raw.tags)].filter((t) => manga.tags.indexOf(t) === -1);
    const poster = raw.poster || {};
    return {
      mangaInfo: {
        ...manga,
        image: poster.large ? SITES[this._site] + poster.large : manga.image,
        tags: manga.tags.concat(extra),
        desc: raw.synopsis || undefined,
        status: mapStatus(raw.status),
        altTitles: Array.isArray(raw.altTitles) ? raw.altTitles.slice(0, 12) : undefined,
      },
    };
  }

  async getChapters(mangaId) {
    const base = `/title/${encodeURIComponent(mangaId)}`;
    const script = CHAPTERS_SCRIPT.replace(/__BUDGET__/g, String(CHAPTER_WALK_BUDGET_MS)).replace(
      /__MAXPAGES__/g,
      String(MAX_CHAPTER_PAGES),
    );
    const value = await this._run(`${base}?tab=chapters&page=1`, script, CHAPTER_WALK_BUDGET_MS + 15000);
    const rows = (value && value.items) || [];
    const best = new Map();
    rows.forEach((row) => {
      const num = /([0-9]+(?:\.[0-9]+)?)/.exec(row.ch || '');
      const key = num ? num[1] : row.href;
      const held = best.get(key);
      if (!held || (row.official && !held.official)) best.set(key, row);
    });
    const chapters = [];
    Array.from(best.values()).forEach((row) => {
      const m = /\/(\d+)-chapter-([^/?#]+)\/?$/.exec(row.href || '');
      if (!m) return;
      const numMatch = /([0-9]+(?:\.[0-9]+)?)/.exec(row.ch || m[2]);
      const number = numMatch ? parseFloat(numMatch[1]) : 0;
      const chapter = {
        id: m[1],
        chapterId: m[1],
        name: `Chapter ${numMatch ? numMatch[1] : m[2]}`,
        number,
        group: row.group || (row.official ? 'Official' : undefined),
      };
      const time = relativeTime(row.time);
      if (time) chapter.time = time;
      chapters.push(chapter);
      this._remember(m[1], row.href);
    });
    if (!chapters.length) throw new Error('Comix: this title lists no chapters');
    if (value && value.truncated) {
      console.warn(`[comix] ${mangaId}: chapter walk stopped after ${value.pages} pages, the oldest chapters may be missing`);
    }
    return chapters;
  }

  _remember(id, href) {
    if (!this._paths) this._paths = new Map();
    this._paths.set(String(id), href);
  }

  async getChapterDetails(mangaId, chapterId) {
    const key = String(chapterId);
    const cached = this._pages.get(key);
    const at = this._pagesAt.get(key);
    if (cached && cached.length && at !== undefined && Date.now() - at < PAGES_TTL_MS) {
      return { id: chapterId, mangaId, pages: cached };
    }
    const known = this._paths && this._paths.get(key);
    const path = known || `/title/${encodeURIComponent(mangaId)}-x/${encodeURIComponent(key)}-chapter-1`;
    const value = await this._run(path, PAGES_SCRIPT.replace('__ID__', JSON.stringify(key)), 45000);
    const pages = ((value && value.pages) || []).map((p) => p.url).filter(Boolean);
    if (!pages.length) throw new Error('Comix returned no pages for this chapter');
    this._pages.set(key, pages);
    this._pagesAt.set(key, Date.now());
    return { id: chapterId, mangaId, pages };
  }
}

module.exports = { Source };

;(function () {
  var Source = module.exports && module.exports.Source;
  if (typeof Source !== 'function') return;

  var FLAGS = {"check":false,"explicit":false};
  var REFUSAL = 'This title is blocked by the content filter.';

  var ALWAYS = /lolicon|lolikon|rorikon|shotacon|shotakon|toddlercon|toddlerkon|jailbait|child porn|pornografia infantil|boku no pico|kodomo no jikan|ロリコン|ショタコン|лоликон|шотакон|сётакон|萝莉控|蘿莉控|正太控|롤리콘|쇼타콘|لوليكون|شوتاكون/;
  var SPLIT = /\b(?:loli|shota|toddler) con\b/;
  var CHARACTER = /\blolis?\b|\bshotas?\b|ロリ|ショタ|萝莉|蘿莉|正太|로리|쇼타|лоли|шота|لولي|شوتا/;
  var NAMED = /\b(?:lolis?|lolita|shotas?)\b/;
  var PUPIL = /school ?girls?\b|school ?boys?\b|elementary school|middle school|junior high|high ?school (?:girl|boy|student)|primary school|colegial[a-z]*|escuela (?:primaria|secundaria)|de primaria|estudiantes? de (?:secundaria|preparatoria)|\bni[ñn][ao]s?\b|\bni[ñn]it[ao]s?\b|shou?gakusei|chuu?gakusei|\bj[kcs]\b|女子[小中高]|[小中]学生|초등학생|중학생|여고생/;
  var SHOWS = /\bben ?10\b|loud house|casa ruidosa|casa loud|gravity falls|phineas (?:and|y) ferb|powerpuff|chicas superpoderosas|dexter'?s lab|laboratorio de dexter|odd ?parents|padrinos magicos|steven universe|adventure time|hora de aventuras?|teen titans|jovenes titanes|kim possible|danny phantom|jimmy neutron|american dragon|amazing world of gumball|mundo de gumball|\brugrats\b|dora the explorer|dora la exploradora|lilo (?:and|y|&) stitch|the incredibles|los increibles|turning red|total drama|isla del drama|owl house|\bamphibia\b|star vs\.? (?:the )?(?:forces|las fuerzas)|miraculous|my hero academia|boku no hero|\bnaruto\b|pokemon|\bdigimon\b|doraemon|crayon shin|yotsuba|made in abyss|spy ?x ?family|ro ?kyu ?bu/;
  var BARE = new Set(['loli', 'lolis', 'lolita', 'shota', 'shotas', 'ロリ', 'ショタ', '萝莉', '蘿莉', '正太', '로리', '쇼타', 'лоли', 'шота', 'لولي', 'شوتا', 'underage', 'preteen', 'pre teen', 'pedophilia', 'paedophilia', 'pedofilia', 'child abuse', 'cub']);
  var EXPLICIT = new Set(['adult', 'adults', 'adulto', 'adultos', 'adulte', 'adultes', 'hentai', 'smut', 'erotic', 'erotica', 'erotico', 'erotique', 'erotik', 'pornographic', 'pornografico', 'pornografia', 'porn', 'porno', 'nsfw', '18+', '+18', '19+', '+19', 'r18', 'r 18', 'explicit', 'explicit sex', 'sexual content', 'sexual violence', 'uncensored', 'sin censura', 'dewasa', 'yetiskin', 'ผู้ใหญ่', '成人', 'エロ', '色情', '성인', 'بالغين', 'للبالغين']);

  var refused = new Set();
  var cleared = new Set();
  var pending = new Map();

  function fold(value) {
    var text = String(value === undefined || value === null ? '' : value).toLowerCase();
    if (text.normalize) text = text.normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC');
    return text.replace(/[_\-‐-―]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function words(value, out) {
    if (value === undefined || value === null) return out;
    if (Array.isArray(value)) {
      value.forEach(function (one) {
        words(one, out);
      });
    } else if (typeof value === 'object') {
      words(value.label || value.name || value.title || value.id, out);
      if (value.tags) words(value.tags, out);
    } else {
      out.push(fold(value));
    }
    return out;
  }

  function banned(word) {
    return ALWAYS.test(word) || SPLIT.test(word) || CHARACTER.test(word) || BARE.has(word) || (FLAGS.explicit && (SHOWS.test(word) || PUPIL.test(word)));
  }

  function blocks(item) {
    if (!item || typeof item !== 'object') return false;
    var names = words([item.title, item.titles, item.altTitles], []);
    var tags = words([item.tags, item.genres], []);
    var explicit = FLAGS.explicit || Number(item.ageRating) >= 18 || tags.some(function (tag) {
      return EXPLICIT.has(tag);
    });
    if (names.some(function (name) { return ALWAYS.test(name) || (explicit && NAMED.test(name)); })) return true;
    if (FLAGS.explicit && names.concat(tags).some(function (word) { return SHOWS.test(word) || PUPIL.test(word); })) return true;
    return tags.some(function (tag) {
      if (ALWAYS.test(tag) || SPLIT.test(tag)) return true;
      if (BARE.has(tag)) return explicit;
      return CHARACTER.test(tag);
    });
  }

  function keep(list) {
    return list.filter(function (item) {
      if (!item) return true;
      var id = String(item.mangaId);
      if (refused.has(id)) return false;
      if (!blocks(item)) return true;
      refused.add(id);
      return false;
    });
  }

  function refusedQuery(request) {
    if (!request) return false;
    var query = fold(request.title);
    if (ALWAYS.test(query) || (FLAGS.explicit && (NAMED.test(query) || SHOWS.test(query) || PUPIL.test(query)))) return true;
    return words(request.includedTags, []).some(banned);
  }

  function prune(list) {
    if (!Array.isArray(list)) return list;
    var out = [];
    list.forEach(function (entry) {
      if (entry && Array.isArray(entry.tags)) {
        out.push(Object.assign({}, entry, { tags: prune(entry.tags) }));
        return;
      }
      var said = words(entry, []);
      if (entry && typeof entry === 'object') said.push(fold(entry.id));
      if (!said.some(banned)) out.push(entry);
    });
    return out;
  }

  var proto = Source.prototype;
  function wrap(name, make) {
    var inner = proto[name];
    if (typeof inner === 'function') proto[name] = make(inner);
  }

  wrap('getSearchResults', function (inner) {
    return async function (request) {
      if (refusedQuery(request)) return { results: [] };
      var out = await inner.apply(this, arguments);
      var list = Array.isArray(out) ? out : out && out.results;
      if (!Array.isArray(list)) return out;
      var kept = keep(list);
      if (kept.length === list.length) return out;
      return Array.isArray(out) ? kept : Object.assign({}, out, { results: kept });
    };
  });

  wrap('getMangaDetails', function (inner) {
    return function (mangaId) {
      var self = this;
      var args = arguments;
      var id = String(mangaId);
      var work = (async function () {
        if (refused.has(id)) throw new Error(REFUSAL);
        var out = await inner.apply(self, args);
        var info = out && (out.mangaInfo || out);
        if (blocks(info)) {
          refused.add(id);
          throw new Error(REFUSAL);
        }
        cleared.add(id);
        if (info && Array.isArray(info.related)) info.related = keep(info.related);
        return out;
      })();
      pending.set(id, work);
      var done = function () {
        if (pending.get(id) === work) pending.delete(id);
      };
      work.then(done, done);
      return work;
    };
  });

  async function allow(self, id) {
    if (refused.has(id)) throw new Error(REFUSAL);
    if (!FLAGS.check || cleared.has(id) || typeof self.getMangaDetails !== 'function') return;
    try {
      await (pending.get(id) || self.getMangaDetails(id));
    } catch (error) {
      if (refused.has(id) || FLAGS.explicit) throw error;
    }
  }

  ['getChapters', 'getChapterDetails', 'getVideos', 'getChapterDates', 'getPageData'].forEach(function (name) {
    wrap(name, function (inner) {
      return async function (mangaId) {
        await allow(this, String(mangaId));
        return inner.apply(this, arguments);
      };
    });
  });

  wrap('getSearchTags', function (inner) {
    return async function () {
      return prune(await inner.apply(this, arguments));
    };
  });

  wrap('getSourceFeeds', function (inner) {
    return function () {
      var feeds = inner.apply(this, arguments);
      if (!Array.isArray(feeds)) return feeds;
      return feeds.filter(function (feed) {
        return !feed || !(banned(fold(feed.name)) || banned(fold(feed.id)));
      });
    };
  });
})();
