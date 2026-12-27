const CONFIG = {
  "name": "Vortex Scans",
  "origin": "https://vortexscans.org",
  "apiBase": "https://api.vortexscans.org/api",
  "comicTypes": "MANHWA,MANHUA,MANGA",
  "referer": true,
  "imageHeaders": false,
  "feeds": [
    {
      "id": "latest_chapters",
      "name": "Latest Chapters"
    },
    {
      "id": "recently_updated",
      "name": "Recently Updated"
    },
    {
      "id": "popular",
      "name": "Most Popular"
    },
    {
      "id": "newest",
      "name": "Newest Added"
    },
    {
      "id": "oldest",
      "name": "Oldest First"
    },
    {
      "id": "alphabetical",
      "name": "A-Z"
    }
  ]
};
const SITE_BASE = CONFIG.origin;
const API_BASE = CONFIG.apiBase;
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const PER_PAGE = 50;

const BLOCKED_GENRES = new Set(['shotacon', 'shota', 'lolicon', 'loli']);
const BLOCKED_IDS_TTL_MS = 10 * 60 * 1000;

const ADULT_GENRE = /^(adult|hentai|smut|erotica|nsfw|18\+|mature romance|sexual content)$/i;
const SUGGESTIVE_GENRE = /^(mature|ecchi|borderline h)$/i;

const FEED_SORTS = {
  latest_chapters: { orderBy: 'lastChapterAddedAt', orderDirection: 'desc' },
  recently_updated: { orderBy: 'updatedAt', orderDirection: 'desc' },
  popular: { orderBy: 'totalViews', orderDirection: 'desc' },
  newest: { orderBy: 'createdAt', orderDirection: 'desc' },
  oldest: { orderBy: 'createdAt', orderDirection: 'asc' },
  alphabetical: { orderBy: 'postTitle', orderDirection: 'asc' },
};

function blockedKey(value) {
  return String(value === undefined || value === null ? '' : value)
    .toLowerCase()
    .replace(/[\s-]+/g, '');
}

function isBlockedGenre(genre) {
  if (typeof genre === 'string') return BLOCKED_GENRES.has(blockedKey(genre));
  return !!genre && (BLOCKED_GENRES.has(blockedKey(genre.name)) || BLOCKED_GENRES.has(blockedKey(genre.slug)));
}

function hasBlockedGenre(list) {
  return Array.isArray(list) && list.some(isBlockedGenre);
}

function isBlockedTag(tag, blockedIds) {
  if (!tag) return false;
  return (
    blockedIds.has(String(tag.id)) ||
    isBlockedGenre(String(tag.id)) ||
    isBlockedGenre(tag.label) ||
    isBlockedGenre(tag.name)
  );
}

