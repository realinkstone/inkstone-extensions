const SITE = 'https://justanime.to';
const API = 'https://core.justanime.to/api/manga';
const API_HEADERS = { Accept: 'application/json', Origin: SITE, Referer: SITE + '/manga' };

const FEEDS = [
  { id: 'popular', name: 'Popular', sort: 'popular' },
  { id: 'trending', name: 'Trending', sort: 'trending' },
  { id: 'rating', name: 'Top Rated', sort: 'rating' },
  { id: 'updated', name: 'Recently Updated', sort: 'updated' },
  { id: 'favourites', name: 'Most Favourited', sort: 'favourites' },
];

const GENRES = ['Action', 'Adventure', 'Comedy', 'Drama', 'Ecchi', 'Fantasy', 'Horror', 'Mahou Shoujo', 'Mecha', 'Music', 'Mystery', 'Psychological', 'Romance', 'Sci-Fi', 'Slice of Life', 'Sports', 'Supernatural', 'Thriller'];
const TYPES = [
  { id: 'type:MANGA', api: 'MANGA', label: 'Manga' },
  { id: 'type:MANHWA', api: 'MANHWA', label: 'Manhwa' },
  { id: 'type:MANHUA', api: 'MANHUA', label: 'Manhua' },
  { id: 'type:ONE_SHOT', api: 'ONE_SHOT', label: 'One-shot' },
];

const LANGUAGES = {
  en: 'English', es: 'Spanish', 'es-419': 'Spanish (Latin America)', 'pt-br': 'Portuguese (Brazil)', pt: 'Portuguese', fr: 'French', de: 'German', it: 'Italian', ru: 'Russian',
  pl: 'Polish', tr: 'Turkish', ar: 'Arabic', id: 'Indonesian', vi: 'Vietnamese', th: 'Thai', zh: 'Chinese', ko: 'Korean', cs: 'Czech', el: 'Greek', hi: 'Hindi', sv: 'Swedish',
  tl: 'Filipino', ro: 'Romanian', fa: 'Persian',
};

