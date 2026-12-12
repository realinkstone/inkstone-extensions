const SITE = 'https://magustoon.org';
const API = 'https://api.magustoon.org/api/v1';
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const PER_PAGE = 50;
const CHAPTERS_PER_PAGE = 100;

const FEEDS = [
  { id: 'latest', name: 'Latest Updates' },
  { id: 'popular', name: 'Most Popular' },
  { id: 'newest', name: 'Newly Added' },
  { id: 'alphabetical', name: 'A-Z' },
];

const BLOCKED_GENRES = new Set(['shotacon', 'shota', 'lolicon', 'loli']);

const ADULT_GENRE = /^(adult|hentai|smut|erotica|nsfw|18\+|mature romance|sexual content)$/i;
const SUGGESTIVE_GENRE = /^(mature|ecchi|borderline h)$/i;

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

function cleanText(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

function creditName(value) {
  const text = cleanText(value);
  return /^(-+|n\/a|unknown|none|\?)$/i.test(text) ? '' : text;
}

function descriptionText(raw) {
  if (!raw) return '';
  const frag = cheerio.load(`<div id="mgs-root">${raw}</div>`);
  frag('br').replaceWith('\n');
  const root = frag('#mgs-root');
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

function mapStatus(status) {
  const s = (status || '').toUpperCase();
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

function countdown(ms) {
  if (ms <= 60000) return 'moments';
  const minutes = Math.floor(ms / 60000);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  return h > 0 ? `${h}h` : `${m}m`;
}

function chapterDisplayName(ch) {
  const base = cleanText(ch.title) || `Chapter ${ch.number}`;
  if (!ch.requiresPurchase) return base;
  const unlock = ch.becameFreeAt ? Date.parse(ch.becameFreeAt) : NaN;
  if (!Number.isNaN(unlock) && unlock > Date.now()) return `${base} (Locked, unlocks in ${countdown(unlock - Date.now())})`;
  if (typeof ch.price === 'number' && ch.price > 0) return `${base} (Locked, ${ch.price} coins)`;
  return `${base} (Locked)`;
}

function toManga(item) {
  const manga = {
    mangaId: item.slug,
    title: cleanText(item.title) || item.slug,
    image: item.cover || '',
    webURL: `${SITE}/series/${item.slug}`,
    medium: 'comics',
    referer: SITE + '/',
  };
  if (typeof item.avgRating === 'number' && item.avgRating > 0) manga.rating = item.avgRating;
  if (mapStatus(item.status) === 'COMPLETED') manga.completed = true;
  return manga;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    try {
      const genres = await this.json(`${API}/series/genres`);
      const seen = new Set();
      const tags = [];
      (Array.isArray(genres) ? genres : []).forEach((g) => {
        if (!g || !g.slug || isBlockedGenre(g)) return;
        const label = cleanText(g.name);
        if (!label || seen.has(g.slug)) return;
        seen.add(g.slug);
        tags.push({ id: g.slug, label });
      });
      return tags;
    } catch (e) {
      console.error('Magus Manga getSearchTags failed: ' + (e && e.message));
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium === 'novel') return { results: [] };
    const page = (metadata && metadata.page) || 1;
    const query = ((request && request.title) || '').trim();
    const included = ((request && request.includedTags) || []).filter(Boolean);
    if (included.some((t) => isBlockedGenre(String(t.id)) || isBlockedGenre(t.label) || isBlockedGenre(t.name))) {
      return { results: [], metadata: undefined };
    }
    const params = [`page=${page}`, `perPage=${PER_PAGE}`];
    const genres = included.map((t) => t.id).filter(Boolean);
    if (genres.length > 0) params.push(`genres=${encodeURIComponent(genres.join(','))}`);

    let path;
    if (query) {
      if (query.length < 2) return { results: [], metadata: undefined };
      params.push(`q=${encodeURIComponent(query)}`);
      path = '/series/search';
    } else {
      const feedId = (request && request.feed) || FEEDS[0].id;
      const feed = FEEDS.find((f) => f.id === feedId) || FEEDS[0];
      params.push(`sort=${feed.id}`);
      path = '/series';
    }

    const json = await this.json(`${API}${path}?${params.join('&')}`);
    const rows = (json && json.data) || [];
    const results = rows
      .filter((item) => item && item.slug && item.type !== 'NOVEL' && !item.redirectUrl)
      .map(toManga);
    return { results, metadata: json && json.next ? { page: json.next } : undefined };
  }

  async getMangaDetails(mangaId) {
    const post = await this.series(mangaId);
    const tags = (post.genres || []).map((g) => cleanText(g && g.name)).filter(Boolean);
    const credits = [];
    [post.author, post.artist].forEach((value) => {
      const name = creditName(value);
      if (name && credits.indexOf(name) === -1) credits.push(name);
    });
    const status = mapStatus(post.status);
    const info = {
      title: cleanText(post.title) || mangaId,
      image: post.cover || '',
      desc: descriptionText(post.description) || cleanText(post.alternativeTitles) || cleanText(post.title),
      status,
      tags,
      webURL: `${SITE}/series/${encodeURIComponent(mangaId)}`,
      medium: 'comics',
      referer: SITE + '/',
    };
    if (credits.length > 0) info.author = credits.join(' / ');
    if (status === 'COMPLETED') info.completed = true;
    const age = ageRatingOf(tags);
    if (age) info.ageRating = age;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const base = `${API}/series/${encodeURIComponent(mangaId)}/chapters?perPage=${CHAPTERS_PER_PAGE}`;
    await this.series(mangaId);
    const first = await this.json(`${base}&page=1`);
    if (!first || !Array.isArray(first.data)) throw new Error(`No chapter list in the response for ${mangaId}`);
    let rows = first.data.slice();
    const pages = Math.min(first.totalPages || 1, 60);
    for (let from = 2; from <= pages; from += 4) {
      const batch = [];
      for (let p = from; p < from + 4 && p <= pages; p++) batch.push(this.json(`${base}&page=${p}`));
      (await Promise.all(batch)).forEach((json) => {
        if (!json || !Array.isArray(json.data)) throw new Error(`A page of the chapter list for ${mangaId} did not load`);
        rows = rows.concat(json.data);
      });
    }
    const seen = new Set();
    const chapters = rows
      .filter((ch) => ch && ch.slug && !seen.has(ch.slug) && seen.add(ch.slug))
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
    await this.series(mangaId);
    const json = await this.json(`${API}/series/${encodeURIComponent(mangaId)}/chapters/${encodeURIComponent(chapterId)}`);
    const images = ((json && json.images) || [])
      .filter((img) => img && /^https?:\/\//.test(String(img.url || '')))
      .sort((a, b) => (a.order || 0) - (b.order || 0));
    if (images.length === 0) {
      if (json && json.requiresPurchase) {
        const price = typeof json.price === 'number' && json.price > 0 ? ` (${json.price} coins)` : '';
        throw new Error(`Magus Manga: this chapter needs coins on the site${price}, so it can only be read there`);
      }
      throw new Error('Magus Manga: no pages for this chapter (not published yet)');
    }
    return { id: chapterId, mangaId, pages: images.map((img) => img.url), referer: SITE + '/' };
  }

  async series(mangaId) {
    const post = await this.json(`${API}/series/${encodeURIComponent(mangaId)}`);
    if (!post || post.id === undefined || post.id === null) throw new Error(`Could not find series data for ${mangaId}`);
    if (hasBlockedGenre(post.genres)) throw new Error('title not available');
    return post;
  }

  async json(url) {
    const request = App.createRequest({
      url,
      method: 'GET',
      headers: { 'User-Agent': UA, Accept: 'application/json', Origin: SITE, Referer: SITE + '/' },
    });
    const response = await this.requests.schedule(request);
    if (response.status < 200 || response.status >= 300) throw new Error(`Magus Manga HTTP ${response.status} for ${url}`);
    return JSON.parse(response.data);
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
