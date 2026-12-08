const API_BASE = 'https://api.asurascans.com/api';
const SITE_BASE = 'https://asurascans.com';
const PAGE_SIZE = 20;

const NOVEL_PREFIX = 'novel:';

const NOVEL_SORTS = {
  latest: undefined,
  popular: 'popular',
  rating: 'rating',
  newest: 'newest',
  title: 'title',
};

const SESSION_KEY = 'session';
const SESSION_MAX_AGE_MS = 6 * 60 * 60 * 1000;
const SIGN_IN_RETRY_MS = 60 * 1000;

const STAFF_ROLES = ['staff', 'moderator', 'uploader', 'admin'];
const PAID_ROLES = { comics: ['premium', 'mythic'], novel: ['mythic'] };

function sessionUnlocksAll(session, medium) {
  const role = session.role || 'user';
  if (STAFF_ROLES.indexOf(role) !== -1) return true;
  if (PAID_ROLES[medium].indexOf(role) !== -1 && session.premiumUntil) {
    return Date.parse(session.premiumUntil) > Date.now();
  }
  return false;
}

function parseJSONOrNull(text) {
  try {
    return JSON.parse(text);
  } catch (e) {
    return null;
  }
}

function lockedNovelText(shardCost, account, problem) {
  const price = shardCost > 0 ? ` (${shardCost} shards)` : '';
  const head = `This chapter is locked on Asura Scans${price}.`;
  if (account === 'failed') {
    return `${head} Signing in failed${problem ? ` (${problem})` : ''}. Check the email and password in this source's settings.`;
  }
  if (account === 'signed-in') {
    return `${head} The account signed in here has not unlocked it. Unlock it with shards on asurascans.com, or subscribe to Asura+ Mythic (Premium does not include novels), and it will open here.`;
  }
  return `${head} If your account has Asura+ Mythic or has unlocked this chapter, enter its email and password in this source's settings. Otherwise open it on asurascans.com.`;
}

const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15';

