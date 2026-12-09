const SITE = 'https://elftoon.net';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const PER_PAGE = 24;

const FEEDS = [
  { id: 'updated', name: 'Latest Updates', sort: '' },
  { id: 'popular', name: 'Most Bookmarked', sort: 'popular' },
  { id: 'views', name: 'Most Viewed', sort: 'views' },
  { id: 'trending', name: 'Trending', sort: 'trending' },
  { id: 'rating', name: 'Top Rated', sort: 'rating' },
  { id: 'newest', name: 'New Series', sort: 'newest' },
  { id: 'longest', name: 'Longest', sort: 'longest' },
];

const ADULT_GENRES = ['adult', 'smut', 'hentai', 'erotica', 'erotic', 'sexual-content', 'nsfw'];
const MATURE_GENRES = ['mature', 'ecchi'];
const UNLABELLED_RATING = 18;
const EXPLICIT_TEXT = /\b(?:hentai|porn\w*|erotic\w*|nsfw|smut\w*|xxx|uncensored|lewd|r-?18|18\+|explicit|sexual(?:ly)?|sex(?:ual)?\s+(?:scenes?|content|slave|toy|relations?|partner|life))\b/i;

const STATUS = { ongoing: 'ONGOING', completed: 'COMPLETED', hiatus: 'HIATUS', dropped: 'CANCELLED', cancelled: 'CANCELLED' };

function oneLine(text) {
  return String(text === undefined || text === null ? '' : text).replace(/\s+/g, ' ').trim();
}

function absolute(path) {
  const s = oneLine(path);
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  return s.charAt(0) === '/' ? SITE + s : `${SITE}/${s}`;
}

function slugOf(id) {
  let s = String(id === undefined || id === null ? '' : id).trim();
  try {
    s = decodeURIComponent(s);
  } catch (e) {
  }
  return /^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(s) ? s : '';
}

function explicitText(parts) {
  return EXPLICIT_TEXT.test(parts.map((p) => String(p === undefined || p === null ? '' : p)).join('\n'));
}

function ratingOf(genres, flagged, textParts) {
  if (!genres.length) return UNLABELLED_RATING;
  if (genres.some((g) => ADULT_GENRES.indexOf(g) >= 0)) return 18;
  if (explicitText(textParts)) return 18;
  if (flagged || genres.some((g) => MATURE_GENRES.indexOf(g) >= 0)) return 16;
  return 0;
}

function flightText(html) {
  const start = 'self.__next_f.push([1,"';
  const end = '"])</script>';
  const parts = [];
  let at = 0;
  for (;;) {
    const open = html.indexOf(start, at);
    if (open < 0) break;
    const from = open + start.length;
    const close = html.indexOf(end, from);
    if (close < 0) break;
    try {
      parts.push(JSON.parse('"' + html.slice(from, close) + '"'));
    } catch (e) {
    }
    at = close + end.length;
  }
  return parts.join('');
}

function valueAt(txt, from) {
  const openChar = txt.charAt(from);
  const closeChar = openChar === '{' ? '}' : ']';
  let depth = 0;
  let inString = false;
  for (let i = from; i < txt.length; i++) {
    const c = txt.charAt(i);
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === openChar) depth++;
    else if (c === closeChar) {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(txt.slice(from, i + 1));
        } catch (e) {
          return null;
        }
      }
    }
  }
  return null;
}

function seriesIn(txt, slug) {
  const marker = `"slug":"${slug}"`;
  let at = 0;
  for (;;) {
    const hit = txt.indexOf(marker, at);
    if (hit < 0) return null;
    const start = txt.lastIndexOf('{"id":"', hit);
    if (start >= 0 && hit - start < 400) {
      const obj = valueAt(txt, start);
      if (obj && obj.slug === slug && Array.isArray(obj.aliases) && obj.chapterCount !== undefined) return obj;
    }
    at = hit + marker.length;
  }
}

