const SITE = 'https://lecturacelestialmoon.site';
const API = `${SITE}/api/index.php`;
const STATUS = { 'en emisión': 'ONGOING', finalizada: 'COMPLETED', finalizado: 'COMPLETED', 'en pausa': 'HIATUS', cancelada: 'CANCELLED' };

function absolute(url) {
  const u = String(url || '').trim();
  if (!u) return undefined;
  return /^https?:\/\//.test(u) ? u : SITE + (u.charAt(0) === '/' ? '' : '/') + u;
}

function numberText(n) {
  return String(Number(n));
}

function timeOf(text) {
  const t = String(text || '').trim();
  if (!t) return undefined;
  const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(t) ? `${t.replace(' ', 'T')}-03:00` : t;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? undefined : ms;
}

function toManga(book) {
  const manga = { mangaId: book.id, title: book.title, image: absolute(book.cover), webURL: `${SITE}/obra/${book.id}`, medium: 'comics' };
  if (book.adult) manga.ageRating = 18;
  return manga;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.state = null;
    this.loadedAt = 0;
  }

  getSourceFeeds() {
    return [
      { id: 'week', name: 'Popular this week' },
      { id: 'latest', name: 'Latest' },
      { id: 'views', name: 'Most views' },
    ];
  }

  async catalog() {
    if (!this.state || Date.now() - this.loadedAt > 600000) {
      const data = JSON.parse(await this.get(`${API}?action=public`));
      if (!data || !data.state || !Array.isArray(data.state.books)) throw new Error('CelestialMoon: the catalog changed');
      this.state = data.state;
      this.loadedAt = Date.now();
    }
    return this.state;
  }

  chaptersOf(state, book) {
    const imported = (book.importedChapters || [])
      .filter((c) => c.status === 'Publicado')
      .map((c) => {
        const label = /^\d/.test(String(c.label || '')) ? `Capítulo ${String(c.label).replace(/^0+(?=\d)/, '')}` : String(c.label || `Capítulo ${numberText(c.number)}`);
        return { id: numberText(c.number), name: !c.title || label.toLowerCase().includes(String(c.title).toLowerCase()) ? label : `${label} - ${c.title}`, number: Number(c.number), time: timeOf(c.date) };
      });
    const uploaded = (state.chapters || [])
      .filter((c) => c.book === book.id && c.status === 'Publicado')
      .map((c) => ({ id: numberText(c.number), name: `Capítulo ${numberText(c.number)}${c.title ? ` - ${c.title}` : ''}`, number: Number(c.number), time: timeOf(c.date) }));
    const seen = new Set();
    return imported
      .concat(uploaded)
      .filter((c) => !seen.has(c.id) && seen.add(c.id))
      .map((c) => {
        if (c.time === undefined) delete c.time;
        return c;
      })
      .sort((a, b) => b.number - a.number);
  }

  async getSearchTags() {
    const seen = new Set();
    (await this.catalog()).books.forEach((b) => (b.genres || []).forEach((g) => seen.add(g)));
    return Array.from(seen).map((g) => ({ id: g, label: g }));
  }

  async getSearchResults(request) {
    const state = await this.catalog();
    const query = ((request && request.title) || '').trim().toLowerCase();
    const tags = ((request && request.includedTags) || []).map((t) => t.id);
    const feed = (request && request.feed) || 'week';
    let books = state.books
      .filter((b) => b.visibility === 'Publicada')
      .filter((b) => [b.title, b.alt].concat(b.genres || []).join(' ').toLowerCase().includes(query))
      .filter((b) => tags.every((t) => (b.genres || []).includes(t)));
    if (feed === 'latest') {
      const last = new Map(books.map((b) => [b.id, Math.max(0, ...this.chaptersOf(state, b).map((c) => c.time || 0))]));
      books = books.sort((a, b) => last.get(b.id) - last.get(a.id));
    } else if (feed === 'views') {
      books = books.sort((a, b) => (b.views || 0) - (a.views || 0));
    } else {
      books = books.sort((a, b) => ((b.periodViews && b.periodViews.week) || 0) - ((a.periodViews && a.periodViews.week) || 0));
    }
    return { results: books.map(toManga) };
  }

  async book(mangaId) {
    const state = await this.catalog();
    const found = state.books.find((b) => b.id === mangaId && b.visibility === 'Publicada');
    if (!found) throw new Error('CelestialMoon: this series is no longer published');
    return { state, book: found };
  }

  async getMangaDetails(mangaId) {
    const { book } = await this.book(mangaId);
    const info = toManga(book);
    delete info.mangaId;
    info.author = book.author || undefined;
    info.tags = (book.genres || []).concat(book.adult ? ['+18'] : []);
    info.status = STATUS[String(book.status || '').toLowerCase()] || 'UNKNOWN';
    info.completed = info.status === 'COMPLETED';
    info.desc = [book.ratingCount > 0 ? `★ ${book.rating}/10 · ${book.ratingCount} valoraciones` : '', String(book.synopsis || '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim(), book.alt ? `Otros nombres: ${book.alt}` : '']
      .filter(Boolean)
      .join('\n\n') || info.title;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const { state, book } = await this.book(mangaId);
    return this.chaptersOf(state, book);
  }

  async getChapterDetails(mangaId, chapterId) {
    const data = JSON.parse(await this.get(`${API}?action=chapter&book=${encodeURIComponent(mangaId)}&number=${encodeURIComponent(chapterId)}`));
    const pages = ((data && data.chapter && data.chapter.pages) || []).map((p) => absolute(p && p.src)).filter(Boolean);
    if (!pages.length) throw new Error('CelestialMoon returned no pages for this chapter');
    return { id: chapterId, mangaId, pages };
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'application/json' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`CelestialMoon: HTTP ${response.status}`);
    return String(response.data);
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
