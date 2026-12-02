const SITE = 'https://aniworld.to';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const CACHE_TTL_MS = 5 * 60 * 1000;
const PAGE_SIZE = 30;
const CATALOG_PAGE_SIZE = 12;
const SEARCH_PAGE_SIZE = 12;
const PLACEHOLDER_COVER = `${SITE}/apple-touch-icon.png`;

const FEEDS = [
  { id: 'popular', name: 'Beliebt' },
  { id: 'trending', name: 'Angesagt' },
  { id: 'new', name: 'Neu auf AniWorld' },
  { id: 'catalog', name: 'Katalog A-Z' },
];

const GENRES = [
  { id: 'abenteuer', label: 'Abenteuer' },
  { id: 'action', label: 'Action' },
  { id: 'actiondrama', label: 'Actiondrama' },
  { id: 'actionkomodie', label: 'Actionkomödie' },
  { id: 'alltagsdrama', label: 'Alltagsdrama' },
  { id: 'alltagsleben', label: 'Alltagsleben' },
  { id: 'boys-love', label: 'Boys Love' },
  { id: 'drama', label: 'Drama' },
  { id: 'ecchi', label: 'Ecchi' },
  { id: 'engsub', label: 'EngSub' },
  { id: 'erotik', label: 'Erotik' },
  { id: 'fantasy', label: 'Fantasy' },
  { id: 'fighting-shounen', label: 'Fighting-Shounen' },
  { id: 'ganbatte', label: 'Ganbatte' },
  { id: 'geistergeschichten', label: 'Geistergeschichten' },
  { id: 'ger', label: 'Ger' },
  { id: 'gersub', label: 'GerSub' },
  { id: 'harem', label: 'Harem' },
  { id: 'horror', label: 'Horror' },
  { id: 'komodie', label: 'Komödie' },
  { id: 'krimi', label: 'Krimi' },
  { id: 'liebesdrama', label: 'Liebesdrama' },
  { id: 'magical-girl', label: 'Magical Girl' },
  { id: 'mecha', label: 'Mecha' },
  { id: 'mystery', label: 'Mystery' },
  { id: 'nonsense-komodie', label: 'Nonsense-Komödie' },
  { id: 'psychodrama', label: 'Psychodrama' },
  { id: 'romantische-komodie', label: 'Romantische Komödie' },
  { id: 'romanze', label: 'Romanze' },
  { id: 'scifi', label: 'Scifi' },
  { id: 'sport', label: 'Sport' },
  { id: 'thriller', label: 'Thriller' },
  { id: 'ubermassige-gewaltdarstellung', label: 'Übermäßige Gewaltdarstellung' },
  { id: 'yuri', label: 'Yuri' },
];

const TRACKS = {
  de: 'Auto Dub (Deutsch)',
  'ja+de': 'Auto Sub (Deutsch)',
  'ja+en': 'Auto Sub (Englisch)',
};

function cleanText(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function absoluteUrl(url, base) {
  const raw = String(url || '').trim();
  if (!raw || raw.startsWith('data:')) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith('//')) return 'https:' + raw;
  return (base || SITE) + (raw.startsWith('/') ? '' : '/') + raw;
}

