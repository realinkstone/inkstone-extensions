const SITE_BASE = 'https://chikari.moe';
const API_BASE = 'https://chikari.moe/api';
const PAGE_SIZE = 24;
const RATE_PER_SECOND = 2;
const CHAPTER_BATCH = 500;
const CHAPTER_HARD_CAP = 5000;

const BLOCKED_GENRE_SLUG = 'shotacon';
const BLOCKED_SLUGS = new Set([
  'something-naughty-would-happen-if-they-knew-each-others-thoughts',
  'the-rise-of-the-unemployed-wise-man',
]);
const BLOCKED_LABELS = new Set(['shotacon', 'shota']);
function hasBlockedGenre(list) {
  return (list || []).some((g) => {
    const label = typeof g === 'string' ? g : g && (g.slug || g.name);
    return label && BLOCKED_LABELS.has(String(label).toLowerCase());
  });
}

const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15';

function qs(params) {
  const parts = [];
  for (const k of Object.keys(params)) {
    const v = params[k];
    if (v === undefined || v === null || v === '') continue;
    for (const one of Array.isArray(v) ? v : [v]) {
      parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(one))}`);
    }
  }
  return parts.join('&');
}

const SORT_MAP = {
  popular: 'popular',
  trending: 'trending-week',
  latest: 'added',
  rating: 'top_rated',
};

class Source {
  getSourceFeeds() {
    return [
      { id: 'popular', name: 'Popular' },
      { id: 'trending', name: 'Trending' },
      { id: 'latest', name: 'Latest' },
      { id: 'rating', name: 'Top Rated' },
    ];
  }

  async getSearchTags() {
    try {
      const merged = new Map();
      for (const g of await this.requestJSON(`${API_BASE}/genres`).catch(() => [])) {
        if (g && g.slug) merged.set(g.slug, g.name || g.slug);
      }
      return Array.from(merged, ([id, label]) => ({ id, label }))
        .filter((g) => g.id !== BLOCKED_GENRE_SLUG)
        .sort((a, b) => a.label.localeCompare(b.label));
    } catch (e) {
      console.error('Chikari getSearchTags failed:', e);
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    const page = (metadata && metadata.page) || 1;
    const query = (request && request.title) || '';
    const feed = (request && request.feed) || 'popular';
    const medium = (request && request.medium) === 'novel' ? 'novel' : 'comics';
    const tagIds = ((request && request.includedTags) || [])
      .map((t) => t.id)
      .filter(Boolean);
    const sort = SORT_MAP[feed] || 'popular';

    if (tagIds.indexOf(BLOCKED_GENRE_SLUG) !== -1) return { results: [], metadata: undefined };

    if (query && medium === 'comics' && tagIds.length === 0) {
      if (page > 1) return { results: [], metadata: undefined };
      const found = await this.requestJSON(`${API_BASE}/search?${qs({ q: query })}`);
      return {
        results: (Array.isArray(found) ? found : [])
          .filter((s) => !BLOCKED_SLUGS.has(s.slug))
          .map((s) => this.toPartialManga(s, 'comics')),
        metadata: undefined,
      };
    }

    const json = await this.requestJSON(
      `${API_BASE}/series?${qs({
        sort: sort === 'trending-week' ? 'trending-week' : sort,
        period: sort === 'trending-week' ? 'week' : undefined,
        type: medium === 'comics' ? ['manga', 'manhwa', 'manhua'] : 'novel',
        genre: tagIds.length ? tagIds : undefined,
        q: query && (medium === 'novel' || tagIds.length > 0) ? query : undefined,
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE,
      })}`
    );

    const rawItems = json.items || [];
    const items = rawItems.filter((s) => !BLOCKED_SLUGS.has(s.slug));
    const total = typeof json.total === 'number' ? json.total : 0;
    const seen = (typeof json.offset === 'number' ? json.offset : (page - 1) * PAGE_SIZE) + rawItems.length;
    return {
      results: items.map((s) => this.toPartialManga(s, medium)),
      metadata: rawItems.length && seen < total ? { page: page + 1 } : undefined,
    };
  }

  async getMangaDetails(mangaId) {
    const { medium, slug } = splitId(mangaId);
    const base = medium === 'novel' ? `${API_BASE}/novels` : `${API_BASE}/series`;
    const s = await this.requestJSON(`${base}/${encodeURIComponent(slug)}`);
    if (!s || !s.slug) throw new Error('title not found');
    if (
      medium === 'comics' &&
      (BLOCKED_SLUGS.has(s.slug) || hasBlockedGenre(s.genres) || hasBlockedGenre(s.tags))
    ) {
      throw new Error('title not available');
    }

    const authors = (s.authors || []).filter((a) => a.role !== 'artist').map((a) => a.name);
    const artists = (s.authors || []).filter((a) => a.role === 'artist').map((a) => a.name);
    const credit = [authors.join(', '), artists.join(', ')].filter(Boolean).join(' / ');

    return {
      mangaInfo: {
        title: s.title,
        titles: [s.title].concat(s.alt_titles || []),
        image: s.cover_url,
        author: credit || undefined,
        desc: stripHtml(s.description),
        status: mapStatus(s.status),
        tags: (s.genres || []).map((g) => g.name).concat((s.tags || []).map((t) => t.name)),
        webURL: `${SITE_BASE}/${medium === 'novel' ? 'novels' : 'series'}/${s.slug}`,
        medium,
        rating: typeof s.rating === 'number' ? s.rating : undefined,
        views: typeof s.views === 'number' ? s.views : undefined,
        chapters: typeof s.chapter_count === 'number' ? s.chapter_count : undefined,
        publishingStatus: s.status || undefined,
        completed: String(s.status || '').toLowerCase() === 'completed',
        releaseDate: s.year ? String(s.year) : undefined,
      },
    };
  }

  async getChapters(mangaId) {
    const { medium, slug } = splitId(mangaId);
    const base = `${API_BASE}/${medium === 'novel' ? 'novels' : 'series'}/${encodeURIComponent(slug)}/chapters`;
    try {
      const raw = [];
      let total = Infinity;
      while (raw.length < total && raw.length < CHAPTER_HARD_CAP) {
        const json = await this.requestJSON(`${base}?${qs({ limit: CHAPTER_BATCH, offset: raw.length })}`);
        const items = json.items || [];
        if (typeof json.total === 'number') {
          total = json.total;
        } else if (items.length < CHAPTER_BATCH) {
          total = raw.length + items.length;
        }
        if (!items.length) break;
        raw.push(...items);
      }

      return raw.map((c) => {
        const number = Number(c.number);
        const volume = c.volume ? `Vol. ${c.volume} ` : '';
        return {
          id: String(number),
          chapterId: String(number),
          name: c.title ? `${volume}${c.title}` : `${volume}Chapter ${number}`,
          number,
          time: c.created_at ? Date.parse(c.created_at) : undefined,
        };
      });
    } catch (e) {
      console.error('Chikari getChapters failed:', e);
      throw e;
    }
  }

  async getChapterDetails(mangaId, chapterId) {
    const { medium, slug } = splitId(mangaId);
    if (medium === 'novel') {
      const json = await this.requestJSON(
        `${API_BASE}/novels/${encodeURIComponent(slug)}/chapters/${encodeURIComponent(chapterId)}/read`
      );
      if (json.locked) {
        const why = json.lock_reason ? String(json.lock_reason).replace(/_/g, ' ') : 'locked';
        return {
          id: chapterId,
          mangaId,
          pages: [],
          text:
            `This chapter is locked on Chikari (${why}), so the site does not serve its text yet.\n\n` +
            `It opens on the site's own schedule. You can check it at ` +
            `${SITE_BASE}/novels/${encodeURIComponent(slug)}/${encodeURIComponent(chapterId)}`,
        };
      }
      return { id: chapterId, mangaId, pages: [], text: json.body };
    }
    const json = await this.requestJSON(
      `${API_BASE}/series/${encodeURIComponent(slug)}/chapters/${encodeURIComponent(chapterId)}`
    );
    const pages = (json.pages || [])
      .map((p) => (typeof p === 'string' ? p : p && p.url))
      .filter(Boolean);
    return { id: chapterId, mangaId, pages };
  }

  async requestJSON(url) {
    const manager = App.createRequestManager({ rateLimit: { requestsPerSecond: RATE_PER_SECOND } });
    const request = App.createRequest({
      url,
      method: 'GET',
      headers: { 'User-Agent': UA, Accept: 'application/json' },
    });
    const response = await manager.schedule(request);
    if (response.status < 200 || response.status >= 300) {
      if (response.status === 429 && /challenge_required/.test(String(response.data))) {
        throw new Error(`Chikari asked for a verification (HTTP 429 challenge_required, it lifts after about 10 minutes) for ${url}`);
      }
      throw new Error(`Chikari API HTTP ${response.status} for ${url}`);
    }
    return JSON.parse(response.data);
  }

  toPartialManga(s, medium) {
    return {
      mangaId: `${medium === 'novel' ? 'novel' : 'series'}:${s.slug}`,
      title: s.title,
      image: s.cover_url,
      tags: (s.genres || []).map((g) => (typeof g === 'string' ? g : g.name)),
      webURL: `${SITE_BASE}/${medium === 'novel' ? 'novels' : 'series'}/${s.slug}`,
      medium,
      rating: typeof s.rating === 'number' ? s.rating : undefined,
      views: typeof s.views === 'number' ? s.views : undefined,
      chapters: typeof s.chapter_count === 'number' ? s.chapter_count : undefined,
      publishingStatus: s.status || undefined,
      completed: String(s.status || '').toLowerCase() === 'completed',
    };
  }
}

function splitId(mangaId) {
  const idx = mangaId.indexOf(':');
  if (idx === -1) return { medium: 'comics', slug: mangaId };
  const prefix = mangaId.slice(0, idx);
  return { medium: prefix === 'novel' ? 'novel' : 'comics', slug: mangaId.slice(idx + 1) };
}

function mapStatus(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'releasing' || s === 'ongoing') return 'ONGOING';
  if (s === 'completed' || s === 'finished') return 'COMPLETED';
  if (s === 'hiatus') return 'HIATUS';
  if (s === 'cancelled' || s === 'dropped') return 'CANCELLED';
  return 'UNKNOWN';
}

function stripHtml(html) {
  if (!html) return '';
  const $ = cheerio.load(html);
  $('br').replaceWith('\n');
  $('p, div, li').each((_, el) => {
    $(el).append('\n\n');
  });
  return $.root()
    .text()
    .replace(/\u00a0/g, ' ')
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

module.exports = { Source };

;(function () {
  var Source = module.exports && module.exports.Source;
  if (typeof Source !== 'function') return;

  var FLAGS = {"check":true,"explicit":false};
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
