const SITE_BASE = 'https://toongrab.com';
const API_BASE = `${SITE_BASE}/api/manga`;
const PAGE_SIZE = 30;
const CHAPTER_PAGE_SIZE = 100;

const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15';

const SORTS = {
  latest: { sort: 'Latest Updates' },
  trending: { sort: 'trending', period: 'day' },
  trendingWeek: { sort: 'trending', period: 'week' },
  popular: { sort: 'Most Popular' },
  rating: { sort: 'Highest Rating' },
  new: { sort: 'Newest Added' },
};

function qs(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

function coverUrl(url, width) {
  if (!url) return undefined;
  return `${SITE_BASE}/_next/image?url=${encodeURIComponent(url)}&w=${width}&q=75`;
}

function mapStatus(status) {
  switch (String(status || '').toLowerCase()) {
    case 'ongoing':
      return 'ONGOING';
    case 'completed':
      return 'COMPLETED';
    case 'hiatus':
      return 'HIATUS';
    default:
      return 'UNKNOWN';
  }
}

function rating10(value) {
  return typeof value === 'number' && value > 0 ? Math.round(value * 20) / 10 : undefined;
}

function numberText(n) {
  return String(n);
}

function toPartialManga(item) {
  return {
    mangaId: item.slug,
    title: item.title,
    image: coverUrl(item.coverUrl, 384),
    status: mapStatus(item.status),
    completed: String(item.status || '').toLowerCase() === 'completed',
    rating: rating10(item.rating),
    chapters: item._count && typeof item._count.chapters === 'number' ? item._count.chapters : undefined,
    medium: 'comics',
    webURL: `${SITE_BASE}/manga/${item.slug}`,
  };
}

class Source {
  constructor() {
    this._genres = null;
  }

  getSourceFeeds() {
    return [
      { id: 'latest', name: 'Latest Updates' },
      { id: 'trending', name: 'Trending' },
      { id: 'popular', name: 'Most Popular' },
      { id: 'rating', name: 'Highest Rated' },
      { id: 'new', name: 'Newly Added' },
    ];
  }

  async getSortOptions() {
    return [
      { id: 'latest', label: 'Latest Updates' },
      { id: 'trendingWeek', label: 'Trending This Week' },
      { id: 'popular', label: 'Most Popular' },
      { id: 'rating', label: 'Highest Rated' },
      { id: 'new', label: 'Newly Added' },
    ];
  }

  async getSearchTags() {
    try {
      if (!this._genres) {
        const json = await this._json(`${API_BASE}/genres`);
        const groups = new Map();
        (Array.isArray(json) ? json : []).forEach((g) => {
          if (!g || typeof g.name !== 'string' || !g.name) return;
          const key = g.name.toLowerCase();
          const group = groups.get(key) || { names: [], best: g };
          group.names.push(g.name);
          if ((g.count || 0) > (group.best.count || 0)) group.best = g;
          groups.set(key, group);
        });
        this._genres = [...groups.values()]
          .map((group) => ({ id: group.names.join(','), label: group.best.name }))
          .sort((a, b) => a.label.localeCompare(b.label));
      }
      return this._genres;
    } catch (e) {
      console.error('ToonGrab getSearchTags failed: ' + (e && e.message));
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    const title = ((request && request.title) || '').trim();
    const feed = (request && request.feed) || 'latest';
    const sortId = (request && request.sortId) || null;
    const page = Math.max(1, (metadata && metadata.page) || 1);
    const how = SORTS[sortId] || SORTS[feed] || SORTS.latest;
    const genres = ((request && request.includedTags) || [])
      .map((t) => t && t.id)
      .filter(Boolean)
      .join(',');
    const json = await this._json(
      `${API_BASE}/browse?${qs({
        search: title || undefined,
        sort: how.sort,
        period: how.period,
        genres: genres || undefined,
        page,
        limit: PAGE_SIZE,
      })}`,
    );
    const data = Array.isArray(json.data) ? json.data : [];
    const totalPages = typeof json.totalPages === 'number' ? json.totalPages : page;
    return {
      results: data.filter((item) => item && item.slug).map(toPartialManga),
      metadata: data.length > 0 && page < totalPages ? { page: page + 1 } : undefined,
    };
  }

  async getMangaDetails(mangaId) {
    const manga = await this._json(`${API_BASE}/${encodeURIComponent(mangaId)}`);
    if (!manga || !manga.slug) throw new Error('ToonGrab: title not found');
    const genres = Array.isArray(manga.genres) ? manga.genres.filter((g) => typeof g === 'string') : [];
    const people = [manga.author, manga.artist].filter((n) => typeof n === 'string' && n.trim());
    const info = {
      ...toPartialManga(manga),
      image: coverUrl(manga.coverUrl, 640),
      desc: (manga.customSynopsis || manga.description || '').trim() || undefined,
      tags: genres,
      author: [...new Set(people.map((n) => n.trim()))].join(' / ') || undefined,
      releaseDate: manga.releaseYear ? String(manga.releaseYear) : undefined,
      chapters: manga._count && typeof manga._count.chapters === 'number' ? manga._count.chapters : undefined,
    };
    if (genres.some((g) => g.toLowerCase() === 'ecchi')) info.ageRating = 16;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const base = `${API_BASE}/${encodeURIComponent(mangaId)}/chapters?limit=${CHAPTER_PAGE_SIZE}`;
    const first = await this._json(`${base}&page=1`);
    const pages = [first];
    const totalPages = typeof first.totalPages === 'number' ? first.totalPages : 1;
    if (totalPages > 1) {
      const rest = [];
      for (let p = 2; p <= totalPages; p++) rest.push(this._json(`${base}&page=${p}`));
      (await Promise.all(rest)).forEach((r) => pages.push(r));
    }
    const rows = [];
    pages.forEach((r) => (Array.isArray(r.chapters) ? r.chapters : []).forEach((c) => rows.push(c)));
    const expected = typeof first.totalCount === 'number' ? first.totalCount : rows.length;
    if (rows.length < expected) {
      throw new Error(`ToonGrab: got ${rows.length} of ${expected} chapters`);
    }
    const seen = new Set();
    const chapters = [];
    rows.forEach((c) => {
      if (!c || typeof c.chapterNumber !== 'number') return;
      const id = numberText(c.chapterNumber);
      if (seen.has(id)) return;
      seen.add(id);
      chapters.push({
        id,
        chapterId: id,
        name: c.title ? String(c.title) : `Chapter ${id}`,
        number: c.chapterNumber,
        time: c.createdAt ? Date.parse(c.createdAt) || undefined : undefined,
      });
    });
    chapters.sort((a, b) => a.number - b.number);
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const json = await this._json(`${API_BASE}/${encodeURIComponent(mangaId)}/chapter/${encodeURIComponent(chapterId)}`);
    const pages = (Array.isArray(json.images) ? json.images : []).filter((u) => typeof u === 'string' && u);
    if (pages.length === 0) throw new Error('ToonGrab returned no pages for this chapter');
    return { id: chapterId, mangaId, pages };
  }

  async _json(url) {
    const manager = App.createRequestManager({});
    const request = App.createRequest({
      url,
      method: 'GET',
      headers: { 'User-Agent': UA, Accept: 'application/json' },
    });
    const response = await manager.schedule(request);
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`ToonGrab HTTP ${response.status} for ${url}`);
    }
    return JSON.parse(response.data);
  }
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      hosts: ['toongrab.com'],
      match: (u) => /\/_next\/image\?url=/.test(u) && /[?&]w=\d+/.test(u),
      low: (u) => (Number(/[?&]w=(\d+)/.exec(u)[1]) <= 256 ? u : u.replace(/([?&])w=\d+/, '$1w=256')),
      high: (u) => (Number(/[?&]w=(\d+)/.exec(u)[1]) >= 828 ? u : u.replace(/([?&])w=\d+/, '$1w=828')),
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
