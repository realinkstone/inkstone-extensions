const CONFIG = {
  "name": "Qi Manga",
  "siteBase": "https://qimanga.com",
  "apiBase": "https://api.qimanga.com/api",
  "hostRewrites": {
    "media.qiscans.org": "media.qimanhwa.com"
  },
  "suggestiveSlugs": [
    "ecchi",
    "mature"
  ],
  "medium": "both"
};

const SITE_BASE = CONFIG.siteBase;
const API_V1 = `${CONFIG.apiBase}/v1`;
const API_V2 = `${CONFIG.apiBase}/v2`;
const NAME = CONFIG.name;
const PAGE_SIZE = 30;
const MIN_FILTERED_RESULTS = 10;
const MAX_FILTER_PAGES = 6;
const CHAPTER_PAGE = 100;
const MAX_CHAPTER_REQUESTS = 60;
const DAY_MS = 24 * 60 * 60 * 1000;
const LOGIN_RETRY_MS = 60 * 1000;

const BLOCKED_GENRES = ['loli', 'lolicon', 'shota', 'shotacon'];

const SUGGESTIVE_SLUGS = CONFIG.suggestiveSlugs || [];

const HOST_REWRITES = CONFIG.hostRewrites || {};

const FEEDS = [
  { id: 'latest', name: 'Latest Updated' },
  { id: 'newest', name: 'Newest' },
  { id: 'popular', name: 'Popular' },
  { id: 'alphabetical', name: 'A-Z' },
];

function cleanText(text) {
  return String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
}

function parseJsonBody(text) {
  const body = String(text || '').trim();
  if (body.charAt(0) !== '<') return JSON.parse(body);
  const $ = cheerio.load(body);
  const pre = $('pre').first();
  return JSON.parse((pre.length ? pre.text() : $('body').text()).trim());
}

