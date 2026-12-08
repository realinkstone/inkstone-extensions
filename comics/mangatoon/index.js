const SITE_BASE = 'https://mangatoon.mobi';
const H5_BASE = 'https://h5.mangatoon.mobi';

const SESSION_KEY = 'session';
const SESSION_MAX_AGE_MS = 6 * 60 * 60 * 1000;
const SIGN_IN_RETRY_MS = 60 * 1000;
const REBIND_MIN_GAP_MS = 60 * 1000;

const SIGNED_OUT_MARKER = /<a href='\/contribute\/index'>Log In<\/a>/;
const LOGIN_FORM_MARKER = /id="btn-email-login"/;

function randomSessionId() {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let id = '';
  for (let i = 0; i < 26; i++) id += chars.charAt(Math.floor(Math.random() * chars.length));
  return id;
}

function formEncode(fields) {
  return Object.keys(fields)
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(fields[k]))}`)
    .join('&');
}

function parseJSONOrNull(text) {
  try {
    return JSON.parse(text);
  } catch (e) {
    return null;
  }
}
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const LANGUAGES = ['en', 'es'];

function lang() {
  const value = App.getSourceSetting('language');
  return LANGUAGES.includes(value) ? value : 'en';
}

const PAGE_SIZE = 18;
const FEED_SORT = { hottest: 0, updated: 1, completed: 2 };

function cleanText(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

function normalizeWhitespace(text) {
  return (text || '').replace(/[ \t]+/g, ' ').trim();
}

function parseAbbreviatedCount(text) {
  const m = (text || '').match(/([\d,.]+)\s*([KMB])?/i);
  if (!m) return undefined;
  const n = parseFloat(m[1].replace(/,/g, ''));
  if (Number.isNaN(n)) return undefined;
  const mult = { K: 1e3, M: 1e6, B: 1e9 }[(m[2] || '').toUpperCase()] || 1;
  return Math.round(n * mult);
}

function mapStatus(text) {
  const s = (text || '').toLowerCase();
  if (s.includes('complet') || s.includes('termin') || s.includes('finaliz')) return 'COMPLETED';
  if (s.includes('hiatus') || s.includes('pausa')) return 'HIATUS';
  if (s.includes('cancel') || s.includes('drop')) return 'CANCELLED';
  if (s.includes('going') || s.includes('curso') || s.includes('actualiz')) return 'ONGOING';
  return 'UNKNOWN';
}

function undoAddslashes(str) {
  return str.replace(/\\(.)/g, (_, c) => (c === '0' ? ' ' : c));
}

function extractEpisodes(html) {
  const m = /data\s*=\s*JSON\.parse\('([\s\S]*?)'\);/.exec(html);
  if (!m) {
    if (/contributor-app-read/.test(html)) {
      console.warn(
        'Mangatoon: this title is Contributor-only content with no web-readable episode list (app-only); returning an empty chapter list'
      );
      return [];
    }
    const message = 'Mangatoon: the embedded `data = JSON.parse(...)` episode block is missing from this page';
    console.error(message);
    throw new Error(message);
  }
  let arr;
  try {
    arr = JSON.parse(undoAddslashes(m[1]));
  } catch (e) {
    console.error('Mangatoon: embedded episode JSON failed to parse after undoing addslashes:', e);
    throw e;
  }
  if (!Array.isArray(arr)) {
    const message = `Mangatoon: embedded episode data parsed to ${typeof arr}, not an array`;
    console.error(message);
    throw new Error(message);
  }
  return arr;
}

function parseOpenAt(dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr || '');
  if (!m) return undefined;
  return Date.UTC(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
}

function chapterDisplayName(ep) {
  const base = (ep.title && cleanText(ep.title)) || `${lang() === 'es' ? 'Capítulo' : 'Episode'} ${ep.weight}`;
  return ep.is_fee ? `${base} (${lang() === 'es' ? 'Bloqueado, monedas' : 'Locked, Coins'})` : base;
}

function extractContentId(href) {
  const m = /content_id=(\d+)/.exec(href || '');
  return m ? m[1] : undefined;
}

function parseGridItem($, el, opts) {
  const $a = $(el).is('a') ? $(el) : $(el).find('a').first();
  const href = $a.attr('href') || '';
  const mangaId = extractContentId(href);
  if (!mangaId) return null;

  const image = ($(el).find('.comics-image img, .content-image img').first().attr('data-src') || '').trim();
  const titleFromNode = cleanText($(el).find(opts.titleSel).first().text());
  const title = titleFromNode || cleanText($(el).find('img').first().attr('alt')) || undefined;

  const tagsText = cleanText($(el).find(opts.tagsSel).first().text());
  const tags = tagsText ? tagsText.split('/').map((t) => t.trim()).filter(Boolean) : [];

  const manga = { mangaId, title, image, tags, webURL: href, medium: 'comics' };

  const chaptersText = cleanText($(el).find('.open-episode-count').first().text());
  const chapMatch = /(\d+)/.exec(chaptersText);
  if (chapMatch) manga.chapters = parseInt(chapMatch[1], 10);

  const viewsText = cleanText($(el).find('.watch-count').first().text());
  const views = parseAbbreviatedCount(viewsText);
  if (views !== undefined) manga.views = views;

  return manga;
}

class Source {
  getSourceFeeds() {
    return [
      { id: 'hottest', name: 'Hottest' },
      { id: 'updated', name: 'Updated' },
      { id: 'completed', name: 'Completed' },
    ];
  }

  async getSearchTags() {
    const html = await this.requestHTML(`${SITE_BASE}/${lang()}/genre/comic`);
    const $ = cheerio.load(html);
    const tags = [];
    const seen = new Set();
    $('a.channel-a').each((_, el) => {
      const href = $(el).attr('href') || '';
      const m = /^\/[a-z-]+\/genre\/category\/(\d+)\/0$/.exec(href);
      if (!m) return;
      const id = m[1];
      if (id === '0' || seen.has(id)) return;
      const label = cleanText($(el).find('span').first().text());
      if (!label) return;
      seen.add(id);
      tags.push({ id, label });
    });
    return tags;
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'comics') {
      return { results: [] };
    }

    const title = ((request && request.title) || '').trim();
    const page = (metadata && metadata.page) || 1;

    if (title) {
      if (page > 1) return { results: [] };

      const url = `${SITE_BASE}/${lang()}/search?word=${encodeURIComponent(title)}`;
      const html = await this.requestHTML(url, { allow404: true });
      if (!html) return { results: [] };

      const $ = cheerio.load(html);
      const results = [];
      $('.comics-result .recommend-item').each((_, el) => {
        const item = parseGridItem($, el, {
          titleSel: '.recommend-comics-title span',
          tagsSel: '.comics-type span',
        });
        if (item) results.push(item);
      });
      return { results };
    }

    const includedTags = (request && request.includedTags) || [];
    const tagId = includedTags[0] && includedTags[0].id ? String(includedTags[0].id) : '0';
    const feedId = (request && request.feed) || 'hottest';
    const sort = FEED_SORT[feedId] !== undefined ? FEED_SORT[feedId] : 0;

    const url = `${SITE_BASE}/${lang()}/genre/category/${encodeURIComponent(tagId)}/${sort}?page=${page}`;
    const html = await this.requestHTML(url, { allow404: true });
    if (!html) return { results: [] };

    const $ = cheerio.load(html);
    const results = [];
    $('.genre-content .items > a').each((_, el) => {
      const item = parseGridItem($, el, {
        titleSel: '.content-info .content-title-2 span',
        tagsSel: '.content-info .tags span',
      });
      if (item) results.push(item);
    });

    const hasNext = results.length >= PAGE_SIZE;
    return { results, metadata: hasNext ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const url = `${SITE_BASE}/${lang()}/x?content_id=${encodeURIComponent(mangaId)}`;
    const html = await this.requestHTML(url, { auth: true });
    const $ = cheerio.load(html);

    const title = cleanText($('.detail-title').first().text());

    const detailImg = ($('.detail-img img').first().attr('src') || '').trim();
    const ogImage = ($('meta[property="og:image"]').attr('content') || '').trim();
    const image = detailImg || ogImage;

    const status = mapStatus($('.detail-status').first().text());

    const tags = [];
    $('.detail-tags-info a').each((_, el) => {
      const t = cleanText($(el).text());
      if (t) tags.push(t);
    });

    const authorRaw = cleanText($('.detail-author-name').first().text());
    const author = authorRaw.replace(/^(Author Name|nombre de autor):\s*/i, '').trim() || undefined;

    const $descEl = $('.detail-description-short').first().clone();
    $descEl.find('br').replaceWith('\n');
    const desc = normalizeWhitespace($descEl.text());

    const views = parseAbbreviatedCount($('.view-count').first().text());
    const ratingText = cleanText($('.detail-score-points').first().text());
    const rating = ratingText ? parseFloat(ratingText) : undefined;

    const ogUrl = ($('meta[property="og:url"]').attr('content') || '').trim();

    const mangaInfo = {
      mangaId,
      title: title || mangaId,
      image,
      author,
      desc,
      status,
      tags,
      webURL: ogUrl || url,
      medium: 'comics',
    };
    if (views !== undefined) mangaInfo.views = views;
    if (rating !== undefined && !Number.isNaN(rating)) mangaInfo.rating = rating;

    return { mangaInfo };
  }

  async getChapters(mangaId) {
    const url = `${SITE_BASE}/${lang()}/x?content_id=${encodeURIComponent(mangaId)}`;
    const html = await this.requestHTML(url, { auth: true });
    const episodes = extractEpisodes(html);

    return episodes.map((ep) => {
      const chapter = {
        id: String(ep.id),
        name: chapterDisplayName(ep),
        number: ep.weight,
      };
      const time = parseOpenAt(ep.open_at);
      if (time !== undefined) chapter.time = time;
      return chapter;
    });
  }

  async getChapterDetails(mangaId, chapterId) {
    const url = `${SITE_BASE}/${lang()}/watch/${encodeURIComponent(mangaId)}/${encodeURIComponent(chapterId)}`;
    const html = await this.requestHTML(url, { auth: true });
    const $ = cheerio.load(html);

    const pages = [];
    $('.pictures .lazyload_img_box img.lazyload_img').each((_, el) => {
      const src = ($(el).attr('data-src') || '').trim();
      if (/^https?:\/\//.test(src)) pages.push(src);
    });

    return { id: chapterId, mangaId, pages };
  }

  async requestHTML(url, opts) {
    const session = opts && opts.auth ? await this.getSession() : null;
    let response = await this.send(url, { sid: session && session.sid });
    if (session && typeof response.data === 'string' && SIGNED_OUT_MARKER.test(response.data)) {
      const renewed = await this.renewSession(session);
      if (renewed) response = await this.send(url, { sid: renewed.sid });
    }
    if (opts && opts.allow404 && response.status === 404) return null;
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`HTTP ${response.status}`);
    }
    return response.data;
  }

  async send(url, opts) {
    const manager = App.createRequestManager({});
    const headers = { 'User-Agent': UA };
    if (opts && opts.sid) headers.Cookie = `PHPSESSID=${opts.sid}`;
    const posting = opts && opts.form;
    if (posting) headers['Content-Type'] = 'application/x-www-form-urlencoded';
    const request = App.createRequest({
      url,
      method: posting ? 'POST' : 'GET',
      headers,
      body: posting ? formEncode(opts.form) : undefined,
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
        console.error('Mangatoon sign-in failed:', (e && e.message) || e);
        this.sessionFailedAt = Date.now();
        return null;
      }
    );
    return this.sessionPromise;
  }

  async loadSession() {
    const email = String(App.getSourceSetting('email') || '').trim();
    const password = String(App.getSourceSetting('password') || '');
    if (!email || !password) return null;
    const saved = await this.state.retrieve(SESSION_KEY).catch(() => null);
    if (
      saved &&
      saved.email === email &&
      saved.token &&
      saved.sid &&
      Date.now() - (saved.savedAt || 0) < SESSION_MAX_AGE_MS
    ) {
      return saved;
    }
    return this.signIn(email, password);
  }

  async signIn(email, password) {
    const response = await this.send(`${H5_BASE}/users/emailLogin`, { form: { email, pwd: password } });
    const body = parseJSONOrNull(response.data) || {};
    if (response.status < 200 || response.status >= 300 || body.status !== 'success' || !body.access_token) {
      throw new Error(`the email or password was refused (HTTP ${response.status})`);
    }
    const sid = randomSessionId();
    await this.bindSession(body.access_token, sid);
    const session = { email, token: body.access_token, sid, savedAt: Date.now() };
    await this.state.store(SESSION_KEY, session).catch(() => {});
    this.sessionPromise = Promise.resolve(session);
    return session;
  }

  async bindSession(token, sid) {
    const response = await this.send(`${SITE_BASE}/passport/login?&_token=${encodeURIComponent(token)}`, { sid });
    if (typeof response.data === 'string' && LOGIN_FORM_MARKER.test(response.data)) {
      throw new Error('the site did not accept the sign-in token');
    }
  }

  async renewSession(session) {
    const now = Date.now();
    if (this.lastRebindAt && now - this.lastRebindAt < REBIND_MIN_GAP_MS) return null;
    this.lastRebindAt = now;
    try {
      try {
        await this.bindSession(session.token, session.sid);
        return session;
      } catch (e) {
        const email = String(App.getSourceSetting('email') || '').trim();
        const password = String(App.getSourceSetting('password') || '');
        return email && password ? await this.signIn(email, password) : null;
      }
    } catch (e) {
      console.error('Mangatoon session renewal failed:', (e && e.message) || e);
      return null;
    }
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
