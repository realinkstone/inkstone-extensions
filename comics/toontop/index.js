const SITE = 'https://toontop.io';
const API = 'https://api.toontop.io';
const IMAGE_REFERER = 'https://toontop.io/';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const FEEDS = [
  { id: 'latest', name: 'Latest Updates', sort: 'latest' },
  { id: 'views', name: 'Most Viewed', sort: 'views' },
  { id: 'top', name: 'Top Rated', sort: 'rating' },
  { id: 'bookmarks', name: 'Most Bookmarked', sort: 'bookmarks' },
  { id: 'newest', name: 'Newest Titles', sort: 'newest' },
];

const EXPLICIT_GENRES = ['adult', 'smut', 'uncensored', 'rape'];
const MATURE_GENRES = ['mature', 'ecchi', 'incest', 'milf', 'fetish', 'bdsm', 'ntr', 'doujinshi'];
const EXPLICIT_WORDS = /\bsex|\bnud(?:e|ity)\b|\bnaked\b|\blewd\b|\berotic|\bonahole|\bfuck|\bcreampie|\bcum\b|\bpussy\b|\bcock\b|\bdick\b|\bhorny\b|\bslut|\bporn|\bmilf\b|\bhentai\b|\bsmut\b|\bsperm\b|\bdildo|\bbanging\b|\bmolest|\bsextoy|\bintercourse\b|\bbreeding\b|\bhardcore\b/i;

const STATUS = { ongoing: 'ONGOING', completed: 'COMPLETED', 'on hold': 'HIATUS', 'on hiatus': 'HIATUS', hiatus: 'HIATUS', canceled: 'CANCELLED', cancelled: 'CANCELLED' };