function cleanText(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

function creditName(value) {
  const text = cleanText(value);
  return /^(-+|n\/a|unknown|none|\?)$/i.test(text) ? '' : text;
}

function descriptionText(raw) {
  if (!raw) return '';
  const frag = cheerio.load(`<div id="ikn-root">${raw}</div>`);
  frag('br').replaceWith('\n');
  const root = frag('#ikn-root');
  const paragraphs = root.find('> p');
  let text;
  if (paragraphs.length > 0) {
    const parts = [];
    paragraphs.each((_, el) => {
      const t = frag(el).text().replace(/[ \t]+/g, ' ').trim();
      if (t) parts.push(t);
    });
    text = parts.join('\n\n');
  } else {
    text = root.text();
  }
  return text.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

function mapStatus(seriesStatus) {
  const s = (seriesStatus || '').toUpperCase();
  if (s === 'ONGOING') return 'ONGOING';
  if (s === 'COMPLETED') return 'COMPLETED';
  if (s === 'HIATUS') return 'HIATUS';
  if (s === 'DROPPED' || s === 'CANCELLED') return 'CANCELLED';
  return 'UNKNOWN';
}

function ageRatingOf(tags) {
  if (tags.some((t) => ADULT_GENRE.test(t))) return 18;
  if (tags.some((t) => SUGGESTIVE_GENRE.test(t))) return 16;
  return undefined;
}

function parsePost(p) {
  const tags = (p.genres || []).map((g) => cleanText(g && g.name)).filter(Boolean);
  const manga = {
    mangaId: p.slug,
    title: p.postTitle || p.slug,
    tags,
    webURL: `${SITE_BASE}/series/${p.slug}`,
    medium: 'comics',
  };
  if (p.featuredImage) manga.image = p.featuredImage;
  if (typeof p.averageRating === 'number' && p.averageRating > 0) manga.rating = p.averageRating;
  if (mapStatus(p.seriesStatus) === 'COMPLETED') manga.completed = true;
  const age = ageRatingOf(tags);
  if (age) manga.ageRating = age;
  if (CONFIG.referer) manga.referer = SITE_BASE + '/';
  return manga;
}

function countdown(ms) {
  if (ms <= 60000) return 'moments';
  const minutes = Math.floor(ms / 60000);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  return h > 0 ? `${h}h` : `${m}m`;
}

function chapterDisplayName(ch) {
  const title = cleanText(ch.title);
  const base = title || `Chapter ${ch.number}`;
  if (!ch.isLocked) return base;
  const unlock = ch.unlockAt ? Date.parse(ch.unlockAt) : NaN;
  if (!Number.isNaN(unlock) && unlock > Date.now()) return `${base} (Locked, unlocks in ${countdown(unlock - Date.now())})`;
  if (typeof ch.price === 'number' && ch.price > 0) return `${base} (Locked, ${ch.price} coins)`;
  return `${base} (Locked)`;
}

class Source {
  getSourceFeeds() {
    return CONFIG.feeds.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    try {
      const genres = await this.requestJSON(`${API_BASE}/genres`);
      const seen = new Set();
      const tags = [];
      (Array.isArray(genres) ? genres : []).forEach((g) => {
        if (!g || g.id === undefined || g.id === null) return;
        if (isBlockedGenre(g)) return;
        const id = String(g.id);
        const label = cleanText(g.name);
        if (!label || seen.has(id)) return;
        seen.add(id);
        tags.push({ id, label });
      });
      return tags;
    } catch (e) {
      console.error(CONFIG.name + ' getSearchTags failed: ' + (e && e.message));
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium === 'novel') return { results: [] };
    const blockedIds = await this.blockedGenreIds();
    const page = (metadata && metadata.page) || 1;
    const params = [`page=${page}`, `perPage=${PER_PAGE}`, 'view=archive', `seriesType=${CONFIG.comicTypes}`];

    const query = ((request && request.title) || '').trim();
    if (query) params.push(`searchTerm=${encodeURIComponent(query)}`);

    const included = (request && request.includedTags) || [];
    if (included.some((t) => isBlockedTag(t, blockedIds))) return { results: [], metadata: undefined };
    const genreIds = included.map((t) => t && t.id).filter(Boolean);
    if (genreIds.length > 0) params.push(`genreIds=${encodeURIComponent(genreIds.join(','))}`);

    const excluded = ((request && request.excludedTags) || []).map((t) => t && t.id).filter(Boolean).map(String);
    blockedIds.forEach((id) => {
      if (excluded.indexOf(id) === -1) excluded.push(id);
    });
    if (excluded.length > 0) params.push(`excludedGenreIds=${encodeURIComponent(excluded.join(','))}`);

    const feedId = (request && request.feed) || CONFIG.feeds[0].id;
    const sort = FEED_SORTS[feedId] || FEED_SORTS[CONFIG.feeds[0].id];
    params.push(`orderBy=${sort.orderBy}`, `orderDirection=${sort.orderDirection}`);

    const json = await this.requestJSON(`${API_BASE}/query?${params.join('&')}`);
    const posts = (json && json.posts) || [];
    const totalCount = (json && json.totalCount) || 0;
    const results = posts.filter((p) => p && p.slug && !hasBlockedGenre(p.genres)).map(parsePost);
    return { results, metadata: page * PER_PAGE < totalCount ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const post = await this.requestPost(mangaId);
    const tags = (post.genres || []).map((g) => cleanText(g && g.name)).filter(Boolean);
    const credits = [];
    [post.author, post.artist].forEach((value) => {
      const name = creditName(value);
      if (name && credits.indexOf(name) === -1) credits.push(name);
    });
    const status = mapStatus(post.seriesStatus);
    const info = {
      title: post.postTitle || mangaId,
      desc: descriptionText(post.postContent),
      status,
      tags,
      webURL: `${SITE_BASE}/series/${encodeURIComponent(mangaId)}`,
      medium: 'comics',
    };
    if (post.featuredImage) info.image = post.featuredImage;
    if (credits.length > 0) info.author = credits.join(' / ');
    if (status === 'COMPLETED') info.completed = true;
    const age = ageRatingOf(tags);
    if (age) info.ageRating = age;
    if (CONFIG.referer) info.referer = SITE_BASE + '/';
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const post = await this.requestPost(mangaId);
    const data = await this.requestJSON(`${API_BASE}/chapters?postId=${encodeURIComponent(post.id)}&take=all`);
    const raw = data && data.post && data.post.chapters;
    if (!Array.isArray(raw)) throw new Error(`No chapter list in the response for ${mangaId}`);
    const chapters = raw
      .filter((ch) => ch && ch.slug)
      .map((ch) => {
        const chapter = {
          id: ch.slug,
          chapterId: ch.slug,
          name: chapterDisplayName(ch),
          number: typeof ch.number === 'number' ? ch.number : parseFloat(ch.number) || 0,
        };
        const time = Date.parse(ch.createdAt);
        if (!Number.isNaN(time)) chapter.time = time;
        return chapter;
      });
    chapters.sort((a, b) => a.number - b.number);
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    await this.requestPost(mangaId);
    const html = await this.requestHTML(`${SITE_BASE}/series/${encodeURIComponent(mangaId)}/${encodeURIComponent(chapterId)}`);
    const $ = cheerio.load(html);
    const found = [];
    $('img[data-reader-page-image]').each((_, el) => {
      const $el = $(el);
      const src = ($el.attr('src') || '').trim();
      if (!/^https?:\/\//.test(src)) return;
      const idxAttr = $el.attr('data-reader-index');
      const idx = idxAttr !== undefined ? parseInt(idxAttr, 10) : found.length;
      found.push({ idx: Number.isNaN(idx) ? found.length : idx, src });
    });
    if (found.length === 0) {
      $('img').each((_, el) => {
        const $el = $(el);
        const src = ($el.attr('src') || '').trim();
        const m = /\bPage\s+(\d+)\s*$/i.exec($el.attr('alt') || '');
        if (m && /^https?:\/\//.test(src)) found.push({ idx: parseInt(m[1], 10), src });
      });
    }
    found.sort((a, b) => a.idx - b.idx);
    const pages = found.map((p) => p.src);
    if (pages.length === 0) throw new Error(`${CONFIG.name}: no pages for this chapter (locked, or not published yet)`);
    const details = { id: chapterId, mangaId, pages };
    if (CONFIG.referer) details.referer = SITE_BASE + '/';
    return details;
  }

  async requestPost(mangaId) {
    const data = await this.requestJSON(`${API_BASE}/post?postSlug=${encodeURIComponent(mangaId)}`);
    const post = data && data.post;
    if (!post || post.id === undefined || post.id === null) throw new Error(`Could not find series data for ${mangaId}`);
    if (hasBlockedGenre(post.genres) || hasBlockedGenre(post.tags)) throw new Error('title not available');
    return post;
  }

  async blockedGenreIds() {
    const now = Date.now();
    if (this.blockedIds && now - this.blockedIdsAt < BLOCKED_IDS_TTL_MS) return this.blockedIds;
    const genres = await this.requestJSON(`${API_BASE}/genres`);
    if (!Array.isArray(genres)) throw new Error('Could not load the genre list');
    const ids = new Set();
    genres.forEach((g) => {
      if (g && g.id !== undefined && g.id !== null && isBlockedGenre(g)) ids.add(String(g.id));
    });
    this.blockedIds = ids;
    this.blockedIdsAt = now;
    return ids;
  }

  async requestHTML(url) {
    const manager = App.createRequestManager(CONFIG.rateLimit ? { rateLimit: CONFIG.rateLimit } : {});
    const request = App.createRequest({
      url,
      method: 'GET',
      headers: { 'User-Agent': UA, Origin: SITE_BASE, Referer: SITE_BASE + '/' },
    });
    const response = await manager.schedule(request);
    if (response.status < 200 || response.status >= 300) throw new Error(`${CONFIG.name} HTTP ${response.status} for ${url}`);
    return response.data;
  }

  async requestJSON(url) {
    return JSON.parse(await this.requestHTML(url));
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
