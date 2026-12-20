const SITE = 'https://lectorfenix.com';
const IMAGE_HEADERS = { 'Sec-Fetch-Dest': 'image' };

const STATUS = { ongoing: 'ONGOING', completed: 'COMPLETED', finalizado: 'COMPLETED', hiatus: 'HIATUS', pausa: 'HIATUS' };

function resolve(data, index, seen) {
  if (seen.has(index)) return seen.get(index);
  const value = data[index];
  if (!value || typeof value !== 'object') return value;
  const out = Array.isArray(value) ? [] : {};
  seen.set(index, out);
  for (const key of Object.keys(value)) out[key] = typeof value[key] === 'number' ? resolve(data, value[key], seen) : value[key];
  return out;
}

function payload(json, ...keys) {
  for (const node of json.nodes || []) {
    const data = node && node.data;
    const index = data ? data.findIndex((item) => item && typeof item === 'object' && !Array.isArray(item) && keys.some((key) => key in item)) : -1;
    if (index >= 0) return resolve(data, index, new Map());
  }
  throw new Error(`MangoLibreria: the page data has no ${keys.join(' or ')}`);
}

function nsfw(comic) {
  return comic.isNsfw || comic.is_content_nsfw ? 18 : undefined;
}

function img(src) {
  return typeof src === 'string' && /^https?:\/\/[^/]*ikigaimangas\.cloud\//.test(src) ? `${SITE}/api/img/ikigai.webp?url=${encodeURIComponent(src)}` : src;
}

function slugOf(path) {
  return (/\/comics\/([^/?#]+)/.exec(path || '') || [])[1];
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
  }

  async getSearchTags() {
    if (!this.genres) {
      this.genres = this.get(`${SITE}/api/comics/genres`).then((list) => {
        const seen = new Set();
        return (Array.isArray(list) ? list : [])
          .filter((genre) => genre && typeof genre.name === 'string' && Number(genre.comicCount) > 0)
          .map((genre) => genre.name.trim())
          .filter((name) => name && !name.includes(',') && !seen.has(name.toLowerCase()) && seen.add(name.toLowerCase()))
          .map((name) => ({ id: name, label: name }))
          .sort((a, b) => a.label.localeCompare(b.label));
      });
      this.genres.catch(() => (this.genres = null));
    }
    try {
      return await this.genres;
    } catch (e) {
      console.error('MangoLibreria: the genre list could not be loaded', e);
      return [];
    }
  }

  async comicsList(page, sort, search, genres) {
    const address = (names) => `${SITE}/comics/__data.json?x-sveltekit-invalidated=01&page=${page}${sort}${search}${names ? `&genres=${names}` : ''}`;
    let json = await this.get(address(genres));
    if (json && json.type === 'redirect') {
      const canonical = (/[?&]genres=([^&]*)/.exec(json.location || '') || [])[1];
      if (!canonical || canonical === genres) throw new Error(`MangoLibreria: the genre ${decodeURIComponent(genres || '')} is not known to the site`);
      json = await this.get(address(canonical));
    }
    return payload(json, 'comics');
  }

  getSourceFeeds() {
    return [
      { id: 'views', name: 'Popular' },
      { id: 'latest', name: 'Latest Updates' },
    ];
  }

  async getSearchResults(request, metadata) {
    const query = ((request && request.title) || '').trim();
    const page = (metadata && metadata.page) || 1;
    const sort = query || (request && request.feed === 'latest') ? '' : '&sort=views';
    const search = query ? `&q=${encodeURIComponent(query)}` : '';
    const chosen = (Array.isArray(request && request.includedTags) ? request.includedTags : [])
      .map((tag) => String(tag && typeof tag === 'object' ? tag.id || tag.label : tag).trim())
      .filter((name) => name && !name.includes(','));
    const list = await this.comicsList(page, sort, search, chosen.length ? encodeURIComponent(chosen.join(',')) : '');
    const results = list.comics
      .map((comic) => ({ mangaId: slugOf(comic.urlPath), title: comic.name, image: img(comic.urlCover || comic.coverImage), headers: IMAGE_HEADERS, ageRating: nsfw(comic), medium: 'comics' }))
      .filter((title) => title.mangaId && title.title);
    return { results, metadata: results.length && list.page < list.totalPages ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const comic = await this.comic(mangaId);
    return {
      mangaInfo: {
        title: comic.title || mangaId,
        image: img(comic.coverImage),
        headers: IMAGE_HEADERS,
        ageRating: nsfw(comic),
        desc: comic.description || '',
        author: comic.author || undefined,
        artist: comic.artist || undefined,
        status: STATUS[String(comic.status || '').toLowerCase()] || 'UNKNOWN',
        tags: (comic.genres || []).map((genre) => (typeof genre === 'string' ? genre : genre && genre.name)).filter(Boolean),
        webURL: `${SITE}/comics/${mangaId}`,
        medium: 'comics',
      },
    };
  }

  async getChapters(mangaId) {
    const comic = await this.comic(mangaId);
    return comic.comicScans
      .flatMap((scan) => (scan.chapters || []).map((chapter) => {
        const time = Date.parse(chapter.releaseDate || chapter.createdAt);
        const id = (/\/chapters\/([^/?#]+)/.exec(chapter.chapterPath || '') || [])[1] || String(chapter.id);
        return {
          id,
          chapterId: id,
          name: `Capítulo ${chapter.chapterNumber}`,
          number: Number.isFinite(+chapter.chapterNumber) ? +chapter.chapterNumber : undefined,
          group: (scan.scanGroup && scan.scanGroup.name) || undefined,
          time: Number.isNaN(time) ? undefined : time,
        };
      }))
      .sort((a, b) => b.number - a.number);
  }

  async getChapterDetails(mangaId, chapterId) {
    const chapter = payload(await this.get(`${SITE}/comics/${encodeURIComponent(mangaId)}/chapters/${encodeURIComponent(chapterId)}/__data.json?x-sveltekit-invalidated=01`), 'url_pages', 'urlPages');
    const pages = (chapter.url_pages || chapter.urlPages || []).filter((src) => typeof src === 'string' && !/banner/i.test(src)).map(img);
    return { id: chapterId, mangaId, pages, headers: IMAGE_HEADERS };
  }

  async comic(mangaId) {
    return payload(await this.get(`${SITE}/comics/${encodeURIComponent(mangaId)}/__data.json?x-sveltekit-invalidated=01`), 'comicScans');
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'application/json' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`MangoLibreria: HTTP ${response.status} from ${url}`);
    return JSON.parse(response.data);
  }
}

(function dropBadCovers() {
  const proto = Source.prototype;
  const inner = proto.getSearchResults;
  if (typeof inner !== 'function') return;
  proto.getSearchResults = async function () {
    const out = await inner.apply(this, arguments);
    const list = Array.isArray(out) ? out : out && out.results;
    if (Array.isArray(list)) list.forEach((m) => { if (m && !/^https?:\/\//.test(String(m.image || ''))) delete m.image; });
    return out;
  };
})();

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