function slugFromHref(href) {
  const m = /\/anime\/([^/?#]+)/.exec(String(href || ''));
  if (!m) return '';
  try {
    return decodeURIComponent(m[1]);
  } catch (e) {
    return m[1];
  }
}

function coverUrl(src) {
  const raw = absoluteUrl(String(src || '').replace('/channel/mobile/', '/channel/desktop/').replace('/channel/tablet/', '/channel/desktop/'));
  if (!raw) return '';
  return /[?&]format=/.test(raw) ? raw : raw + (raw.indexOf('?') < 0 ? '?' : '&') + 'format=jpg';
}

function fold(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function ageOf(fskText, genres) {
  let age = 0;
  const fsk = parseInt((/FSK\s*(\d+)/i.exec(String(fskText || '')) || [])[1], 10);
  if (Number.isFinite(fsk)) age = fsk >= 18 ? 18 : fsk >= 16 ? 16 : 0;
  for (const g of genres || []) {
    const id = String(g || '').toLowerCase();
    if (id === 'erotik') return 18;
    if (id === 'ecchi' && age < 16) age = 16;
  }
  return age;
}

function parseShowCards($, selector) {
  const results = [];
  const seen = new Set();
  $(selector).each((_, el) => {
    const link = $(el).is('a') ? $(el) : $(el).find('a[href*="/anime/"]').first();
    const mangaId = slugFromHref(link.attr('href'));
    if (!mangaId || seen.has(mangaId)) return;
    const img = $(el).find('img').first();
    const title = cleanText($(el).find('.v2-poster__title').first().attr('title')) || cleanText($(el).find('.v2-poster__title').first().text()) || cleanText(img.attr('alt')) || cleanText(link.attr('title'));
    const image = coverUrl(img.attr('data-src') || img.attr('src'));
    if (!title || !image) return;
    seen.add(mangaId);
    results.push({ mangaId, title, image, webURL: `${SITE}/anime/${mangaId}`, medium: 'anime' });
  });
  return results;
}

function gateProbeScript() {
  return [
    '(function () {',
    '  return new Promise(function (resolve) {',
    '    var started = Date.now();',
    '    (function tick() {',
    '      var modal = document.getElementById("playerPrepareModal");',
    '      var iframe = document.getElementById("player-iframe");',
    '      if (modal && modal.classList.contains("show")) { resolve({ gate: true }); return; }',
    '      if (iframe && iframe.getAttribute("src")) {',
    '        var crossOrigin = false;',
    '        try { void iframe.contentWindow.location.href; } catch (e) { crossOrigin = true; }',
    '        if (crossOrigin) { resolve({ gate: false }); return; }',
    '      }',
    '      if (Date.now() - started > 15000) { resolve({ gate: false, unknown: true }); return; }',
    '      setTimeout(tick, 300);',
    '    })();',
    '  });',
    '})().then(__reportResult, function (e) { __reportError((e && e.message) || String(e)); });',
  ].join('\n');
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 3 } });
    this.coverPauseUntil = 0;
    this.cache = new Map();
    this.catalog = null;
    this.covers = new Map();
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  getSearchTags() {
    return GENRES.map((g) => ({ id: g.id, label: g.label }));
  }

  async getSearchResults(request, metadata) {
    const query = cleanText(request && request.title);
    const page = (metadata && metadata.page) || 1;
    const tags = (Array.isArray(request && request.includedTags) ? request.includedTags : [])
      .map((t) => String((t && typeof t === 'object' ? (t.id !== undefined && t.id !== '' ? t.id : t.label) : t) || '').trim().toLowerCase())
      .filter(Boolean);
    const feedId = (request && request.feed) || FEEDS[0].id;

    if (query) return this.search(query, page);

    if (tags.length) {
      const genre = GENRES.find((g) => g.id === tags[0]);
      if (!genre) return { results: [] };
      const html = await this.text(`${SITE}/genre/${encodeURIComponent(genre.id)}${page > 1 ? `?page=${page}` : ''}`);
      const $ = cheerio.load(html);
      let results = parseShowCards($, 'a.show-card');
      if (genre.id === 'erotik') results = results.map((r) => ({ ...r, ageRating: 18 }));
      else if (genre.id === 'ecchi') results = results.map((r) => ({ ...r, ageRating: 16 }));
      const next = results.length > 0 && $(`a[href*="page=${page + 1}"]`).length > 0;
      return { results, metadata: next ? { page: page + 1 } : undefined };
    }

    if (feedId === 'catalog') {
      const all = await this.getCatalog();
      const from = (page - 1) * CATALOG_PAGE_SIZE;
      const slice = all.slice(from, from + CATALOG_PAGE_SIZE);
      const results = await this.withCovers(slice);
      return { results, metadata: from + CATALOG_PAGE_SIZE < all.length ? { page: page + 1 } : undefined };
    }

    if (feedId === 'trending' || feedId === 'new') {
      if (page > 1) return { results: [] };
      const $ = cheerio.load(await this.text(`${SITE}/`));
      const selector = feedId === 'trending' ? '#v2-rank-now .v2-poster' : 'section[aria-labelledby="v2-new-title"] .v2-poster';
      return { results: parseShowCards($, selector) };
    }

    const $ = cheerio.load(await this.text(`${SITE}/beliebte-animes`));
    const all = parseShowCards($, 'a.show-card');
    const from = (page - 1) * PAGE_SIZE;
    const results = all.slice(from, from + PAGE_SIZE);
    return { results, metadata: from + PAGE_SIZE < all.length ? { page: page + 1 } : undefined };
  }

  async getCatalog() {
    if (this.catalog) return this.catalog;
    const $ = cheerio.load(await this.text(`${SITE}/animes`));
    const seen = new Set();
    const list = [];
    $('li.series-item').each((_, li) => {
      const a = $(li).find('a[href*="/anime/"]').first();
      const mangaId = slugFromHref(a.attr('href'));
      const title = cleanText(a.text());
      if (!mangaId || !title || seen.has(mangaId)) return;
      seen.add(mangaId);
      list.push({ mangaId, title, names: fold(`${title} ${$(li).attr('data-search') || ''}`), key: fold(title) });
    });
    if (!list.length) throw new Error('AniWorld: the catalog page listed no titles');
    this.catalog = list;
    return list;
  }

  async search(query, page) {
    const all = await this.getCatalog();
    const words = fold(query).split(' ').filter(Boolean);
    if (!words.length) return { results: [] };
    const phrase = words.join(' ');
    const ranked = [];
    for (const entry of all) {
      if (!words.every((w) => entry.names.indexOf(w) >= 0)) continue;
      const rank = entry.key === phrase ? 0 : entry.key.indexOf(phrase) === 0 ? 1 : entry.key.indexOf(phrase) >= 0 ? 2 : words.every((w) => entry.key.indexOf(w) >= 0) ? 3 : 4;
      ranked.push({ rank, entry });
    }
    ranked.sort((a, b) => a.rank - b.rank || a.entry.key.localeCompare(b.entry.key));
    const from = (page - 1) * SEARCH_PAGE_SIZE;
    const slice = ranked.slice(from, from + SEARCH_PAGE_SIZE).map((r) => r.entry);
    const results = await this.withCovers(slice);
    return { results, metadata: from + SEARCH_PAGE_SIZE < ranked.length ? { page: page + 1 } : undefined };
  }

  async withCovers(entries) {
    const cards = entries.map((e) => ({ mangaId: e.mangaId, title: e.title, image: this.covers.get(e.mangaId) || '', webURL: `${SITE}/anime/${e.mangaId}`, medium: 'anime' }));
    let next = 0;
    const worker = async () => {
      while (next < cards.length) {
        const card = cards[next++];
        if (card.image) continue;
        if (Date.now() < this.coverPauseUntil) continue;
        try {
          card.image = await this.coverOf(card.mangaId, card.title);
        } catch (e) {
          if (e && (e.kind === 'challenge' || e.kind === 'blocked')) throw e;
        }
      }
    };
    await Promise.all([worker(), worker()]);
    for (const card of cards) if (!card.image) card.image = this.covers.get(card.mangaId) || PLACEHOLDER_COVER;
    return cards;
  }

  async coverOf(slug, title) {
    if (this.covers.has(slug)) return this.covers.get(slug);
    const term = cleanText(title).length >= 3 ? cleanText(title) : `${cleanText(title)}  `;
    const response = await this.requests.schedule(
      App.createRequest({
        url: `${SITE}/api/search/suggest?term=${encodeURIComponent(term)}`,
        method: 'GET',
        headers: { 'User-Agent': UA, Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest', Referer: `${SITE}/` },
      })
    );
    if (response.status === 429) this.coverPauseUntil = Date.now() + 30000;
    if (response.status < 200 || response.status >= 300) return '';
    let shows = [];
    try {
      shows = (JSON.parse(response.data) || {}).shows || [];
    } catch (e) {
      shows = [];
    }
    for (const show of shows) {
      const id = slugFromHref(show && show.url);
      if (id && show.poster && !this.covers.has(id)) this.covers.set(id, coverUrl(`/media/images/channel/desktop/${show.poster}`));
    }
    return this.covers.get(slug) || '';
  }

  async getMangaDetails(mangaId) {
    const slug = String(mangaId || '');
    const $ = cheerio.load(await this.seriesPage(slug));
    const title = cleanText($('h1.series-hero__title').first().text());
    if (!title) throw new Error('AniWorld: this title was not found');
    const img = $('.series-hero__poster img').first();
    const image = coverUrl(img.attr('data-src') || img.attr('src')) || PLACEHOLDER_COVER;
    const desc = cleanText($('[data-desc-body]').first().text()) || cleanText($('meta[name="description"]').attr('content'));
    const genres = [];
    $('.series-hero__meta-genres a[href*="/genre/"]').each((_, a) => {
      const g = cleanText($(a).text());
      if (g && genres.indexOf(g) < 0) genres.push(g);
    });
    const years = [];
    $('.series-hero__meta a[href*="/jahr/"]').each((_, a) => {
      const y = parseInt(cleanText($(a).text()), 10);
      if (Number.isFinite(y)) years.push(y);
    });
    const lastYear = years.length ? years[years.length - 1] : 0;
    const status = lastYear && lastYear >= new Date().getFullYear() ? 'ONGOING' : lastYear ? 'COMPLETED' : 'UNKNOWN';
    const tags = genres.slice();
    $('.series-hero__langs .lang-chip').each((_, chip) => {
      const label = cleanText($(chip).attr('title'));
      if (label && tags.indexOf(label) < 0) tags.push(label);
    });
    const genreIds = [];
    $('.series-hero__meta-genres a[href*="/genre/"]').each((_, a) => genreIds.push(((/\/genre\/([^/?#]+)/.exec($(a).attr('href') || '') || [])[1] || '').toLowerCase()));
    return {
      mangaInfo: {
        title,
        image,
        desc: desc || title,
        status,
        tags,
        ageRating: ageOf($('.series-hero__meta').first().text(), genreIds),
        webURL: `${SITE}/anime/${slug}`,
        medium: 'anime',
      },
    };
  }

  async getChapters(mangaId) {
    const slug = String(mangaId || '');
    const $first = cheerio.load(await this.seriesPage(slug));
    const seasons = [];
    $first('#season-nav a[data-season-pill]').each((_, a) => {
      const n = parseInt($first(a).attr('data-season-pill'), 10);
      if (Number.isFinite(n) && seasons.indexOf(n) < 0) seasons.push(n);
    });
    if (!seasons.length) seasons.push(1);
    const currentPill = $first('#season-nav a.is-current').first().attr('data-season-pill');
    const current = parseInt(currentPill, 10);

    const parsed = new Map();
    const read = async (n) => {
      const $ = Number.isFinite(current) && n === current ? $first : cheerio.load(await this.text(`${SITE}/anime/${encodeURIComponent(slug)}/staffel-${n}`));
      parsed.set(n, this.parseSeason($, slug, n));
    };
    let next = 0;
    const worker = async () => {
      while (next < seasons.length) await read(seasons[next++]);
    };
    await Promise.all([worker(), worker(), worker()]);

    const chapters = [];
    const order = seasons.filter((n) => n > 0).sort((a, b) => b - a);
    if (seasons.indexOf(0) >= 0) order.push(0);
    for (const n of order) {
      const episodes = (parsed.get(n) || []).slice().sort((a, b) => b.number - a.number);
      for (const e of episodes) chapters.push(e);
    }
    if (!chapters.length) throw new Error('AniWorld: this title lists no episodes yet');
    return chapters;
  }

  parseSeason($, slug, seasonNumber) {
    const rows = [];
    const seen = new Set();
    $('tr.episode-row').each((_, tr) => {
      const row = $(tr);
      const onclick = row.attr('onclick') || '';
      const m = /\/anime\/[^/']+\/(staffel-\d+\/episode-(\d+))/.exec(onclick) || /\/anime\/[^/"']+\/(staffel-\d+\/episode-(\d+))/.exec(row.find('a[href*="/episode-"]').first().attr('href') || '');
      if (!m || seen.has(m[1])) return;
      seen.add(m[1]);
      const number = parseFloat(cleanText(row.find('.episode-number-cell').first().text())) || parseInt(m[2], 10);
      const german = cleanText(row.find('.episode-title-ger').first().text());
      const english = cleanText(row.find('.episode-title-eng').first().text());
      const chapter = {
        id: m[1],
        chapterId: m[1],
        name: german || english || `Episode ${number}`,
        title: german || english || `Episode ${number}`,
        number,
      };
      if (english && german && english !== german) chapter.summary = english;
      if (seasonNumber > 0) {
        chapter.season = seasonNumber;
        chapter.seasonName = `Staffel ${seasonNumber}`;
      } else {
        chapter.seasonName = 'Filme';
      }
      rows.push(chapter);
    });
    return rows;
  }

  async getVideos(mangaId, chapterId) {
    const cleanChapter = String(chapterId || '').replace(/^\/+/, '');
    if (!/^staffel-\d+\/episode-\d+$/.test(cleanChapter)) throw new Error('AniWorld: unknown episode id');
    const epUrl = `${SITE}/anime/${encodeURIComponent(mangaId)}/${cleanChapter}`;
    const html = await this.text(epUrl);
    const $ = cheerio.load(html);
    const keys = [];
    $('[data-play-url][data-track-key]').each((_, el) => {
      const key = String($(el).attr('data-track-key') || '').trim();
      if (key && keys.indexOf(key) < 0) keys.push(key);
    });
    if (!keys.length) throw new Error('AniWorld: no stream is listed for this episode yet');
    const initial = (/initialTrackKey\s*=\s*"([^"]*)"/.exec(html) || [])[1] || keys[0];
    const key = keys.indexOf(initial) >= 0 ? initial : keys[0];

    let gate = await this.probeGate(epUrl);
    if (gate.gate) {
      await App.requestBrowserVerification({ url: epUrl });
      gate = await this.probeGate(epUrl);
      if (gate.gate) {
        throw new Error('AniWorld asks for a security check before it opens a stream: tick "I\'m not a robot" and press Weiter on the page that opens, then open the episode again.');
      }
    }
    return [{ type: 'embed', url: epUrl, quality: TRACKS[key] || 'Auto Sub', server: 'AniWorld' }];
  }

  async probeGate(epUrl) {
    const result = await App.executeInWebView({ url: epUrl, baseUrl: `${SITE}/`, script: gateProbeScript(), timeoutMs: 30000, runBeforePageScripts: false });
    if (result && result.error) {
      const message = String(result.error);
      if (/just a moment|security check|not cleared/i.test(message)) throw { message: 'AniWorld: a security check came back instead of the site', kind: 'challenge', origin: SITE };
      throw new Error(`AniWorld: the episode page did not load (${message})`);
    }
    return (result && result.value) || { gate: false, unknown: true };
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }

  async seriesPage(slug) {
    const key = String(slug);
    const cached = this.cache.get(key);
    if (cached && Date.now() - cached.time < CACHE_TTL_MS) return cached.promise;
    const promise = this.text(`${SITE}/anime/${encodeURIComponent(key)}`).catch((err) => {
      this.cache.delete(key);
      throw err;
    });
    this.cache.set(key, { time: Date.now(), promise });
    return promise;
  }

  async text(url, extraHeaders) {
    const response = await this.requests.schedule(
      App.createRequest({
        url,
        method: 'GET',
        headers: Object.assign({ 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml' }, extraHeaders || {}),
      })
    );
    if (response.status === 404) throw new Error('AniWorld: not found (HTTP 404)');
    if (response.status < 200 || response.status >= 300) throw new Error(`AniWorld: HTTP ${response.status}`);
    return String(response.data);
  }
}

module.exports = { Source };