function pause(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function oneLine(text) {
  return String(text === undefined || text === null ? '' : text).replace(/\s+/g, ' ').trim();
}

function qs(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

function genreNames(t) {
  return (Array.isArray(t && t.genres) ? t.genres : []).map((g) => oneLine(g && typeof g === 'object' ? g.name : g)).filter(Boolean);
}

function ageOf(t) {
  if (!t) return 0;
  const genres = genreNames(t).map((g) => g.toLowerCase());
  const words = [t.name].concat(Array.isArray(t.alt_names) ? t.alt_names.map((a) => (a && a.name) || '') : [], [t.alt_name || '']);
  const rating = String(t.content_rating || '').toLowerCase();
  if (t.is_adult === true || rating === 'erotica' || rating === 'pornographic') return 18;
  if (genres.some((g) => EXPLICIT_GENRES.indexOf(g) >= 0 || g.indexOf('hentai') >= 0)) return 18;
  if (words.some((w) => EXPLICIT_WORDS.test(oneLine(w)))) return 18;
  if (rating === 'suggestive' || genres.some((g) => MATURE_GENRES.indexOf(g) >= 0)) return 16;
  return 0;
}

function coverOf(url) {
  const u = oneLine(url);
  return /^https?:\/\//i.test(u) ? u : '';
}

function pageUrl(u) {
  const s = oneLine(u);
  return /^https?:\/\//i.test(s) ? s : '';
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.genres = null;
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async api(path) {
    let last = 0;
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await this.requests.schedule(
        App.createRequest({ url: `${API}${path}`, method: 'GET', headers: { 'User-Agent': UA, Accept: 'application/json' } }),
      );
      if (response.status === 429 || response.status === 502 || response.status === 503 || response.status === 504) {
        last = response.status;
        await pause(700);
        continue;
      }
      if (response.status === 404) throw new Error('Toontop: not found (HTTP 404)');
      if (response.status < 200 || response.status >= 300) throw new Error(`Toontop: HTTP ${response.status}`);
      let body = null;
      try {
        body = typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
      } catch (e) {
        throw new Error('Toontop answered something that is not JSON');
      }
      if (!body || body.success === false) throw new Error('Toontop: ' + ((body && body.message) || 'request refused'));
      return body.data;
    }
    throw new Error(`Toontop: HTTP ${last}`);
  }

  async getSearchTags() {
    if (!this.genres) {
      let list = [];
      try {
        const data = await this.api('/genres');
        list = Array.isArray(data && data.items) ? data.items : [];
      } catch (e) {
        console.error('Toontop genre list failed: ' + (e && e.message));
      }
      this.genres = list
        .map((g) => ({ id: oneLine(g && g.slug).toLowerCase(), label: oneLine(g && g.name) }))
        .filter((g) => /^[a-z0-9-]+$/.test(g.id) && g.label);
    }
    return this.genres.map((g) => ({ id: g.id, label: g.label }));
  }

  async getSearchResults(request, metadata) {
    const query = oneLine(request && request.title);
    const feed = FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0];
    const genres = (Array.isArray(request && request.includedTags) ? request.includedTags : [])
      .map((t) => oneLine(t && typeof t === 'object' ? t.id || t.label : t).toLowerCase())
      .filter((g) => /^[a-z0-9-]+$/.test(g));
    const page = (metadata && Number(metadata.page)) || 1;
    const data = await this.api(
      '/titles/search?' + qs({ page, limit: 20, sort: feed.sort, q: query, genres: genres.join(',') }),
    );
    const items = Array.isArray(data && data.items) ? data.items : [];
    const results = [];
    for (const it of items) {
      if (!it || !it.id || !oneLine(it.name) || it.is_raw === true) continue;
      const card = {
        mangaId: String(it.id),
        title: oneLine(it.name),
        image: coverOf(it.cover),
        referer: IMAGE_REFERER,
        medium: 'comics',
        ageRating: ageOf(it),
        tags: genreNames(it),
        summary: oneLine(it.summary),
        webURL: it.url ? SITE + it.url : undefined,
      };
      results.push(card);
    }
    const more = !!(data && data.pagination && data.pagination.has_next);
    return { results, metadata: more ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const d = await this.api(`/titles/${encodeURIComponent(mangaId)}`);
    const t = d && d.title;
    if (!t || !oneLine(t.name)) throw new Error('Toontop: title not found');
    if (t.is_raw === true) throw new Error('Toontop: this title is a raw scan, not an English translation');
    const info = {
      title: oneLine(t.name),
      image: coverOf(t.cover),
      referer: IMAGE_REFERER,
      desc: oneLine(t.summary) ? String(t.summary).replace(/\r/g, '').trim() : undefined,
      status: STATUS[oneLine(t.status).toLowerCase()] || 'UNKNOWN',
      tags: genreNames(t),
      webURL: t.url ? SITE + t.url : undefined,
      medium: 'comics',
      ageRating: ageOf(t),
    };
    const authors = (Array.isArray(t.authors) ? t.authors : []).map((a) => oneLine(a && a.name)).filter(Boolean);
    if (authors.length) info.author = authors.join(', ');
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const data = await this.api(`/titles/${encodeURIComponent(mangaId)}/chapters`);
    const rows = Array.isArray(data && data.chapters) ? data.chapters : [];
    const chapters = [];
    for (const ch of rows) {
      if (!ch || !ch.id) continue;
      const number = Number(ch.number);
      const row = {
        id: String(ch.id),
        chapterId: String(ch.id),
        name: oneLine(ch.name) || (Number.isFinite(number) ? `Chapter ${number}` : 'Chapter'),
        number: Number.isFinite(number) ? number : 0,
      };
      const time = Date.parse(ch.updated_at || '');
      if (Number.isFinite(time)) row.time = time;
      chapters.push(row);
    }
    if (!chapters.length) throw new Error('Toontop has no chapters for this title yet');
    chapters.sort((a, b) => b.number - a.number);
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const d = await this.api(`/titles/${encodeURIComponent(mangaId)}/chapters/${encodeURIComponent(chapterId)}/images`);
    const pages = (Array.isArray(d && d.images) ? d.images : []).map(pageUrl).filter(Boolean);
    if (!pages.length) throw new Error('Toontop has no pages for this chapter yet');
    return { id: String(chapterId), mangaId, pages, referer: IMAGE_REFERER };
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
