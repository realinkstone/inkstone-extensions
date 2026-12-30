const SITE_BASE = 'https://mangak.io';
const API_BASE = 'https://api.mangak.io';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15';
const PAGE_SIZE = 24;
const COVER_REFERER = SITE_BASE + '/';

const EXPLICIT_GENRES = new Set(['hentai', 'smut', 'adult']);
const SUGGESTIVE_GENRES = new Set(['mature', 'ecchi']);

const FEEDS = [
  { id: 'popular', name: 'Most Followed' },
  { id: 'latest', name: 'Latest Updated' },
  { id: 'newest', name: 'Recently Added' },
  { id: 'rating', name: 'Highest Rating' },
  { id: 'views', name: 'Most Viewed' },
  { id: 'views_today', name: 'Trending Today' },
];

function cleanText(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

function qs(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

function mapStatus(text) {
  const s = String(text || '').toLowerCase();
  if (s === 'ongoing') return 'ONGOING';
  if (s === 'completed') return 'COMPLETED';
  if (s === 'hiatus') return 'HIATUS';
  if (s === 'cancelled' || s === 'canceled') return 'CANCELLED';
  return 'UNKNOWN';
}

function isBlockedTagName(name) {
  const n = cleanText(name).toLowerCase();
  return /loli|shota/.test(n) && n !== 'loli' && n !== 'shota';
}

function ageRatingFor(isAdult, contentRating, genres) {
  const slugs = (genres || []).map((g) => String((g && g.slug) || '').toLowerCase());
  if (!contentRating && slugs.length === 0 && isAdult !== true) return undefined;
  let age = 0;
  if (contentRating === 'suggestive') age = 16;
  if (slugs.some((s) => SUGGESTIVE_GENRES.has(s))) age = Math.max(age, 16);
  if (contentRating === 'erotica' || contentRating === 'pornographic') age = 18;
  if (slugs.some((s) => EXPLICIT_GENRES.has(s))) age = 18;
  if (isAdult === true) age = 18;
  return age;
}

function toPartialManga(item) {
  const manga = {
    mangaId: String(item.id),
    title: cleanText(item.name) || String(item.id),
    image: item.cover || undefined,
    referer: COVER_REFERER,
    status: mapStatus(item.status),
    ageRating: ageRatingFor(item.is_adult, item.content_rating, item.genres),
    medium: 'comics',
    webURL: SITE_BASE + (item.url || '/'),
  };
  manga.completed = manga.status === 'COMPLETED';
  if (typeof item.rating === 'number' && item.rating > 0) manga.rating = Math.round(item.rating * 20) / 10;
  return manga;
}

class Source {
  constructor() {
    this._titles = new Map();
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    try {
      const json = await this._json('/genres');
      const items = (json.data && json.data.items) || [];
      return items.filter((g) => g && g.slug && g.name).map((g) => ({ id: g.slug, label: g.name }));
    } catch (e) {
      console.error('MangaK getSearchTags failed: ' + (e && e.message));
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'comics') return { results: [] };
    const title = cleanText((request && request.title) || '').replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 50);
    const feed = FEEDS.find((f) => f.id === (request && request.feed)) ? request.feed : 'popular';
    const page = Math.max(1, (metadata && metadata.page) || 1);
    const included = ((request && request.includedTags) || []).map((t) => t && t.id).filter(Boolean);
    const excluded = ((request && request.excludedTags) || []).map((t) => t && t.id).filter(Boolean);

    const params = { page, limit: PAGE_SIZE, sort: title ? undefined : feed };
    if (title) params.q = title;
    if (included.length) params.genres = included.join(',');
    if (excluded.length) params.exclude = excluded.join(',');

    let json;
    try {
      json = await this._json('/titles/search?' + qs(params));
    } catch (e) {
      if (page > 1 && /maximum browsable depth/i.test(String(e && e.message))) return { results: [], metadata: undefined };
      throw e;
    }
    const data = json.data || {};
    const list = Array.isArray(data.items) ? data.items : [];
    const more = !!(data.pagination && data.pagination.has_next);
    return {
      results: list.filter((i) => i && i.id).map(toPartialManga),
      metadata: more && list.length > 0 ? { page: page + 1 } : undefined,
    };
  }

  async getMangaDetails(mangaId) {
    const t = await this._title(mangaId);
    const tagNames = (t.tags || []).map((x) => x && x.name).filter(Boolean);
    const genreNames = (t.genres || []).map((x) => x && x.name).filter(Boolean);
    if (tagNames.concat(genreNames).some(isBlockedTagName)) {
      throw new Error('MangaK does not serve this title: it carries a Lolicon or Shotacon style tag');
    }
    const people = [];
    []
      .concat(Array.isArray(t.authors) ? t.authors : [])
      .concat(Array.isArray(t.artists) ? t.artists : [])
      .forEach((p) => {
        const n = cleanText(p && p.name);
        if (n && people.indexOf(n) < 0) people.push(n);
      });
    const status = mapStatus(t.status);
    const info = {
      mangaId: String(t.id),
      title: cleanText(t.name) || String(t.id),
      image: t.cover || undefined,
      referer: COVER_REFERER,
      author: people.join(', ') || undefined,
      desc: typeof t.summary === 'string' ? t.summary.replace(/\r\n?/g, '\n').replace(/\\([-_*[\]().!#>+`~|{}])/g, '$1').trim() || undefined : undefined,
      status,
      completed: status === 'COMPLETED',
      tags: genreNames.concat(tagNames.filter((n) => genreNames.indexOf(n) < 0)),
      ageRating: ageRatingFor(t.is_adult, t.content_rating, t.genres),
      medium: 'comics',
      webURL: SITE_BASE + (t.url || '/'),
    };
    if (typeof t.rating === 'number' && t.rating > 0) info.rating = Math.round(t.rating * 20) / 10;
    if (t.release_date && /^\d{4}$/.test(String(t.release_date))) info.releaseDate = String(t.release_date);
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const json = await this._json(`/titles/${encodeURIComponent(mangaId)}/chapters`);
    const rows = (json.data && Array.isArray(json.data.chapters) ? json.data.chapters : []).filter((c) => c && c.id);
    const seen = new Set();
    const chapters = [];
    rows.forEach((c, i) => {
      const id = String(c.id);
      if (seen.has(id)) return;
      seen.add(id);
      const number = typeof c.number === 'number' ? c.number : rows.length - i;
      const chapter = { id, chapterId: id, name: cleanText(c.name) || `Chapter ${number}`, number };
      const time = Date.parse(c.updated_at);
      if (!Number.isNaN(time)) chapter.time = time;
      chapters.push(chapter);
    });
    chapters.sort((a, b) => a.number - b.number);
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const json = await this._json(`/titles/${encodeURIComponent(mangaId)}/chapters/${encodeURIComponent(chapterId)}`);
    const chapter = (json.data && json.data.chapter) || {};
    let pages = (Array.isArray(chapter.images) ? chapter.images : []).filter((u) => typeof u === 'string' && u);
    if (pages.length === 0 && Array.isArray(chapter.pages)) {
      pages = chapter.pages.map((p) => p && p.url).filter((u) => typeof u === 'string' && u);
    }
    if (pages.length === 0) throw new Error('MangaK returned no pages for this chapter');
    return { id: chapterId, mangaId, pages, referer: COVER_REFERER };
  }

  async _title(mangaId) {
    const hit = this._titles.get(mangaId);
    if (hit && Date.now() - hit.at < 60000) return hit.promise;
    const promise = this._json(`/titles/${encodeURIComponent(mangaId)}`).then((json) => {
      const t = json.data && json.data.title;
      if (!t || !t.id) throw new Error('MangaK: title not found');
      return t;
    });
    this._titles.set(mangaId, { at: Date.now(), promise });
    promise.catch(() => this._titles.delete(mangaId));
    return promise;
  }

  async _json(path) {
    const manager = App.createRequestManager({});
    const request = App.createRequest({
      url: API_BASE + path,
      method: 'GET',
      headers: { 'User-Agent': UA, Accept: 'application/json', Origin: SITE_BASE, Referer: SITE_BASE + '/' },
    });
    const response = await manager.schedule(request);
    let json = null;
    try {
      json = JSON.parse(response.data);
    } catch (e) {
      json = null;
    }
    if (response.status < 200 || response.status >= 300 || !json || json.success === false) {
      const why = json && json.message ? json.message : `HTTP ${response.status}`;
      throw new Error(`MangaK ${why} (${path.split('?')[0]})`);
    }
    return json;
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
