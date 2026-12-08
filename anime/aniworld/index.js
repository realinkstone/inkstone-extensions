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
