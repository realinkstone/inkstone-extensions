const SITE = 'https://www.elejandria.com';
const SITEMAP_MAX_AGE_MS = 6 * 60 * 60 * 1000;
const SEARCH_PAGE_SIZE = 40;
const FEEDS = {
  popular: `${SITE}/libros-mas-descargados`,
  latest: `${SITE}/ultimos-libros-a%C3%B1adidos`,
};
const BOOK_PATH = /\/libro\/([a-z0-9-]+\/[a-z0-9-]+\/\d+)\/?$/;

function fold(text) {
  return (text || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

function clean(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

function prettySlug(slug) {
  const words = slug.replace(/-/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function cardsOf(html) {
  const $ = cheerio.load(html);
  const results = [];
  const seen = new Set();
  $('a[href*="/libro/"]').each((_, el) => {
    const match = BOOK_PATH.exec($(el).attr('href') || '');
    if (!match || seen.has(match[1])) return;
    const $img = $(el).find('img').first();
    if (!$img.length) return;
    seen.add(match[1]);
    const $card = $(el).parent();
    const title =
      clean(($card.find('p a[title]').first().attr('title') || '').replace(/^Libro\s+/, '')) ||
      clean(($img.attr('title') || '').replace(/^Descargar\s+/, '').replace(/\s+de\s+[^]+$/, ''));
    results.push({
      mangaId: match[1],
      title: title || prettySlug(match[1].split('/')[0]),
      image: $img.attr('data-src') || $img.attr('src') || undefined,
      author: clean($card.find('.book-description-author a').first().text()) || undefined,
      webURL: `${SITE}/libro/${match[1]}`,
      medium: 'novel',
    });
  });
  return results;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.sitemap = null;
  }

  getSourceFeeds() {
    return [
      { id: 'popular', name: 'Más descargados' },
      { id: 'latest', name: 'Últimos añadidos' },
    ];
  }

  async getSearchTags() {
    const { categories } = await this.index();
    return categories;
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'novel') return { results: [] };
    const query = ((request && request.title) || '').trim();
    const tag = ((request && request.includedTags) || [])[0];

    if (query) {
      const words = fold(query).split(/[^a-z0-9]+/).filter(Boolean);
      const { books } = await this.index();
      const found = books.filter((path) => words.every((word) => path.includes(word)));
      const page = (metadata && metadata.page) || 1;
      const slice = found.slice((page - 1) * SEARCH_PAGE_SIZE, page * SEARCH_PAGE_SIZE);
      return {
        results: slice.map((path) => ({
          mangaId: path,
          title: prettySlug(path.split('/')[0]),
          author: prettySlug(path.split('/')[1]),
          webURL: `${SITE}/libro/${path}`,
          medium: 'novel',
        })),
        metadata: page * SEARCH_PAGE_SIZE < found.length ? { page: page + 1 } : undefined,
      };
    }

    if (metadata) return { results: [] };
    const url = tag ? `${SITE}/categorias/${tag.id}` : FEEDS[(request && request.feed) || 'popular'] || FEEDS.popular;
    return { results: cardsOf(await this.html(url)) };
  }

  async getMangaDetails(mangaId) {
    const $ = cheerio.load(await this.html(`${SITE}/libro/${mangaId}`));
    const $h1 = $('h1').first().clone();
    $h1.find('span').remove();
    const tags = [];
    $('.breadcrumb a[href*="/categorias/"]').each((_, el) => {
      const name = clean($(el).text());
      if (name) tags.push(name);
    });
    return {
      mangaInfo: {
        mangaId,
        title: clean($h1.text()).replace(/^Libro\s+/, '') || prettySlug(mangaId.split('/')[0]),
        image: $('meta[property="og:image"]').attr('content') || undefined,
        author: clean($('h2 a[href*="/autor/"]').first().text()).replace(/^de\s+/, '') || undefined,
        desc: $('.book-abstract p')
          .map((_, el) => clean($(el).text()))
          .get()
          .filter(Boolean)
          .join('\n\n'),
        status: 'COMPLETED',
        tags,
        webURL: `${SITE}/libro/${mangaId}`,
        medium: 'novel',
      },
    };
  }

  async getChapters(mangaId) {
    const $ = cheerio.load(await this.html(`${SITE}/libro/${mangaId}`));
    const bookId = mangaId.split('/').pop();
    const chapters = [];
    const seen = new Set();
    $('a.download-link[href*="/libro/descargar/"]').each((_, el) => {
      const fileId = ((($(el).attr('href') || '').match(/\/(\d+)\/?$/) || [])[1]);
      const format = clean($(el).text()).replace(/^Descargar en\s+/i, '');
      if (!fileId || seen.has(fileId) || !/^(epub|pdf)$/i.test(format)) return;
      seen.add(fileId);
      chapters.push({ id: `${bookId}/${fileId}`, chapterId: `${bookId}/${fileId}`, name: format });
    });
    if (!chapters.length) throw new Error('Elejandría: this book has no ePub or PDF file');
    chapters.sort((a, b) => (/epub/i.test(b.name) ? 1 : 0) - (/epub/i.test(a.name) ? 1 : 0));
    return chapters.map((chapter, i) => ({ ...chapter, number: i + 1 }));
  }

  async getChapterDetails(mangaId, chapterId) {
    const url = `${SITE}/libro/link_descarga_libro/${chapterId}`;
    return { id: chapterId, mangaId, pages: [], text: `Este capítulo es un libro (EPUB o PDF), que este lector todavía no abre. Puedes descargarlo aquí: ${url}`, book: { url } };
  }

  index() {
    if (!this.sitemap || Date.now() - this.sitemap.at > SITEMAP_MAX_AGE_MS) {
      const promise = this.html(`${SITE}/sitemap.xml`).then((xml) => {
        const books = [];
        const categories = [];
        for (const [, url] of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
          const book = BOOK_PATH.exec(url);
          if (book) books.push(book[1]);
          const category = /\/categorias\/((?:[a-z0-9-]+\/)+\d+)$/.exec(url);
          if (category) {
            const parts = category[1].split('/');
            categories.push({ id: category[1], label: prettySlug(parts[parts.length - 2]) });
          }
        }
        if (!books.length) throw new Error('Elejandría: the sitemap lists no books');
        return { books, categories };
      });
      this.sitemap = { at: Date.now(), promise };
      promise.catch(() => {
        this.sitemap = null;
      });
    }
    return this.sitemap.promise;
  }

  async html(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET' }));
    if (response.status < 200 || response.status >= 300) throw new Error(`Elejandría: HTTP ${response.status} from ${url}`);
    return response.data;
  }
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      match: (u) => /elejandria\.com\/covers\/.*-(md|lg)\.(png|jpe?g|webp)$/i.test(u),
      low: (u) => u.replace(/-(md|lg)(\.\w+)$/, '-md$2'),
      high: (u) => u.replace(/-(md|lg)(\.\w+)$/, '-lg$2'),
    },
  ];
  const hostOf = (u) => (/^https?:\/\/([^/?#]+)/i.exec(u) || [])[1];
  const made = new Set();
  const swap = (url, level, kind) => {
    if (typeof url !== 'string' || made.has(level + url)) return url;
    let out = url;
    for (const rule of RULES) {
      if (rule[level] && (!rule.hosts || rule.hosts.includes(hostOf(out))) && rule.match(out)) out = rule[level](out, kind);
    }
    if (out !== url) made.add(level + out);
    return out;
  };
  const resize = (item, level) => {
    if (!item) return item;
    const copy = Object.assign({}, item);
    if (copy.image) copy.image = swap(copy.image, level, 'image');
    if (copy.backdrop) copy.backdrop = swap(copy.backdrop, level, 'backdrop');
    return copy;
  };
  const wrap = (name, apply) => {
    const original = Source.prototype[name];
    Source.prototype[name] = async function (...args) {
      const result = await original.apply(this, args);
      const level = App.getSourceSetting('coverQuality');
      return result && (level === 'low' || level === 'high') ? apply(result, level) : result;
    };
  };
  wrap('getSearchResults', (result, level) =>
    Array.isArray(result.results) ? Object.assign({}, result, { results: result.results.map((item) => resize(item, level)) }) : result);
  wrap('getMangaDetails', (result, level) =>
    result.mangaInfo ? Object.assign({}, result, { mangaInfo: resize(result.mangaInfo, level) }) : result);
})();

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