function qs(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

class Source {
  getSourceFeeds() {
    return [
      { id: 'latest', name: 'Latest' },
      { id: 'popular', name: 'Popular' },
      { id: 'rating', name: 'Top Rated' },
      { id: 'newest', name: 'Newest' },
      { id: 'title', name: 'A–Z' },
    ];
  }

  async getSearchTags() {
    try {
      const json = await this.requestJSON(`${API_BASE}/genres`);
      return (json.data || [])
        .map((g) => ({ id: g.slug, label: g.name }))
        .sort((a, b) => a.label.localeCompare(b.label));
    } catch (e) {
      console.error('AsuraScans getSearchTags failed:', e);
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    const query = (request && request.title) || '';
    const asked = request && request.feed;
    const feed = this.getSourceFeeds().some((f) => f.id === asked) ? asked : 'latest';
    const tagIds = ((request && request.includedTags) || [])
      .map((t) => t.id)
      .filter(Boolean);
    const page = (metadata && metadata.page) || 1;

    const offset = (page - 1) * PAGE_SIZE;
    const params = { limit: PAGE_SIZE, offset };
    if (tagIds.length) params.genres = tagIds.join(',');

    if ((request && request.medium) === 'novel') {
      return this.searchNovels(query, feed, params, offset, page);
    }

    let url;
    if (query) {
      params.q = query;
      url = `${API_BASE}/search?${qs(params)}`;
    } else {
      params.sort = feed;
      url = `${API_BASE}/series?${qs(params)}`;
    }

    const json = await this.requestJSON(url);
    const data = json.data || [];
    const results = data.map((s) => this.toPartialManga(s));
    const total = json.meta && typeof json.meta.total === 'number' ? json.meta.total : 0;
    const hasMore = data.length > 0 && offset + data.length < total;
    return { results, metadata: hasMore ? { page: page + 1 } : undefined };
  }

  async searchNovels(query, feed, params, offset, page) {
    const sort = Object.prototype.hasOwnProperty.call(NOVEL_SORTS, feed) ? NOVEL_SORTS[feed] : undefined;
    params.sort = sort;
    if (sort === 'title') params.order = 'asc';
    if (query) params.search = query;

    const json = await this.requestJSON(`${API_BASE}/novel-series?${qs(params)}`);
    const data = json.data || [];
    const total = json.meta && typeof json.meta.total === 'number' ? json.meta.total : 0;
    const hasMore = data.length > 0 && offset + data.length < total;
    return {
      results: data.map((s) => this.toPartialNovel(s)),
      metadata: hasMore ? { page: page + 1 } : undefined,
    };
  }

  async getMangaDetails(mangaId) {
    const ref = splitId(mangaId);
    if (ref.medium === 'novel') {
      const json = await this.fetchNovel(ref.slug);
      if (!json.series) throw new Error('novel not found');
      return this.toNovelInfo(json.series);
    }
    const json = await this.requestJSON(`${API_BASE}/series/${encodeURIComponent(mangaId)}`);
    const series = json.series || (json.data && json.data.series);
    if (!series) throw new Error('series not found');
    return this.toMangaInfo(series);
  }

  async getChapters(mangaId) {
    const ref = splitId(mangaId);
    if (ref.medium === 'novel') {
      try {
        const json = await this.fetchNovel(ref.slug);
        const readsAll = await this.unlocksAll('novel');
        return (json.chapters || []).map((c) => {
          const number = Number(c.number);
          const title = typeof c.title === 'string' ? c.title.trim() : '';
          const baseName = title ? `Chapter ${number} - ${title}` : `Chapter ${number}`;
          const locked = c.is_locked === true && !readsAll;
          const cost = Number(c.shard_cost);
          return {
            id: String(number),
            chapterId: String(number),
            name: locked ? `${baseName} (Locked, ${cost > 0 ? `${cost} shards` : 'premium'})` : baseName,
            number,
            time: c.published_at ? Date.parse(c.published_at) : undefined,
          };
        });
      } catch (e) {
        console.error('AsuraScans getChapters (novel) failed:', e);
        throw e;
      }
    }
    try {
      const json = await this.requestJSON(
        `${API_BASE}/series/${encodeURIComponent(mangaId)}/chapters`,
        { auth: true }
      );
      const readsAll = await this.unlocksAll('comics');
      return (json.data || []).map((c) => {
        const baseName = c.title || `Chapter ${c.number}`;
        const unlockAt = c.early_access_until ? Date.parse(c.early_access_until) : NaN;
        const locked =
          c.is_premium === true && Number.isFinite(unlockAt) && unlockAt > Date.now() && !readsAll;
        return {
          id: String(c.number),
          chapterId: String(c.number),
          name: locked ? `${baseName} (Locked, unlocks in ${formatUnlockIn(unlockAt)})` : baseName,
          number: Number(c.number),
          time: c.published_at ? Date.parse(c.published_at) : undefined,
        };
      });
    } catch (e) {
      console.error('AsuraScans getChapters failed:', e);
      throw e;
    }
  }

  async getChapterDetails(mangaId, chapterId) {
    const ref = splitId(mangaId);
    if (ref.medium === 'novel') {
      const json = await this.requestJSON(
        `${API_BASE}/novel-series/${encodeURIComponent(ref.slug)}/chapter/${encodeURIComponent(chapterId)}`,
        { auth: true }
      );
      const chapter = json.data && typeof json.data === 'object' ? json.data : json;
      if (chapter.is_locked === true) {
        const session = await this.getSession();
        const account = session ? 'signed-in' : this.signInProblem ? 'failed' : 'none';
        return {
          id: chapterId,
          mangaId,
          pages: [],
          text: lockedNovelText(Number(chapter.shard_cost), account, this.signInProblem),
        };
      }
      const text = novelHtmlToText(chapter.content_html);
      if (!text) throw new Error('AsuraScans: this chapter came back with no text');
      return { id: chapterId, mangaId, pages: [], text };
    }
    const json = await this.requestJSON(
      `${API_BASE}/series/${encodeURIComponent(mangaId)}/chapters/${encodeURIComponent(chapterId)}`,
      { auth: true }
    );
    const chapter = json.data && json.data.chapter;
    const pages = (chapter && chapter.pages) || [];
    return {
      id: chapterId,
      mangaId,
      pages: pages.map((p) => (typeof p === 'string' ? p : p.url)).filter(Boolean),
    };
  }

  async requestJSON(url, options) {
    const session = options && options.auth ? await this.getSession() : null;
    let response = await this.send(url, { token: session && session.accessToken });
    if (session && (response.status === 401 || response.status === 403)) {
      const renewed = await this.renewSession(session);
      response = await this.send(url, { token: renewed && renewed.accessToken });
    }
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`AsuraScans API HTTP ${response.status}`);
    }
    return JSON.parse(response.data);
  }

  async send(url, opts) {
    const manager = App.createRequestManager({});
    const headers = { 'User-Agent': UA, Accept: 'application/json' };
    if (opts && opts.token) headers.Authorization = `Bearer ${opts.token}`;
    if (opts && opts.body !== undefined) headers['Content-Type'] = 'application/json';
    const request = App.createRequest({
      url,
      method: opts && opts.body !== undefined ? 'POST' : 'GET',
      headers,
      body: opts && opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    return manager.schedule(request);
  }

  get state() {
    if (!this.stateManager) this.stateManager = App.createSourceStateManager();
    return this.stateManager;
  }

  async getSession() {
    const now = Date.now();
    if (this.sessionPromise && !(this.sessionFailedAt && now - this.sessionFailedAt > SIGN_IN_RETRY_MS)) {
      return this.sessionPromise;
    }
    this.sessionFailedAt = 0;
    this.sessionPromise = this.loadSession().then(
      (session) => {
        if (!session) this.sessionFailedAt = Date.now();
        return session;
      },
      (e) => {
        this.signInProblem = (e && e.message) || 'sign-in failed';
        this.sessionFailedAt = Date.now();
        console.error('AsuraScans sign-in failed:', this.signInProblem);
        return null;
      }
    );
    return this.sessionPromise;
  }

  async loadSession() {
    const email = String(App.getSourceSetting('email') || '').trim();
    const password = String(App.getSourceSetting('password') || '');
    this.signInProblem = null;
    if (!email || !password) return null;
    const saved = await this.state.retrieve(SESSION_KEY).catch(() => null);
    if (
      saved &&
      saved.email === email &&
      saved.accessToken &&
      Date.now() - (saved.savedAt || 0) < SESSION_MAX_AGE_MS
    ) {
      return saved;
    }
    return this.signIn(email, password);
  }

  async signIn(email, password) {
    const response = await this.send(`${API_BASE}/auth/login`, { body: { email, password } });
    const body = parseJSONOrNull(response.data) || {};
    if (response.status < 200 || response.status >= 300) {
      throw new Error(body.error || body.message || `HTTP ${response.status}`);
    }
    const data = body.data || body;
    if (!data.access_token) throw new Error('the site sent no token');
    const user = data.user || {};
    const session = {
      email,
      accessToken: data.access_token,
      refreshToken: data.refresh_token || null,
      role: user.role || 'user',
      premiumUntil: user.premium_until || null,
      savedAt: Date.now(),
    };
    await this.state.store(SESSION_KEY, session).catch(() => {});
    this.sessionPromise = Promise.resolve(session);
    return session;
  }

  async renewSession(session) {
    try {
      if (session.refreshToken) {
        const response = await this.send(`${API_BASE}/auth/refresh`, {
          body: { refresh_token: session.refreshToken },
        });
        const body = parseJSONOrNull(response.data) || {};
        const data = body.data || body;
        if (response.status >= 200 && response.status < 300 && data.access_token) {
          const renewed = Object.assign({}, session, {
            accessToken: data.access_token,
            refreshToken: data.refresh_token || session.refreshToken,
            savedAt: Date.now(),
          });
          await this.state.store(SESSION_KEY, renewed).catch(() => {});
          this.sessionPromise = Promise.resolve(renewed);
          return renewed;
        }
      }
      const email = String(App.getSourceSetting('email') || '').trim();
      const password = String(App.getSourceSetting('password') || '');
      return email && password ? await this.signIn(email, password) : null;
    } catch (e) {
      this.signInProblem = (e && e.message) || 'sign-in failed';
      console.error('AsuraScans token renewal failed:', this.signInProblem);
      return null;
    }
  }

  async unlocksAll(medium) {
    const session = await this.getSession();
    return !!session && sessionUnlocksAll(session, medium);
  }

  fetchNovel(slug) {
    const now = Date.now();
    const hit = novelFetches.get(slug);
    if (hit && now - hit.at < NOVEL_SHARE_MS) return hit.promise;
    if (novelFetches.size >= 4) novelFetches.clear();
    const promise = this.requestJSON(`${API_BASE}/novel-series/${encodeURIComponent(slug)}`, {
      auth: true,
    }).catch((e) => {
      novelFetches.delete(slug);
      throw e;
    });
    novelFetches.set(slug, { at: now, promise });
    return promise;
  }

  toPartialNovel(s) {
    return {
      mangaId: NOVEL_PREFIX + s.slug,
      title: cleanTitle(s.title),
      image: s.cover_url,
      author: s.author || undefined,
      summary: htmlToText(s.description),
      tags: (s.genres || []).filter((g) => typeof g === 'string'),
      webURL: `${SITE_BASE}/novels/${s.slug}`,
      medium: 'novel',
      rating: typeof s.rating === 'number' ? s.rating : undefined,
      views: typeof s.view_count === 'number' ? s.view_count : undefined,
      chapters: typeof s.chapter_count === 'number' ? s.chapter_count : undefined,
      completed: isCompletedStatus(s.status),
    };
  }

  toNovelInfo(s) {
    return {
      mangaInfo: {
        title: cleanTitle(s.title),
        image: s.cover_url,
        author: s.author || undefined,
        desc: htmlToText(s.description),
        status: mapStatus(s.status),
        tags: (s.genres || []).filter((g) => typeof g === 'string'),
        webURL: `${SITE_BASE}/novels/${s.slug}`,
        medium: 'novel',
        rating: typeof s.rating === 'number' ? s.rating : undefined,
        views: typeof s.view_count === 'number' ? s.view_count : undefined,
        chapters: typeof s.chapter_count === 'number' ? s.chapter_count : undefined,
        completed: isCompletedStatus(s.status),
      },
    };
  }

  toPartialManga(s) {
    return {
      mangaId: s.slug,
      title: cleanTitle(s.title),
      image: s.cover,
      author: [s.author, s.artist].filter(Boolean).join(' / ') || undefined,
      summary: htmlToText(s.description),
      tags: (s.genres || []).map((g) => g.name),
      webURL: s.public_url ? `${SITE_BASE}${s.public_url}` : undefined,
      medium: 'comics',
      rating: typeof s.rating === 'number' ? s.rating : undefined,
      chapters: typeof s.chapter_count === 'number' ? s.chapter_count : undefined,
      completed: isCompletedStatus(s.status),
      releaseDate: s.release_year ? String(s.release_year) : undefined,
    };
  }

  toMangaInfo(s) {
    return {
      mangaInfo: {
        title: cleanTitle(s.title),
        image: s.cover,
        author: [s.author, s.artist].filter(Boolean).join(' / ') || undefined,
        desc: htmlToText(s.description),
        status: mapStatus(s.status),
        tags: (s.genres || []).map((g) => g.name),
        webURL: s.public_url ? `${SITE_BASE}${s.public_url}` : undefined,
        medium: 'comics',
        rating: typeof s.rating === 'number' ? s.rating : undefined,
        chapters: typeof s.chapter_count === 'number' ? s.chapter_count : undefined,
        completed: isCompletedStatus(s.status),
        releaseDate: s.release_year ? String(s.release_year) : undefined,
      },
    };
  }
}

const NOVEL_SHARE_MS = 8000;
const novelFetches = new Map();

function splitId(mangaId) {
  const id = String(mangaId);
  return id.startsWith(NOVEL_PREFIX)
    ? { medium: 'novel', slug: id.slice(NOVEL_PREFIX.length) }
    : { medium: 'comics', slug: id };
}

function cleanTitle(title) {
  return String(title || '').trim();
}

function mapStatus(status) {
  switch (String(status || '').toLowerCase()) {
    case 'ongoing':
      return 'ONGOING';
    case 'completed':
    case 'complete':
    case 'ended':
      return 'COMPLETED';
    case 'hiatus':
      return 'HIATUS';
    case 'cancelled':
    case 'dropped':
    case 'axed':
      return 'CANCELLED';
    default:
      return 'UNKNOWN';
  }
}

function isCompletedStatus(status) {
  const s = String(status || '').toLowerCase();
  return s === 'completed' || s === 'complete' || s === 'ended';
}

function formatUnlockIn(unlockAtMs) {
  const totalMinutes = Math.ceil((unlockAtMs - Date.now()) / 60000);
  if (totalMinutes <= 0) return 'moments';
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0 && minutes > 0) return `${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h`;
  return `${minutes}m`;
}

const KNOWN_TAG_RE =
  /^<\/?(p|br|strong|em|b|i|u|s|span|div|li|ul|ol|a|h[1-6]|blockquote|sup|sub|hr|img)(?:[\s/>]|$)/i;

function escapeStrayAngleBrackets(html) {
  let out = '';
  for (let i = 0; i < html.length; i++) {
    if (html[i] === '<' && !KNOWN_TAG_RE.test(html.slice(i, i + 16))) {
      out += '&lt;';
    } else {
      out += html[i];
    }
  }
  return out;
}

function htmlToText(html) {
  if (!html) return '';
  const $ = cheerio.load(escapeStrayAngleBrackets(String(html)));
  $('br').each((_, el) => {
    $(el).replaceWith('\n');
  });
  $('p, div, li').each((_, el) => {
    const isParagraph = el.tagName && el.tagName.toLowerCase() === 'p';
    $(el).append(isParagraph ? '\n\n' : '\n');
  });
  return $.root()
    .text()
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function novelHtmlToText(html) {
  if (!html || typeof html !== 'string') return '';
  const $ = cheerio.load(escapeStrayAngleBrackets(html));
  $('br').each((_, el) => {
    $(el).replaceWith('\n');
  });
  $('p, div, h1, h2, h3, h4, h5, h6, blockquote, li').each((_, el) => {
    $(el).append('\n\n');
  });
  const paragraphs = [];
  for (const block of $.root().text().split(/\n\s*\n+/)) {
    let text = block.replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim();
    text = text.replace(/\s*(?:=\s*){3,}$/, '').trim();
    if (!text) continue;
    if (text.indexOf('*') !== -1 && /^[*\s]+$/.test(text)) {
      paragraphs.push('* * *');
      continue;
    }
    text = text.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\*([^*]+)\*/g, '$1').trim();
    if (text) paragraphs.push(text);
  }
  return paragraphs.join('\n\n');
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      match: (u) => /cdn\.asurascans\.com\/asura-images\/covers\/[^/?]+\.[0-9a-f]{6}\.webp$/.test(u),
      low: (u) => u.replace(/\.webp$/, '-400.webp'),
    },
  ];
  const hostOf = (u) => (/^https?:\/\/([^/?#]+)/i.exec(u) || [])[1];
  const made = new Set();
  const swap = (url, level, kind) => {
    if (typeof url !== 'string' || made.has(level + url)) return url;
    let out = url;
    for (const rule of RULES) {
      if (rule[level] && (!rule.hosts || rule.hosts.includes(hostOf(out))) && rule.match(out)) out = rule[level](out, kind);
    }
    if (out !== url) made.add(level + out);
    return out;
  };
  const resize = (item, level) => {
    if (!item) return item;
    const copy = Object.assign({}, item);
    if (copy.image) copy.image = swap(copy.image, level, 'image');
    if (copy.backdrop) copy.backdrop = swap(copy.backdrop, level, 'backdrop');
    return copy;
  };
  const wrap = (name, apply) => {
    const original = Source.prototype[name];
    Source.prototype[name] = async function (...args) {
      const result = await original.apply(this, args);
      const level = App.getSourceSetting('coverQuality');
      return result && (level === 'low' || level === 'high') ? apply(result, level) : result;
    };
  };
  wrap('getSearchResults', (result, level) =>
    Array.isArray(result.results) ? Object.assign({}, result, { results: result.results.map((item) => resize(item, level)) }) : result);
  wrap('getMangaDetails', (result, level) =>
    result.mangaInfo ? Object.assign({}, result, { mangaInfo: resize(result.mangaInfo, level) }) : result);
})();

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
