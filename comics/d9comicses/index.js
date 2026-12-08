const SITE = 'https://d9comics.com';
const LANG = 'es';

function absolute(url) {
  const u = String(url || '').trim();
  if (!u) return undefined;
  return /^https?:\/\//.test(u) ? u : SITE + (u.charAt(0) === '/' ? '' : '/') + u;
}

function local(map) {
  const values = map || {};
  return [values[LANG]].concat(Object.keys(values).map((k) => values[k])).find((v) => v && String(v).trim()) || '';
}

function dateOf(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(text || ''));
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : undefined;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.data = null;
  }

  async catalogue() {
    if (!this.data) {
      const [series, comics] = await Promise.all([this.get(`${SITE}/api/series`), this.get(`${SITE}/api/comics`)]);
      this.data = {
        series: (JSON.parse(series).series || []).filter((s) => !s.langs || s.langs.includes(LANG)),
        comics: (JSON.parse(comics).comics || []).filter((c) => c.lang === LANG && !c.hidden),
      };
    }
    return this.data;
  }

  entries(data) {
    const series = data.series
      .map((s) => {
        const issues = data.comics.filter((c) => c.seriesId === s.id);
        if (!issues.length) return null;
        return { mangaId: `series:${s.id}`, title: local(s.titles) || s.id, image: absolute(s.cover), latest: Math.max(...issues.map((c) => dateOf(c.date) || 0)), webURL: `${SITE}/series/${s.id}.html?lang=${LANG}`, medium: 'comics' };
      })
      .filter(Boolean);
    const singles = data.comics
      .filter((c) => !c.seriesId)
      .map((c) => ({ mangaId: `comic:${c.url}`, title: c.title, image: absolute(c.cover), latest: dateOf(c.date) || 0, webURL: absolute(c.url), medium: 'comics' }));
    return series.concat(singles);
  }

  getSourceFeeds() {
    return [
      { id: 'all', name: 'All' },
      { id: 'latest', name: 'Latest' },
    ];
  }

  async getSearchResults(request) {
    const query = ((request && request.title) || '').trim().toLowerCase();
    let list = this.entries(await this.catalogue()).filter((e) => e.title.toLowerCase().includes(query));
    if (request && request.feed === 'latest') list = list.sort((a, b) => b.latest - a.latest);
    return { results: list.map((e) => ({ mangaId: e.mangaId, title: e.title, image: e.image, webURL: e.webURL, medium: e.medium })) };
  }

  async getMangaDetails(mangaId) {
    const data = await this.catalogue();
    if (mangaId.indexOf('series:') === 0) {
      const s = data.series.find((x) => x.id === mangaId.slice(7));
      if (!s) throw new Error('D9 Comics: this series is no longer listed');
      const status = { ongoing: 'ONGOING', completed: 'COMPLETED' }[s.status] || 'UNKNOWN';
      return {
        mangaInfo: { title: local(s.titles) || s.id, image: absolute(s.cover), desc: local(s.descriptions) || local(s.titles), author: (s.authors || []).join(', ') || undefined, tags: s.tags || [], status, completed: status === 'COMPLETED', webURL: `${SITE}/series/${s.id}.html?lang=${LANG}`, medium: 'comics' },
      };
    }
    const c = data.comics.find((x) => x.url === mangaId.slice(6));
    if (!c) throw new Error('D9 Comics: this comic is no longer listed');
    return { mangaInfo: { title: c.title, image: absolute(c.cover), desc: c.title, author: (c.authors || []).join(', ') || undefined, tags: c.tags || [], status: 'COMPLETED', completed: true, webURL: absolute(c.url), medium: 'comics' } };
  }

  async getChapters(mangaId) {
    const data = await this.catalogue();
    const list = mangaId.indexOf('series:') === 0 ? data.comics.filter((c) => c.seriesId === mangaId.slice(7)) : data.comics.filter((c) => c.url === mangaId.slice(6));
    return list
      .map((c) => {
        const chapter = { id: c.url, name: c.private ? `${c.title} (Locked, purchase)` : c.title };
        if (typeof c.issueNumber === 'number') chapter.number = c.issueNumber;
        const time = dateOf(c.date);
        if (time !== undefined) chapter.time = time;
        return chapter;
      })
      .sort((a, b) => (b.number || 0) - (a.number || 0) || (b.time || 0) - (a.time || 0));
  }

  async getChapterDetails(mangaId, chapterId) {
    if (chapterId.indexOf('/private/') === 0) return { id: chapterId, mangaId, pages: [] };
    const html = await this.get(absolute(chapterId));
    const m = /window\.DB=\{Comic:([\s\S]+?)\};/.exec(html);
    if (!m) throw new Error('D9 Comics: the reader page changed');
    const pages = (JSON.parse(m[1]).pages || []).map(absolute).filter(Boolean);
    if (!pages.length) throw new Error('D9 Comics returned no pages for this comic');
    return { id: chapterId, mangaId, pages };
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'application/json, text/html' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`D9 Comics: HTTP ${response.status}`);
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
