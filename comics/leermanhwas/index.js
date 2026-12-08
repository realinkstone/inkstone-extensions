const SITE = 'https://leermanhwas.com';

const GENRES = [
  ['accion', 'Acción'], ['adulto', 'Adulto'], ['aventura', 'Aventura'], ['ciencia-ficcion', 'Ciencia ficción'], ['comedia', 'Comedia'],
  ['drama', 'Drama'], ['ecchi', 'Ecchi'], ['familia', 'Familia'], ['fantasia', 'Fantasía'], ['harem', 'Harem'],
  ['isekai', 'Isekai'], ['josei', 'Josei'], ['maduro', 'Maduro'], ['magia', 'Magia'], ['recuentos-de-la-vida', 'Recuentos de la vida'],
  ['reencarnacion', 'Reencarnación'], ['romance', 'Romance'], ['seinen', 'Seinen'], ['shonen', 'Shonen'], ['sin-censura', 'Sin censura'],
  ['smut', 'Smut'], ['sobrenatural', 'Sobrenatural'], ['supervivencia', 'Supervivencia'], ['vida-escolar', 'Vida escolar'],
];

function absolute(src) {
  return src && src.startsWith('/') ? SITE + src : src;
}

function slugOf(href) {
  return (/\/manhwa\/([^/?#]+)\/?$/.exec(href || '') || [])[1];
}

function ageFromTags(tags) {
  const list = (Array.isArray(tags) ? tags : []).map((t) => String(t || '')).filter((t) => !/adult cast|elenco adulto/i.test(t));
  if (list.some((t) => /hentai|er[o\u00f3]tic|smut|porn|\+\s?18|18\s?\+|xxx/i.test(t))) return 18;
  if (list.some((t) => /ecchi|adulto|adult|mature|maduro/i.test(t))) return 16;
  return 0;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 2 } });
  }

  async getSearchTags() {
    return GENRES.map(([id, label]) => ({ id, label }));
  }

  async getSearchResults(request, metadata) {
    const page = await this.getSearchResultsUnrated(request, metadata);
    const asked = (request && request.includedTags) || [];
    if (asked.length && page && Array.isArray(page.results)) {
      const names = await this.tagNames();
      const age = ageFromTags(asked.map((t) => names[String(t && t.id)] || (t && (t.label || t.id)) || ''));
      if (age) page.results.forEach((r) => (r.ageRating = Math.max(r.ageRating || 0, age)));
    }
    return page;
  }

  async tagNames() {
    if (this.tagNameMap) return this.tagNameMap;
    const map = {};
    try {
      ((await this.getSearchTags()) || []).forEach((t) => {
        if (t && t.id !== undefined) map[String(t.id)] = String(t.label || t.name || t.id);
      });
      this.tagNameMap = map;
    } catch (e) {
      if (e && e.kind === 'challenge') throw e;
    }
    return map;
  }

  async getSearchResultsUnrated(request, metadata) {
    const query = ((request && request.title) || '').trim();
    const tags = (request && request.includedTags) || [];
    const page = (metadata && metadata.page) || 1;
    const url = query
      ? `${SITE}/search/?s=${encodeURIComponent(query)}&page=${page}`
      : tags.length
        ? `${SITE}/genero/${encodeURIComponent(tags[0].id)}/page/${page}/`
        : `${SITE}/page/${page}/`;
    const $ = cheerio.load(await this.get(url));
    const titles = $('.latest-list .latest-item, .list .list-item')
      .map((i, el) => {
        const link = $(el).find('.latest-right a:has(h3), .latest-right a:has(h4), .item-title a').first();
        const mangaId = slugOf(link.attr('href'));
        return mangaId && { mangaId, title: link.text().trim(), image: absolute($(el).find('.latest-left img, .item-img img').attr('src')), medium: 'comics' };
      })
      .get()
      .filter(Boolean);
    const results = Array.from(new Map(titles.map((title) => [title.mangaId, title])).values());
    return { results, metadata: results.length && $('#pagination li.next a').length ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const result = await this.getMangaDetailsUnrated(mangaId);
    const info = result && result.mangaInfo;
    if (info && info.ageRating === undefined) {
      const age = ageFromTags(info.tags);
      if (age) info.ageRating = age;
    }
    return result;
  }

  async getMangaDetailsUnrated(mangaId) {
    const $ = cheerio.load(await this.get(`${SITE}/manhwa/${encodeURIComponent(mangaId)}/`));
    const info = (label) => $('.main-info-list li').filter((i, el) => $(el).find('h5').text().trim().replace(/:$/, '') === label).first();
    const status = info('Estado').children().not('h5').text().trim().toLowerCase();
    return {
      mangaInfo: {
        title: $('h1.main-info-title').first().text().trim() || mangaId,
        image: absolute($('img.img-cover').attr('src')),
        desc: $('.short-desc-content p').map((i, el) => $(el).text().trim()).get().filter(Boolean).join('\n\n'),
        status: status === 'ongoing' ? 'ONGOING' : status === 'completed' ? 'COMPLETED' : 'UNKNOWN',
        tags: info('Géneros').find('a').map((i, el) => $(el).text().trim()).get(),
        webURL: `${SITE}/manhwa/${mangaId}/`,
        medium: 'comics',
      },
    };
  }

  async getChapters(mangaId) {
    const $ = cheerio.load(await this.get(`${SITE}/manhwa/${encodeURIComponent(mangaId)}/`));
    const chapters = $('ul.chapter-list li a[href]')
      .map((i, el) => {
        const id = (/\/manhwa\/[^/]+\/([^/?#]+)/.exec($(el).attr('href')) || [])[1];
        const name = $(el).find('.chapter-name').text().trim() || $(el).attr('title');
        const number = parseFloat((/([\d.]+)\s*$/.exec(name) || [])[1]);
        return id && { id, chapterId: id, name, number: Number.isNaN(number) ? undefined : number };
      })
      .get()
      .filter(Boolean);
    return Array.from(new Map(chapters.map((chapter) => [chapter.id, chapter])).values());
  }

  async getChapterDetails(mangaId, chapterId) {
    const $ = cheerio.load(await this.get(`${SITE}/manhwa/${encodeURIComponent(mangaId)}/${encodeURIComponent(chapterId)}/`));
    const pages = $('.reading-content img, .read-content img').map((i, el) => absolute($(el).attr('src') || $(el).attr('data-src'))).get().filter(Boolean);
    return { id: chapterId, mangaId, pages };
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'text/html' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`Leer Manhwas: HTTP ${response.status} from ${url}`);
    return String(response.data);
  }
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