function chaptersIn(txt) {
  const key = '"chapters":[';
  let at = 0;
  for (;;) {
    const hit = txt.indexOf(key, at);
    if (hit < 0) return [];
    const rows = valueAt(txt, hit + key.length - 1);
    if (Array.isArray(rows) && rows.length && rows[0] && rows[0].number !== undefined && rows[0].isLocked !== undefined) return rows;
    at = hit + key.length;
  }
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.pending = new Map();
    this.facetCache = null;
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async fetchText(path, accept) {
    let last = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await this.requests.schedule(App.createRequest({ url: SITE + path, method: 'GET', headers: { 'User-Agent': UA, Accept: accept } }));
        if (response.status !== 429 && (response.status < 502 || response.status > 504)) {
          if (response.status < 200 || response.status >= 300) throw new Error(`Elf Toon: HTTP ${response.status} for ${path.split('?')[0]}`);
          return String(response.data || '');
        }
        last = response;
      } catch (e) {
        if (attempt === 1 || /Elf Toon/.test(String(e.message))) throw e;
      }
      await new Promise((resolve) => setTimeout(resolve, 800));
    }
    throw new Error(`Elf Toon: HTTP ${last ? last.status : 0} for ${path.split('?')[0]}`);
  }

  async json(path) {
    const text = await this.fetchText(path, 'application/json');
    try {
      return JSON.parse(text);
    } catch (e) {
      throw new Error('Elf Toon: the site answered with something that is not JSON');
    }
  }

  once(key, make) {
    const hit = this.pending.get(key);
    if (hit && Date.now() - hit.at < 120000) return hit.promise;
    const promise = make();
    this.pending.set(key, { at: Date.now(), promise });
    promise.catch(() => {
      if (this.pending.get(key) && this.pending.get(key).promise === promise) this.pending.delete(key);
    });
    return promise;
  }

  async getSearchTags() {
    try {
      if (!this.facetCache || Date.now() - this.facetCache.at > 1800000) {
        const data = await this.json('/api/series/facets');
        this.facetCache = { at: Date.now(), genres: Array.isArray(data && data.genres) ? data.genres : [] };
      }
      const out = [];
      const seen = new Set();
      this.facetCache.genres.forEach((g) => {
        const id = oneLine(g && g.slug);
        const label = oneLine(g && g.name);
        if (!id || !label || seen.has(id) || !(Number(g.count) > 0)) return;
        seen.add(id);
        out.push({ id, label });
      });
      out.sort((a, b) => a.label.localeCompare(b.label));
      return out;
    } catch (e) {
      console.error('Elf Toon getSearchTags failed: ' + (e && e.message));
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium === 'novel') return { results: [], metadata: undefined };
    const page = (metadata && Number(metadata.page)) || 1;
    const feed = FEEDS.find((f) => f.id === ((request && request.feed) || FEEDS[0].id)) || FEEDS[0];
    const params = [`page=${page}`, `limit=${PER_PAGE}`];
    if (feed.sort) params.push(`sort=${feed.sort}`);
    const query = oneLine(request && request.title);
    if (query) params.push(`q=${encodeURIComponent(query)}`);
    const included = Array.isArray(request && request.includedTags) ? request.includedTags : [];
    const slugs = included
      .map((t) => oneLine(t && typeof t === 'object' ? t.id || t.label : t))
      .filter((s) => /^[A-Za-z0-9-]+$/.test(s));
    if (slugs.length) params.push(`genre=${slugs.map(encodeURIComponent).join(',')}`);
    const json = await this.json(`/api/series?${params.join('&')}`);
    const rows = Array.isArray(json && json.data) ? json.data : [];
    const results = [];
    rows.forEach((r) => {
      const slug = r && slugOf(r.slug);
      const title = oneLine(r && r.title);
      if (!slug || !title) return;
      const genres = (Array.isArray(r.genres) ? r.genres : []).map((g) => oneLine(g && g.genre && g.genre.slug).toLowerCase()).filter(Boolean);
      const item = {
        mangaId: slug,
        title,
        image: absolute(r.coverImage),
        medium: 'comics',
        ageRating: ratingOf(genres, !!(r.nsfw || r.isMature), [title]),
      };
      if (genres.length) item.tags = genres;
      results.push(item);
    });
    const meta = (json && json.meta) || {};
    const last = Number(meta.totalPages) || 1;
    return { results, metadata: results.length && page < last ? { page: page + 1 } : undefined };
  }

  titlePage(slug, page) {
    return this.once(`p:${slug}:${page}`, async () => {
      const html = await this.fetchText(`/series/comic/${encodeURIComponent(slug)}${page > 1 ? `?page=${page}` : ''}`, 'text/html');
      const txt = flightText(html);
      if (!txt) throw new Error('Elf Toon: the title page has no data');
      const series = page === 1 ? seriesIn(txt, slug) : null;
      const m = /"currentPage":(\d+),"totalPages":(\d+)/.exec(txt);
      return { series, chapters: chaptersIn(txt), totalPages: m ? Number(m[2]) : 1 };
    });
  }

  async getMangaDetails(mangaId) {
    const slug = slugOf(mangaId);
    if (!slug) throw new Error('Elf Toon: unknown title id');
    const first = await this.titlePage(slug, 1);
    const s = first.series;
    const title = oneLine(s && s.title);
    if (!title) throw new Error('Elf Toon: title not found');
    const genres = (Array.isArray(s.genres) ? s.genres : []).map((g) => ({ slug: oneLine(g && g.slug).toLowerCase(), name: oneLine(g && g.name) })).filter((g) => g.name);
    const tags = (Array.isArray(s.tags) ? s.tags : []).map((t) => oneLine(t && (t.name || t.slug))).filter(Boolean);
    const aliases = (Array.isArray(s.aliases) ? s.aliases : []).map(oneLine).filter(Boolean).slice(0, 12);
    const desc = String(s.description || '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    const status = STATUS[oneLine(s.status).toLowerCase()] || 'UNKNOWN';
    const info = {
      title,
      image: absolute(s.coverImage),
      desc: desc || undefined,
      status,
      tags: genres.map((g) => g.name).concat(tags),
      webURL: `${SITE}/series/comic/${slug}`,
      medium: 'comics',
      ageRating: ratingOf(genres.map((g) => g.slug), !!s.nsfw, [title, aliases.join('\n'), desc]),
    };
    if (status === 'COMPLETED') info.completed = true;
    if (aliases.length) info.altTitles = aliases;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const slug = slugOf(mangaId);
    if (!slug) throw new Error('Elf Toon: unknown title id');
    const first = await this.titlePage(slug, 1);
    let rows = first.chapters.slice();
    const rest = [];
    for (let p = 2; p <= first.totalPages; p++) rest.push(this.titlePage(slug, p));
    (await Promise.all(rest)).forEach((one) => {
      rows = rows.concat(one.chapters);
    });
    const seen = new Set();
    const chapters = [];
    rows.forEach((c) => {
      const id = c && oneLine(c.id);
      const number = Number(c && c.number);
      if (!id || !Number.isFinite(number) || seen.has(id)) return;
      seen.add(id);
      const label = oneLine(c.title);
      const numberText = String(number);
      let name = `Chapter ${numberText}`;
      if (label && label !== numberText && label.toLowerCase() !== name.toLowerCase()) name += `: ${label}`;
      const price = Number(c.coinPrice) || 0;
      if (c.isLocked && !c.isFree) name += price > 0 ? ` (Locked, ${price} coins)` : ' (Locked)';
      const chapter = { id, name, number };
      const time = Date.parse(c.publishedAt);
      if (Number.isFinite(time)) chapter.time = time;
      chapters.push(chapter);
    });
    chapters.sort((a, b) => b.number - a.number);
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const slug = slugOf(mangaId);
    const id = slugOf(chapterId);
    if (!slug || !id) throw new Error('Elf Toon: unknown chapter');
    const data = await this.json(`/api/chapters/page-urls?chapterId=${encodeURIComponent(id)}`);
    const rows = Array.isArray(data && data.pages) ? data.pages : [];
    if (!rows.length) throw new Error('Elf Toon has no pages for this chapter');
    if (rows.some((p) => p && p.isRedacted)) throw new Error('Elf Toon: this chapter costs coins on the site and cannot be read here');
    if (rows.some((p) => p && p.hasFragments)) {
      throw new Error('Elf Toon: the pictures of this chapter are shuffled on the site and cannot be read here');
    }
    const pages = rows
      .filter((p) => p && p.imageUrl && (!p.kind || p.kind === 'CONTENT'))
      .sort((a, b) => Number(a.pageNumber) - Number(b.pageNumber))
      .map((p) => absolute(p.imageUrl))
      .filter(Boolean);
    if (!pages.length) throw new Error('Elf Toon has no pages for this chapter');
    return { id: String(chapterId), mangaId: slug, pages };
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