function pause(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function oneLine(text) {
  return String(text === undefined || text === null ? '' : text).replace(/\s+/g, ' ').trim();
}

function typeLabel(type) {
  const found = TYPES.find((t) => t.api === type);
  return found ? found.label : '';
}

function statusOf(status) {
  const s = String(status || '').toUpperCase();
  if (s === 'COMPLETED' || s === 'ONGOING' || s === 'HIATUS' || s === 'CANCELLED') return s;
  return 'UNKNOWN';
}

function coverOf(url, size) {
  const u = String(url || '');
  if (!/^https?:\/\//.test(u)) return '';
  return u.replace(/\/cover\/(large|medium|extraLarge)\//, `/cover/${size}/`);
}

function ageOf(genres) {
  const list = Array.isArray(genres) ? genres : [];
  if (!list.length) return 16;
  return list.some((g) => /^(ecchi|hentai|erotica|adult|smut|mature)$/i.test(oneLine(g))) ? 16 : 0;
}

function wantedLanguage() {
  const raw = oneLine(App.getSourceSetting('language')).toLowerCase();
  return /^[a-z]{2}(-[a-z0-9]{2,3})?$/.test(raw) ? raw : 'en';
}

function langName(code) {
  return LANGUAGES[code] || String(code || '').toUpperCase();
}

function chapterName(c, fallbackNumber) {
  const n = Number(c && c.number);
  const title = oneLine(c && c.title);
  const base = Number.isFinite(n) ? `Chapter ${n}` : oneLine(c && c.label) || `Chapter ${fallbackNumber}`;
  return title && title.toLowerCase() !== base.toLowerCase() ? `${base} - ${title}` : base;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    return GENRES.map((g) => ({ id: g, label: g })).concat(TYPES.map((t) => ({ id: t.id, label: t.label })));
  }

  async get(path) {
    let response = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      const url = `${API}${path}${attempt ? `${path.indexOf('?') >= 0 ? '&' : '?'}_r=${Date.now()}` : ''}`;
      try {
        response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: API_HEADERS }));
      } catch (e) {
        if (attempt === 1) throw e;
        await pause(700);
        continue;
      }
      if (response.status !== 429 && response.status !== 503 && response.status !== 504) return response;
      if (attempt === 0) await pause(1200);
    }
    return response;
  }

  async json(path) {
    const response = await this.get(path);
    if (response.status < 200 || response.status >= 300) throw new Error(`JustManga: HTTP ${response.status}`);
    try {
      return typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
    } catch (e) {
      throw new Error('JustManga answered something that is not JSON');
    }
  }

  cardOf(t) {
    const genres = Array.isArray(t.genres) ? t.genres.map(oneLine).filter(Boolean) : [];
    const tags = genres.slice();
    const type = typeLabel(t.type);
    if (type) tags.push(type);
    const card = {
      mangaId: String(t.id),
      title: oneLine(t.title),
      image: coverOf(t.cover, 'medium'),
      medium: 'comics',
      tags,
      ageRating: ageOf(genres),
    };
    const slug = oneLine(t.slug);
    if (slug) card.webURL = `${SITE}/manga/${t.id}/${slug}`;
    const author = Array.isArray(t.authors) ? t.authors.map(oneLine).filter(Boolean).join(', ') : '';
    if (author) card.author = author;
    return card;
  }

  async getSearchResults(request, metadata) {
    const query = oneLine(request && request.title);
    const page = Math.max(1, Number((metadata && metadata.page) || 1));
    const feed = FEEDS.find((f) => f.id === ((request && request.feed) || FEEDS[0].id)) || FEEDS[0];
    const included = (Array.isArray(request && request.includedTags) ? request.includedTags : []).map((t) => String((t && t.id) || t || ''));
    const type = TYPES.find((t) => included.indexOf(t.id) >= 0);
    const genre = GENRES.find((g) => included.indexOf(g) >= 0);
    let path = query ? `/search?q=${encodeURIComponent(query)}&page=${page}` : `/browse?page=${page}&sort=${feed.sort}`;
    if (query && request && request.feed && request.feed !== 'recent') path += `&sort=${feed.sort}`;
    if (genre) path += `&genre=${encodeURIComponent(genre)}`;
    if (type) path += `&type=${type.api}`;
    const response = await this.get(path);
    if (response.status === 502 && query) {
      const alive = await this.get('/genres');
      if (alive.status === 200) return { results: [] };
    }
    if (response.status < 200 || response.status >= 300) throw new Error(`JustManga: HTTP ${response.status}`);
    let body;
    try {
      body = typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
    } catch (e) {
      throw new Error('JustManga answered something that is not JSON');
    }
    const list = Array.isArray(body && body.results) ? body.results : [];
    const seen = new Set();
    const results = [];
    for (const t of list) {
      if (!t || t.id === undefined || t.id === null || !oneLine(t.title) || seen.has(String(t.id))) continue;
      seen.add(String(t.id));
      results.push(this.cardOf(t));
    }
    const more = !!(body && body.pagination && body.pagination.hasNextPage) && list.length > 0;
    return { results, metadata: more ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const response = await this.get(`/manga/${encodeURIComponent(mangaId)}`);
    if (response.status === 404) throw new Error('JustManga: title not found');
    if (response.status < 200 || response.status >= 300) throw new Error(`JustManga: HTTP ${response.status}`);
    let t;
    try {
      t = typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
    } catch (e) {
      throw new Error('JustManga answered something that is not JSON');
    }
    if (!t || !oneLine(t.title)) throw new Error('JustManga: title not found');
    const card = this.cardOf(t);
    const people = [];
    for (const name of [].concat(Array.isArray(t.authors) ? t.authors : [], Array.isArray(t.artists) ? t.artists : [])) {
      const n = oneLine(name);
      if (n && people.indexOf(n) < 0) people.push(n);
    }
    const info = {
      title: card.title,
      image: coverOf(t.cover, 'large'),
      desc: String(t.description || '').trim() || undefined,
      status: statusOf(t.status),
      tags: card.tags,
      author: people.join(', ') || undefined,
      webURL: card.webURL || SITE + '/manga',
      medium: 'comics',
      ageRating: card.ageRating,
    };
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const wanted = wantedLanguage();
    const response = await this.get(`/manga/${encodeURIComponent(mangaId)}/chapters?lang=${encodeURIComponent(wanted)}`);
    if (response.status === 404) {
      if (/no chapters/i.test(String(response.data || ''))) return [];
      throw new Error('JustManga: title not found');
    }
    if (response.status < 200 || response.status >= 300) throw new Error(`JustManga: HTTP ${response.status}`);
    let d;
    try {
      d = typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
    } catch (e) {
      throw new Error('JustManga answered something that is not JSON');
    }
    const list = Array.isArray(d && d.chapters) ? d.chapters : [];
    const source = oneLine(d && d.source) || 'auto';
    const lang = oneLine(d && d.lang).toLowerCase() || wanted;
    const fallback = lang !== wanted;
    const rows = [];
    const seen = new Set();
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      const key = oneLine(c && c.key);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const id = `${source}~${lang}~${key}`;
      const row = { id, chapterId: id, name: chapterName(c, i + 1) + (fallback ? ` (${langName(lang)})` : '') };
      const number = Number(c.number);
      if (c.number !== null && c.number !== undefined && Number.isFinite(number)) row.number = number;
      if (c.volume !== null && c.volume !== undefined && oneLine(c.volume)) row.volume = String(c.volume);
      const group = oneLine(c.group);
      if (group) row.group = group;
      const time = Date.parse(String(c.releasedAt || ''));
      if (Number.isFinite(time)) row.time = time;
      rows.push(row);
    }
    rows.sort((a, b) => (b.number === undefined ? -1 : b.number) - (a.number === undefined ? -1 : a.number) || (b.time || 0) - (a.time || 0));
    return rows;
  }

  async getChapterDetails(mangaId, chapterId) {
    const parts = String(chapterId).split('~');
    const hasShape = parts.length >= 3;
    const source = hasShape ? parts[0] : '';
    const lang = hasShape ? parts[1] : wantedLanguage();
    const key = hasShape ? parts.slice(2).join('~') : String(chapterId);
    let path = `/manga/${encodeURIComponent(mangaId)}/chapters/${encodeURIComponent(key)}/pages?lang=${encodeURIComponent(lang)}`;
    if (source && source !== 'auto') path += `&source=${encodeURIComponent(source)}`;
    const response = await this.get(path);
    if (response.status === 404) throw new Error('JustManga: chapter not found');
    if (response.status < 200 || response.status >= 300) throw new Error(`JustManga: HTTP ${response.status}`);
    let d;
    try {
      d = typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
    } catch (e) {
      throw new Error('JustManga answered something that is not JSON');
    }
    const rows = (Array.isArray(d && d.pages) ? d.pages : []).slice().sort((a, b) => Number(a.index) - Number(b.index));
    const pages = [];
    for (const p of rows) {
      const u = p && p.proxy ? `${API}/image?${p.proxy}` : oneLine(p && p.url);
      if (/^https?:\/\//.test(u)) pages.push(u);
    }
    if (!pages.length) throw new Error('JustManga has no pages for this chapter yet');
    return { id: chapterId, mangaId, pages };
  }
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      match: (u) => /anilist\.co\/file\/anilistcdn\/media\/(anime|manga)\/cover\/(small|medium|large)\//.test(u),
      low: (u) => u.replace(/\/cover\/(small|medium|large)\//, '/cover/medium/'),
      high: (u) => u.replace(/\/cover\/(small|medium|large)\//, '/cover/large/'),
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
