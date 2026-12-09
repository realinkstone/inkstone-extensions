const SITE = 'https://toonverse.net';
const API = 'https://api.toonverse.net/api';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const PAGE = 48;

const FEEDS = [
  { id: 'popular', name: 'Most Viewed', sortBy: 'popular' },
  { id: 'updated', name: 'Recently Updated', sortBy: 'updated' },
  { id: 'rating', name: 'Top Rated', sortBy: 'rating' },
];

const GENRES_FALLBACK = [
  'Action', 'Adventure', 'Comedy', 'Drama', 'Dungeons', 'Ecchi', 'Fantasy', 'Horror', 'Mecha', 'Music', 'Mystery', 'Necromancer', 'Police',
  'Psychological', 'Romance', 'Sci-Fi', 'Sexually Explicit', 'Slice of Life', 'Sports', 'Supernatural', 'Thriller', 'Violence',
];

const SIXTEEN_TAGS = ['Psychosexual', 'Non consenual', 'Gore', 'Light spice'];

const STATUS = { ongoing: 'ONGOING', completed: 'COMPLETED', hiatus: 'HIATUS', cancelled: 'CANCELLED', dropped: 'CANCELLED' };

function pause(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function oneLine(text) {
  return String(text === undefined || text === null ? '' : text).replace(/\s+/g, ' ').trim();
}

function absolute(u) {
  const s = oneLine(u);
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  return s.charAt(0) === '/' ? SITE + s : '';
}

function ageOf(x) {
  const genres = (Array.isArray(x && x.genres) ? x.genres : []).map((g) => oneLine(g && g.name));
  const tags = (Array.isArray(x && x.tags) ? x.tags : []).map((t) => oneLine(t && t.name));
  if ((x && x.isAdult === true) || genres.indexOf('Sexually Explicit') >= 0) return 18;
  if (genres.indexOf('Ecchi') >= 0 || tags.some((t) => SIXTEEN_TAGS.indexOf(t) >= 0)) return 16;
  return 0;
}

function authorOf(raw) {
  const s = oneLine(raw);
  return s && s.toLowerCase() !== 'unknown' ? s : '';
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.pending = new Map();
    this.genres = null;
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async api(path) {
    let last = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      let response;
      try {
        response = await this.requests.schedule(App.createRequest({ url: `${API}${path}`, method: 'GET', headers: { 'User-Agent': UA, Accept: 'application/json' } }));
      } catch (e) {
        if (attempt === 1) throw e;
        await pause(700);
        continue;
      }
      last = response;
      if (response.status === 200) {
        let body;
        try {
          body = typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
        } catch (e) {
          throw new Error('ToonVerse answered something that is not JSON');
        }
        if (!body || body.success !== true) {
          const message = oneLine(body && body.error && body.error.message);
          throw new Error(message ? `ToonVerse: ${message}` : 'ToonVerse answered without success');
        }
        return body.data;
      }
      if (response.status === 404) throw new Error('ToonVerse: not found (HTTP 404)');
      if (response.status !== 429 && (response.status < 502 || response.status > 504)) break;
      await pause(700);
    }
    throw new Error(`ToonVerse: HTTP ${last ? last.status : 0}`);
  }

  async getSearchTags() {
    if (!this.genres) {
      let list = null;
      try {
        const data = await this.api('/series/genres');
        if (Array.isArray(data) && data.length) {
          list = data.map((g) => ({ id: oneLine(g && g.slug), label: oneLine(g && g.name) })).filter((g) => g.id && g.label);
        }
      } catch (e) {
        console.error('ToonVerse genre list failed: ' + (e && e.message));
      }
      this.genres = list && list.length ? list : GENRES_FALLBACK.map((name) => ({ id: name.toLowerCase().replace(/\s+/g, '-'), label: name }));
    }
    return this.genres;
  }

  async getSearchResults(request, metadata) {
    const query = oneLine(request && request.title);
    const wanted = FEEDS.find((f) => f.id === (request && request.feed));
    const feed = wanted || FEEDS.find((f) => f.id === 'updated');
    const names = (Array.isArray(request && request.includedTags) ? request.includedTags : [])
      .map((t) => oneLine(t && typeof t === 'object' ? t.id || t.label : t))
      .filter(Boolean);
    const offset = metadata && Number(metadata.offset) > 0 ? Math.floor(Number(metadata.offset)) : 0;
    let path = `/series?limit=${PAGE}&offset=${offset}`;
    if (query) path += `&search=${encodeURIComponent(query)}&sortBy=relevance&sortOrder=desc`;
    else path += `&sortBy=${feed.sortBy}&sortOrder=desc`;
    if (names.length) path += `&genres=${encodeURIComponent(names.join(','))}&genreMode=and`;
    const data = await this.api(path);
    const list = Array.isArray(data && data.items) ? data.items : [];
    const results = [];
    for (const it of list) {
      const title = oneLine(it && it.title);
      const slug = oneLine(it && it.slug);
      if (!it || !slug || !title) continue;
      const card = { mangaId: slug, title, image: absolute(it.coverUrl), medium: 'comics', ageRating: ageOf(it) };
      const author = authorOf(it.author);
      if (author) card.author = author;
      results.push(card);
    }
    const more = !!(data && data.hasMore === true) && list.length > 0;
    return { results, metadata: more ? { offset: offset + list.length } : undefined };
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

  detail(slug) {
    return this.once(`d:${slug}`, () => this.api(`/series/slug/${encodeURIComponent(slug)}`));
  }

  async getMangaDetails(mangaId) {
    const m = await this.detail(mangaId);
    const title = oneLine(m && m.title);
    if (!title) throw new Error('ToonVerse: title not found');
    const genres = (Array.isArray(m.genres) ? m.genres : []).map((g) => oneLine(g && g.name)).filter(Boolean);
    const tags = (Array.isArray(m.tags) ? m.tags : []).map((t) => oneLine(t && t.name)).filter(Boolean);
    const info = {
      title,
      image: absolute(m.coverUrl),
      status: STATUS[oneLine(m.status).toLowerCase()] || 'UNKNOWN',
      tags: genres.concat(tags.filter((t) => genres.indexOf(t) < 0)),
      webURL: `${SITE}/series/${oneLine(m.slug) || mangaId}`,
      medium: 'comics',
      ageRating: ageOf(m),
    };
    const desc = String(m.description === undefined || m.description === null ? '' : m.description).trim();
    if (desc) info.desc = desc;
    const author = authorOf(m.author);
    const artist = authorOf(m.artist);
    const names = [author, artist].filter((n, i, all) => n && all.indexOf(n) === i);
    if (names.length) info.author = names.join(', ');
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const m = await this.detail(mangaId);
    const id = oneLine(m && m.id);
    if (!id) throw new Error('ToonVerse: title not found');
    const rows = [];
    let offset = 0;
    let total = 0;
    do {
      const data = await this.api(`/series/${encodeURIComponent(id)}/chapters?limit=500&offset=${offset}`);
      const list = Array.isArray(data && data.chapters) ? data.chapters : [];
      total = Number(data && data.total) || 0;
      if (!list.length) break;
      rows.push(...list);
      offset += list.length;
    } while (offset < total);
    const seen = new Set();
    const chapters = [];
    for (const r of rows) {
      const number = Number(r && r.number);
      if (!Number.isFinite(number)) continue;
      const key = String(number);
      if (seen.has(key)) continue;
      seen.add(key);
      const chapter = { id: key, name: oneLine(r.title) || `Chapter ${key}`, number };
      const time = Date.parse(String(r.publishedAt || ''));
      if (Number.isFinite(time)) chapter.time = time;
      chapters.push(chapter);
    }
    if (!chapters.length) throw new Error('ToonVerse has no chapters for this title yet');
    chapters.sort((a, b) => b.number - a.number);
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const number = oneLine(chapterId);
    if (!/^\d+(\.\d+)?$/.test(number)) throw new Error('ToonVerse: unknown chapter ' + number);
    const data = await this.api(`/reading/chapter/${encodeURIComponent(mangaId)}/${encodeURIComponent(number)}`);
    const raw = data && data.chapter && Array.isArray(data.chapter.pages) ? data.chapter.pages : [];
    const pages = raw.map((p) => absolute(p && p.imageUrl)).filter(Boolean);
    if (!pages.length) throw new Error('ToonVerse has no pages for this chapter yet');
    return { id: number, mangaId, pages };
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
