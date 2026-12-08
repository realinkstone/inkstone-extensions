const CONFIG = {
  "name": "Nora no Fansub",
  "origin": "https://www.noranofansub.com",
  "reader": "https://www.noranofansub.com/lector"
};
const API = `${CONFIG.reader}/api/reader`;

function clean(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function timeOf(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(String(text || ''));
  if (!m || m[1] === '0000') return undefined;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
}

function toManga(comic) {
  const manga = { mangaId: String(comic.id), title: clean(comic.name) || comic.stub, image: comic.fullsized_thumb_url || comic.thumb_url || undefined, webURL: comic.href, medium: 'comics' };
  if (String(comic.adult) === '1') manga.ageRating = 18;
  return manga;
}

function chapterNumber(c) {
  const whole = Number(c.chapter) || 0;
  const sub = Number(c.subchapter) || 0;
  return sub ? parseFloat(`${whole}.${sub}`) : whole;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.comics = null;
  }

  getSourceFeeds() {
    return [
      { id: 'updated', name: 'Latest' },
      { id: 'name', name: 'A-Z' },
    ];
  }

  async all() {
    if (!this.comics) {
      const list = [];
      for (let page = 1; page <= 50; page++) {
        const response = await this.requests.schedule(App.createRequest({ url: `${API}/comics/page/${page}`, method: 'GET', headers: { Accept: 'application/json' } }));
        if (response.status === 404 && page > 1) break;
        if (response.status < 200 || response.status >= 300) throw new Error(`${CONFIG.name}: HTTP ${response.status}`);
        const data = JSON.parse(response.data);
        const comics = (data && data.comics) || [];
        comics.forEach((c) => list.push(c));
        if (comics.length === 0) break;
      }
      this.comics = list.filter((c) => String(c.hidden) !== '1');
    }
    return this.comics;
  }

  async getSearchResults(request) {
    const query = ((request && request.title) || '').trim().toLowerCase();
    const feed = (request && request.feed) || 'updated';
    const list = (await this.all()).filter((c) => clean(c.name).toLowerCase().includes(query));
    const sorted = feed === 'name' ? list.sort((a, b) => clean(a.name).localeCompare(clean(b.name))) : list.sort((a, b) => String(b.updated || '').localeCompare(String(a.updated || '')));
    return { results: sorted.map(toManga) };
  }

  async comic(mangaId) {
    const data = JSON.parse(await this.get(`${API}/comic/id/${encodeURIComponent(mangaId)}`));
    if (!data || !data.comic) throw new Error(`${CONFIG.name}: this series is no longer on the site`);
    return data;
  }

  async getMangaDetails(mangaId) {
    const { comic } = await this.comic(mangaId);
    const info = toManga(comic);
    delete info.mangaId;
    const people = [comic.author, comic.artist].map(clean).filter((p, i, all) => p && all.indexOf(p) === i);
    info.author = people.join(', ') || undefined;
    info.desc = String(comic.description || '').trim() || info.title;
    info.status = 'UNKNOWN';
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const { chapters } = await this.comic(mangaId);
    const seen = new Set();
    return (chapters || [])
      .map((row) => {
        const c = row.chapter || row;
        if (!c || !c.id || String(c.hidden) === '1' || seen.has(c.id)) return null;
        seen.add(c.id);
        const chapter = { id: String(c.id), name: clean(c.title) || `Capítulo ${chapterNumber(c)}`, number: chapterNumber(c) };
        if (Number(c.volume)) chapter.volume = String(Number(c.volume));
        const team = (row.teams || []).map((t) => clean(t.name)).filter(Boolean).join(', ');
        if (team) chapter.group = team;
        const time = timeOf(c.created);
        if (time !== undefined) chapter.time = time;
        return chapter;
      })
      .filter(Boolean)
      .sort((a, b) => b.number - a.number);
  }

  async getChapterDetails(mangaId, chapterId) {
    const data = JSON.parse(await this.get(`${API}/chapter/id/${encodeURIComponent(chapterId)}`));
    const pages = ((data && data.pages) || []).map((p) => p && p.url).filter(Boolean);
    if (!pages.length) throw new Error(`${CONFIG.name} returned no pages for this chapter`);
    return { id: chapterId, mangaId, pages };
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'application/json' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`${CONFIG.name}: HTTP ${response.status}`);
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
