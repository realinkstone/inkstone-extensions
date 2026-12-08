const SITE = 'https://es.wikisource.org';
const API = `${SITE}/w/api.php`;
const USER_AGENT = 'InkstoneWikisource/1.0 (https://github.com/realinkstone/inkstone-extensions)';
const LOGO = 'https://upload.wikimedia.org/wikipedia/commons/thumb/4/4c/Wikisource-logo.svg/330px-Wikisource-logo.svg.png';

const IMAGE_HEADERS = { 'User-Agent': USER_AGENT };

const PAGE_SIZE = 30;
const PAGE_CACHE_MS = 5 * 60 * 1000;

const CATEGORIES = [
  { id: 'Novelas', label: 'Novelas' },
  { id: 'Novelas_cortas', label: 'Novelas cortas' },
  { id: 'Cuentos', label: 'Cuentos' },
  { id: 'Leyendas', label: 'Leyendas' },
  { id: 'Fábulas', label: 'Fábulas' },
  { id: 'Ensayos', label: 'Ensayos' },
  { id: 'Teatro', label: 'Teatro' },
  { id: 'Poesías', label: 'Poesía' },
];

function wikiUrl(title) {
  return `${SITE}/wiki/${encodeURIComponent(title.replace(/ /g, '_')).replace(/%2F/g, '/')}`;
}

function titleOfHref(href) {
  const match = /^\/wiki\/([^?#]+)/.exec(href || '');
  return match ? decodeURIComponent(match[1]).replace(/_/g, ' ') : null;
}

function partialOf(page) {
  return {
    mangaId: page.title,
    title: page.title,
    image: LOGO,
    headers: IMAGE_HEADERS,
    webURL: wikiUrl(page.title),
    medium: 'novel',
  };
}

function subpagesOf(html, title) {
  const $ = cheerio.load(html);
  const found = [];
  $('a[href^="/wiki/"]').each((i, el) => {
    if ($(el).closest('#headertemplate').length) return;
    const linked = titleOfHref($(el).attr('href'));
    if (linked && linked.startsWith(`${title}/`) && !found.some((item) => item.title === linked)) {
      found.push({ title: linked, name: $(el).text().replace(/\s+/g, ' ').trim() || linked.slice(title.length + 1) });
    }
  });
  return found;
}

function paragraphsOf(html) {
  const $ = cheerio.load(html);
  $('[style*="display:none"], [style*="display: none"]').remove();
  $('style, script, #headertemplate, #ws-data, .ws-noexport, .noprint, .pagenum, .mw-editsection, sup.reference, ol.references, .mw-references-wrap, table').remove();
  $('br').replaceWith('\n');
  $('p, div, h1, h2, h3, h4, h5, li, dd, blockquote').append('\n');
  return $.root()
    .text()
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 2 } });
    this.pages = new Map();
  }

  getSourceFeeds() {
    return CATEGORIES.map((category) => ({ id: category.id, name: category.label }));
  }

  async getSearchTags() {
    return CATEGORIES;
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'novel') return { results: [] };
    const query = ((request && request.title) || '').trim();
    const tag = ((request && request.includedTags) || [])[0];
    const params = { action: 'query' };
    if (query) {
      const offset = (metadata && metadata.offset) || 0;
      Object.assign(params, { generator: 'search', gsrsearch: query, gsrnamespace: '0', gsrlimit: String(PAGE_SIZE), gsroffset: String(offset) });
      const reply = await this.api(params);
      const pages = ((reply.query && reply.query.pages) || []).sort((a, b) => a.index - b.index);
      const next = reply.continue && reply.continue.gsroffset;
      return {
        results: pages.filter((page) => !page.title.includes('/')).map(partialOf),
        metadata: next ? { offset: next } : undefined,
      };
    }
    const category = (tag && tag.id) || (request && request.feed) || CATEGORIES[0].id;
    Object.assign(params, { generator: 'categorymembers', gcmtitle: `Categoría:${category}`, gcmnamespace: '0', gcmtype: 'page', gcmlimit: String(PAGE_SIZE) });
    if (metadata && metadata.cursor) params.gcmcontinue = metadata.cursor;
    const reply = await this.api(params);
    const pages = ((reply.query && reply.query.pages) || []).sort((a, b) => a.title.localeCompare(b.title, 'es'));
    const next = reply.continue && reply.continue.gcmcontinue;
    return { results: pages.filter((page) => !page.title.includes('/')).map(partialOf), metadata: next ? { cursor: next } : undefined };
  }

  page(title) {
    const cached = this.pages.get(title);
    if (cached && Date.now() - cached.at < PAGE_CACHE_MS) return cached.promise;
    const promise = this.api({ action: 'parse', page: title, prop: 'text|categories', redirects: '1' }).then((reply) => {
      if (reply.error) throw new Error(`Wikisource: ${reply.error.info}`);
      return reply.parse;
    });
    this.pages.set(title, { at: Date.now(), promise });
    promise.catch(() => this.pages.delete(title));
    return promise;
  }

  async getMangaDetails(mangaId) {
    const page = await this.page(mangaId);
    const $ = cheerio.load(page.text);
    const author = ($('#ws-data .ws-author').first().text() || $('#headertemplate a[href^="/wiki/Autor:"]').first().text()).replace(/^Autor:/, '').trim() || undefined;
    const year = $('#ws-data .ws-year').first().text().trim();
    const notes = $('#ws-data .ws-notes').first().text().replace(/\s+/g, ' ').trim();
    const tags = (page.categories || [])
      .filter((category) => !category.hidden)
      .map((category) => category.category.replace(/_/g, ' '))
      .filter((name) => !/^(Textos|ES-|P\d|Publicado|Obras por|Wikisource)/.test(name) && name !== mangaId);
    const intro = [year && `Publicada en ${year}.`, notes].filter(Boolean).join('\n\n');
    return {
      mangaInfo: {
        title: page.title,
        image: LOGO,
        headers: IMAGE_HEADERS,
        author,
        desc: intro || `${page.title}${author ? `, de ${author}` : ''}. Texto de dominio público en Wikisource.`,
        status: 'COMPLETED',
        tags,
        webURL: wikiUrl(page.title),
        medium: 'novel',
      },
    };
  }

  async getChapters(mangaId) {
    const page = await this.page(mangaId);
    const parts = subpagesOf(page.text, page.title);
    if (!parts.length) return [{ id: page.title, chapterId: page.title, name: page.title, number: 1 }];
    const chapters = [];
    for (const part of parts) {
      const inner = /\b(parte|libro|tomo|volumen)\b/i.test(part.name) ? subpagesOf((await this.page(part.title)).text, part.title) : [];
      if (inner.length) inner.forEach((chapter) => chapters.push({ ...chapter, name: `${part.name}: ${chapter.name}` }));
      else chapters.push(part);
    }
    return chapters.map((chapter, i) => ({ id: chapter.title, chapterId: chapter.title, name: chapter.name, number: i + 1 })).reverse();
  }

  async getChapterDetails(mangaId, chapterId) {
    const paragraphs = paragraphsOf((await this.page(chapterId)).text);
    if (!paragraphs.length) throw new Error('Wikisource: the chapter has no text');
    return { id: chapterId, mangaId, pages: [], text: paragraphs.join('\n\n') };
  }

  async api(params) {
    const query = Object.entries({ ...params, format: 'json', formatversion: '2', origin: '*' })
      .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
      .join('&');
    const url = `${API}?${query}`;
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`Wikisource: HTTP ${response.status} from ${url}`);
    return typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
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