function absUrl(url) {
  if (!url) return undefined;
  const s = String(url);
  if (!/^https?:\/\//i.test(s)) return `${SITE_BASE}${s.charAt(0) === '/' ? '' : '/'}${s}`;
  let out = s;
  Object.keys(HOST_REWRITES).forEach((from) => {
    out = out.split('//' + from + '/').join('//' + HOST_REWRITES[from] + '/');
  });
  return out;
}

function mapStatus(text) {
  const s = String(text || '').toUpperCase();
  if (s === 'ONGOING') return 'ONGOING';
  if (s === 'COMPLETED') return 'COMPLETED';
  if (s === 'HIATUS') return 'HIATUS';
  if (s === 'DROPPED' || s === 'CANCELLED') return 'CANCELLED';
  return 'UNKNOWN';
}

function mediumOf(series) {
  return String((series && series.type) || '').toUpperCase() === 'NOVEL' ? 'novel' : 'comics';
}

const BLOCK_TAGS = new Set([
  'p', 'div', 'section', 'article', 'blockquote', 'ul', 'ol', 'li', 'pre', 'figure',
  'figcaption', 'table', 'tr', 'hr', 'br', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
]);

function htmlLines(html) {
  const $ = cheerio.load(String(html || ''));
  const lines = [];
  let line = '';
  const flush = () => {
    const text = cleanText(String(line).replace(/�+/g, ' '));
    if (text) lines.push(text);
    line = '';
  };
  const walk = (nodes) => {
    nodes.each((_, node) => {
      if (node.type === 'text') {
        line += node.data;
        return;
      }
      if (node.type !== 'tag') return;
      const tag = String(node.name || '').toLowerCase();
      const block = BLOCK_TAGS.has(tag);
      if (block) flush();
      walk($(node).contents());
      if (block) flush();
    });
  };
  walk($.root().contents());
  flush();
  return lines;
}

function hasBlockedGenre(series) {
  return (Array.isArray(series && series.genres) ? series.genres : []).some((g) => {
    const slug = String((g && g.slug) || '').toLowerCase();
    const name = String((g && g.name) || '').toLowerCase().trim();
    return BLOCKED_GENRES.indexOf(slug) !== -1 || BLOCKED_GENRES.indexOf(name) !== -1;
  });
}

function ageRatingOfGenres(series) {
  const genres = Array.isArray(series && series.genres) ? series.genres : [];
  return genres.some((g) => SUGGESTIVE_SLUGS.indexOf(String((g && g.slug) || '').toLowerCase()) !== -1) ? 16 : 0;
}

function genreLabel(name) {
  const t = cleanText(name);
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
}

function coinsLabel(chapter) {
  const discounted = Number(chapter && chapter.discountedPrice);
  const price = Number(chapter && chapter.price);
  const cost = discounted > 0 && discounted < price ? discounted : price;
  return cost > 0 ? `${cost} coins` : 'coins';
}

function parseSetCookie(header) {
  if (!header) return [];
  const text = Array.isArray(header) ? header.join(', ') : String(header);
  return text
    .split(/,\s*(?=[A-Za-z0-9!#$%&'*+.^_`|~-]+=)/)
    .map((cookie) => {
      const parts = cookie.split(';');
      const eq = parts[0].indexOf('=');
      if (eq <= 0) return null;
      const attributes = parts.slice(1).join(';').toLowerCase();
      const gone = /max-age=0\b/.test(attributes) || /max-age=-/.test(attributes);
      return { name: parts[0].slice(0, eq).trim(), value: parts[0].slice(eq + 1).trim(), gone };
    })
    .filter(Boolean);
}

function mergeCookies(jar, header) {
  let changed = false;
  parseSetCookie(header).forEach((c) => {
    if (c.gone || c.value === '') {
      if (c.name in jar) {
        delete jar[c.name];
        changed = true;
      }
    } else if (jar[c.name] !== c.value) {
      jar[c.name] = c.value;
      changed = true;
    }
  });
  return changed;
}

function cookieHeaderOf(jar) {
  return Object.keys(jar)
    .map((name) => `${name}=${jar[name]}`)
    .join('; ');
}

function headerOf(response, name) {
  const headers = (response && response.headers) || {};
  const key = Object.keys(headers).find((k) => k.toLowerCase() === name);
  return key ? headers[key] : undefined;
}

class Source {
  constructor() {
    this._genres = null;
    this._rated = null;
    this._session = null;
    this._signInProblem = null;
    this._loginFailedAt = 0;
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    try {
      if (!this._genres) {
        const json = await this._get(`${API_V1}/series/genres`);
        const seen = new Set();
        this._genres = (Array.isArray(json) ? json : [])
          .filter((g) => g && typeof g.slug === 'string' && g.slug && cleanText(g.name))
          .filter((g) => BLOCKED_GENRES.indexOf(g.slug.toLowerCase()) === -1)
          .filter((g) => (seen.has(g.slug) ? false : seen.add(g.slug)))
          .map((g) => ({ id: g.slug, label: genreLabel(g.name) }));
      }
      return this._genres;
    } catch (e) {
      console.error(`${NAME} getSearchTags failed: ` + (e && e.message));
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    const page = Math.max(1, (metadata && metadata.page) || 1);
    const query = cleanText(request && request.title);
    const wantedMedium = request && request.medium ? String(request.medium) : '';
    const tagIds = ((request && request.includedTags) || []).map((t) => t && t.id).filter(Boolean);
    const feed = FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0];

    if (CONFIG.medium === 'novel' && wantedMedium === 'comics') return { results: [], metadata: undefined };

    const pathFor = (p) => {
      if (query) return `${API_V1}/series/search?q=${encodeURIComponent(query)}&page=${p}&perPage=${PAGE_SIZE}`;
      const params = [`page=${p}`, `perPage=${PAGE_SIZE}`, `sort=${feed.id}`];
      if (tagIds.length) params.push(`genre=${encodeURIComponent(tagIds[0])}`);
      if (wantedMedium === 'novel') params.push('type=NOVEL');
      return `${API_V1}/series?${params.join('&')}`;
    };
    if (query && query.length < 2) return { results: [], metadata: undefined };

    const ratedLookup = this._ratedSlugs();
    if (query && wantedMedium === 'novel') return this._searchNovels(query, ratedLookup);
    const pagesToRead = query && wantedMedium ? MAX_FILTER_PAGES : 1;
    const results = [];
    let current = page;
    let next = 0;
    for (let read = 0; read < pagesToRead; read += 1) {
      const json = await this._get(pathFor(current));
      const rated = await ratedLookup;
      const list = Array.isArray(json && json.data) ? json.data : [];
      list
        .filter((s) => s && s.slug && !s.redirectUrl)
        .filter((s) => !wantedMedium || mediumOf(s) === wantedMedium)
        .forEach((s) => results.push(this._toPartial(s, rated)));
      next = json && json.next ? Number(json.next) || current + 1 : 0;
      if (!next || results.length >= MIN_FILTERED_RESULTS) break;
      current = next;
    }
    return { results, metadata: next ? { page: next } : undefined };
  }

  async _searchNovels(query, ratedLookup) {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const results = [];
    const rated = await ratedLookup;
    for (let p = 1; p <= 5; p += 1) {
      const json = await this._get(`${API_V1}/series?page=${p}&perPage=100&sort=latest&type=NOVEL`);
      const list = Array.isArray(json && json.data) ? json.data : [];
      list
        .filter((s) => s && s.slug && !s.redirectUrl && mediumOf(s) === 'novel')
        .filter((s) => {
          const text = `${s.title || ''} ${s.alternativeTitles || ''}`.toLowerCase();
          return words.every((w) => text.indexOf(w) !== -1);
        })
        .forEach((s) => results.push(this._toPartial(s, rated)));
      if (!json || !json.next) break;
    }
    return { results, metadata: undefined };
  }

  async getMangaDetails(mangaId) {
    const series = await this._get(`${API_V1}/series/${encodeURIComponent(mangaId)}`);
    this._assertReadable(series);
    const genres = Array.isArray(series.genres) ? series.genres : [];
    const people = [];
    [series.author, series.artist].forEach((field) => {
      String(field || '')
        .split(',')
        .map((p) => cleanText(p))
        .filter(Boolean)
        .forEach((p) => {
          if (people.indexOf(p) === -1) people.push(p);
        });
    });
    const status = mapStatus(series.status);
    const stats = series.stats || {};
    const info = {
      title: cleanText(series.title) || String(mangaId),
      image: absUrl(series.cover),
      desc: htmlLines(series.description).join('\n\n') || undefined,
      status,
      completed: status === 'COMPLETED',
      ageRating: ageRatingOfGenres(series),
      tags: genres.map((g) => genreLabel(g && g.name)).filter(Boolean),
      webURL: `${SITE_BASE}/series/${series.slug || mangaId}`,
      medium: mediumOf(series),
    };
    if (people.length) info.author = people.join(', ');
    const rating = Number(stats.averageRating || series.avgRating);
    if (rating > 0) info.rating = rating;
    if (Number(stats.chapterCount) > 0) info.chapters = Number(stats.chapterCount);
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const slug = encodeURIComponent(mangaId);
    const rows = [];
    let cursor = '';
    let more = true;
    for (let request = 0; more && request < MAX_CHAPTER_REQUESTS; request += 1) {
      const json = await this._get(
        `${API_V2}/series/${slug}/chapters?limit=${CHAPTER_PAGE}&sort=asc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
        { auth: true }
      );
      (Array.isArray(json && json.data) ? json.data : []).forEach((c) => rows.push(c));
      cursor = (json && json.nextCursor) || '';
      more = !!(json && json.hasMore) && !!cursor;
    }
    if (more) {
      console.warn(`${NAME}: ${mangaId} has more than ${MAX_CHAPTER_REQUESTS * CHAPTER_PAGE} chapters, the newest are not listed`);
    }

    const seen = new Set();
    const chapters = [];
    rows.forEach((c) => {
      if (!c || !c.slug || seen.has(c.slug)) return;
      seen.add(c.slug);
      const number = Number(c.number);
      const title = cleanText(c.title);
      const base = title ? (/^chapter\b/i.test(title) ? title : `Chapter ${c.number}: ${title}`) : `Chapter ${c.number}`;
      const chapter = {
        id: String(c.slug),
        chapterId: String(c.slug),
        name: c.requiresPurchase ? `${base} (Locked, ${coinsLabel(c)})` : base,
        number: Number.isFinite(number) ? number : 0,
      };
      const time = Date.parse(c.createdAt);
      if (Number.isFinite(time)) chapter.time = time;
      chapters.push(chapter);
    });
    chapters.sort((a, b) => b.number - a.number);
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const json = await this._get(
      `${API_V1}/series/${encodeURIComponent(mangaId)}/chapters/${encodeURIComponent(chapterId)}`,
      { auth: true }
    );
    const images = (Array.isArray(json && json.images) ? json.images : [])
      .filter((im) => im && im.url)
      .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0))
      .map((im) => absUrl(im.url));
    const lines = typeof (json && json.content) === 'string' ? htmlLines(json.content) : [];

    if (images.length > 0) return { id: chapterId, mangaId, pages: images };
    if (lines.length > 0) return { id: chapterId, mangaId, pages: [], text: lines.join('\n\n') };

    if (json && json.requiresPurchase) {
      const message = this._lockedMessage(json);
      if (json.series && String(json.series.type).toUpperCase() === 'NOVEL') {
        return { id: chapterId, mangaId, pages: [], text: message };
      }
      throw new Error(message);
    }
    throw new Error(`${NAME} returned no pages for this chapter`);
  }

  _toPartial(series, rated) {
    const manga = {
      mangaId: String(series.slug),
      title: cleanText(series.title) || String(series.slug),
      image: absUrl(series.cover),
      status: mapStatus(series.status),
      completed: String(series.status).toUpperCase() === 'COMPLETED',
      ageRating: rated && rated.has(String(series.slug)) ? 16 : 0,
      webURL: `${SITE_BASE}/series/${series.slug}`,
      medium: mediumOf(series),
    };
    const rating = Number(series.avgRating);
    if (rating > 0) manga.rating = rating;
    return manga;
  }

  _assertReadable(series) {
    if (!series || !series.slug) throw new Error(`${NAME}: no such series`);
    if (hasBlockedGenre(series)) throw new Error('This title is not available in this source.');
  }

  _lockedMessage(chapter) {
    const head = `This chapter is paid on ${NAME} (${coinsLabel(chapter)}).`;
    if (!this._credentials()) {
      return `${head} Chapters you have unlocked open here after you enter your ${NAME} email and password in this source's settings. Otherwise it opens on ${SITE_BASE} once it is bought, and the site makes it free later.`;
    }
    if (!this._session && this._signInProblem) {
      return `${head} Signing in failed (${this._signInProblem}). Check the email and password in this source's settings.`;
    }
    return `${head} The account signed in here has not unlocked it. Unlock it on ${SITE_BASE} and it will open here, or wait for the site to make it free.`;
  }

  async _ratedSlugs() {
    if (SUGGESTIVE_SLUGS.length === 0) return new Set();
    if (this._rated && Date.now() - this._rated.at < DAY_MS) return this._rated.slugs;
    const state = typeof App.createSourceStateManager === 'function' ? App.createSourceStateManager() : null;
    if (state) {
      try {
        const saved = await state.retrieve('rated');
        if (saved && Array.isArray(saved.slugs) && Date.now() - Number(saved.at) < DAY_MS) {
          this._rated = { at: Number(saved.at), slugs: new Set(saved.slugs) };
          return this._rated.slugs;
        }
      } catch (e) {
      }
    }
    try {
      const slugs = new Set();
      for (let i = 0; i < SUGGESTIVE_SLUGS.length; i += 1) {
        let page = 1;
        for (let guard = 0; page && guard < 5; guard += 1) {
          const json = await this._get(`${API_V1}/series?genre=${SUGGESTIVE_SLUGS[i]}&perPage=100&page=${page}`);
          (Array.isArray(json && json.data) ? json.data : []).forEach((s) => s && s.slug && slugs.add(String(s.slug)));
          page = json && json.next ? Number(json.next) : 0;
        }
      }
      this._rated = { at: Date.now(), slugs };
      if (state) {
        try {
          await state.store('rated', { at: this._rated.at, slugs: Array.from(slugs) });
        } catch (e) {
        }
      }
      return slugs;
    } catch (e) {
      console.warn(`${NAME}: could not read the rated titles, ratings are missing for now: ` + (e && e.message));
      return new Set();
    }
  }

  _credentials() {
    const email = cleanText(App.getSourceSetting('email'));
    const password = String(App.getSourceSetting('password') || '');
    return email && password ? { email, password } : null;
  }

  _state() {
    return typeof App.createSourceStateManager === 'function' ? App.createSourceStateManager() : null;
  }

  async _saveSession() {
    const state = this._state();
    if (!state || !this._session) return;
    try {
      await state.store('session', { email: this._session.email, jar: this._session.jar });
    } catch (e) {
    }
  }

  async _sessionCookie(force) {
    const account = this._credentials();
    if (!account) {
      this._session = null;
      return null;
    }
    if (!force) {
      if (this._session && this._session.email === account.email) return cookieHeaderOf(this._session.jar) || null;
      const state = this._state();
      if (state) {
        try {
          const saved = await state.retrieve('session');
          if (saved && saved.email === account.email && saved.jar && Object.keys(saved.jar).length > 0) {
            this._session = { email: saved.email, jar: saved.jar };
            return cookieHeaderOf(this._session.jar);
          }
        } catch (e) {
        }
      }
    }
    if (this._loginFailedAt && Date.now() - this._loginFailedAt < LOGIN_RETRY_MS) return null;
    return this._login(account);
  }

  async _login(account) {
    this._session = null;
    let response;
    try {
      response = await App.createRequestManager({ rateLimit: { requestsPerSecond: 2 } }).schedule(
        App.createRequest({
          url: `${API_V1}/auth/login`,
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            Origin: SITE_BASE,
            Referer: `${SITE_BASE}/`,
          },
          body: JSON.stringify({ email: account.email, password: account.password }),
        })
      );
    } catch (e) {
      this._fail(`could not reach the site: ${e && e.message}`);
      return null;
    }
    if (response.status < 200 || response.status >= 300) {
      this._fail(this._reasonOf(response, response.status === 401 || response.status === 400 ? 'the email or password was refused' : `HTTP ${response.status}`));
      return null;
    }
    const jar = {};
    mergeCookies(jar, headerOf(response, 'set-cookie'));
    if (Object.keys(jar).length === 0) {
      this._fail('the site answered but sent no session');
      return null;
    }
    this._session = { email: account.email, jar };
    this._signInProblem = null;
    this._loginFailedAt = 0;
    await this._saveSession();
    return cookieHeaderOf(jar);
  }

  _fail(problem) {
    this._signInProblem = problem;
    this._loginFailedAt = Date.now();
    console.warn(`${NAME}: sign in failed: ${problem}`);
  }

  _reasonOf(response, fallback) {
    try {
      const body = parseJsonBody(response.data);
      const message = Array.isArray(body.message) ? body.message.join(', ') : body.message;
      if (message) return cleanText(message);
    } catch (e) {
    }
    return fallback;
  }

  async _refreshSession() {
    if (!this._session) return null;
    try {
      const response = await App.createRequestManager({ rateLimit: { requestsPerSecond: 2 } }).schedule(
        App.createRequest({
          url: `${API_V1}/auth/refresh`,
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            Origin: SITE_BASE,
            Referer: `${SITE_BASE}/`,
            Cookie: cookieHeaderOf(this._session.jar),
          },
          body: '{}',
        })
      );
      if (response.status < 200 || response.status >= 300) return null;
      mergeCookies(this._session.jar, headerOf(response, 'set-cookie'));
      await this._saveSession();
      return cookieHeaderOf(this._session.jar);
    } catch (e) {
      return null;
    }
  }

  async _send(url, cookie) {
    const manager = App.createRequestManager({ rateLimit: { requestsPerSecond: 2 } });
    const headers = { Accept: 'application/json' };
    if (cookie) headers.Cookie = cookie;
    return manager.schedule(App.createRequest({ url, method: 'GET', headers }));
  }

  async _get(url, options) {
    let cookie = options && options.auth ? await this._sessionCookie(false) : null;
    let response = await this._send(url, cookie);
    if (cookie && (response.status === 401 || response.status === 403)) {
      cookie = (await this._refreshSession()) || (await this._sessionCookie(true));
      response = await this._send(url, cookie);
    }
    if (cookie && this._session && mergeCookies(this._session.jar, headerOf(response, 'set-cookie'))) {
      await this._saveSession();
    }
    if (response.status < 200 || response.status >= 300) {
      let reason = '';
      try {
        const body = parseJsonBody(response.data);
        const message = Array.isArray(body.message) ? body.message.join(', ') : body.message;
        if (message) reason = ` (${message})`;
      } catch (e) {
        reason = '';
      }
      throw new Error(`${NAME} HTTP ${response.status}${reason}`);
    }
    return parseJsonBody(response.data);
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
