const SITE = 'https://novelasligeras.net';
const LIST = `${SITE}/index.php/lista-de-novela-ligera-novela-web`;

function pathOf(href) {
  const match = /^https?:\/\/[^/]+(\/[^?#]*)/.exec(href || '');
  return match ? match[1].replace(/^\/+|\/+$/g, '') : null;
}

function dateOf(href) {
  const match = /\/(\d{4})\/(\d{2})\/(\d{2})\//.exec(href || '');
  return match ? Date.UTC(+match[1], +match[2] - 1, +match[3]) : undefined;
}

const PAID = /(^|\/)novela-protegida-/;

function cards($) {
  return $('div#content div.products article')
    .map((i, el) => {
      const link = $(el).find('a[href]').first();
      const mangaId = pathOf(link.attr('href'));
      const title = $(el).find('h4').first().text().trim();
      const img = $(el).find('img').first();
      const image = img.attr('data-src') || img.attr('src');
      return mangaId && title ? { mangaId, title, image, medium: 'novel' } : null;
    })
    .get()
    .filter(Boolean);
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 1 } });
  }

  getSourceFeeds() {
    return [
      { id: 'popularity', name: 'Popular' },
      { id: 'date', name: 'Latest' },
      { id: 'rating', name: 'Top rated' },
    ];
  }

  async getSearchTags() {
    if (this.tags) return this.tags;
    const $ = cheerio.load(await this.get(`${LIST}/`));
    const tags = [];
    const seen = new Set();
    $('select[name^="product-search-filter-"]').each((i, select) => {
      const taxonomy = ($(select).attr('data-taxonomy') || '').trim();
      if (!/^[a-z0-9_]+$/.test(taxonomy)) return;
      const group = taxonomy === 'product_cat' ? '' : ($(select).closest('.product-search-filter-terms').attr('aria-label') || taxonomy.replace(/^pa_/, '')).trim();
      $(select)
        .find('option')
        .each((j, option) => {
          const term = ($(option).attr('value') || '').trim();
          const name = $(option).text().trim().replace(/\s+/g, ' ');
          const id = `${taxonomy}:${term}`;
          if (!/^\d+$/.test(term) || !name || seen.has(id)) return;
          seen.add(id);
          tags.push({ id, label: group ? `${group}: ${name}` : name });
        });
    });
    if (!tags.length) throw new Error('NovelasLigeras: the site listed no filters');
    this.tags = tags;
    return tags;
  }

  async filterOf(request) {
    const groups = {};
    const ids = [];
    for (const t of (request && request.includedTags) || []) {
      const raw = String(t && typeof t === 'object' ? (t.id !== undefined && t.id !== '' ? t.id : t.label) : t === undefined || t === null ? '' : t).trim();
      if (!raw) continue;
      const m = /^(?:([a-z0-9_]+):)?(\d+)$/.exec(raw);
      if (!m) return null;
      const taxonomy = m[1] || 'product_cat';
      if (!groups[taxonomy]) groups[taxonomy] = [];
      if (groups[taxonomy].indexOf(m[2]) < 0) groups[taxonomy].push(m[2]);
      ids.push(`${taxonomy}:${m[2]}`);
    }
    if (!ids.length) return { query: '', age: undefined };
    const query = Object.keys(groups)
      .map((taxonomy) => groups[taxonomy].map((term) => `ixwpst%5B${taxonomy}%5D%5B%5D=${term}`).join('&'))
      .join('&');
    let age;
    try {
      const names = new Map((await this.getSearchTags()).map((t) => [t.id, t.label]));
      for (const id of ids) {
        const name = names.get(id) || '';
        if (/^(\+18|adulto|smut)$/i.test(name)) age = 18;
        else if (/^ecchi$/i.test(name) && age !== 18) age = 16;
      }
    } catch (e) {
    }
    return { query, age };
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'novel') return { results: [] };
    const query = ((request && request.title) || '').trim();
    const page = (metadata && metadata.page) || 1;
    const filter = await this.filterOf(request);
    if (filter === null) return { results: [] };
    const withAge = (list) => (filter.age === undefined ? list : list.map((card) => ({ ...card, ageRating: filter.age })));
    const extra = filter.query ? `&${filter.query}` : '';
    if (query) {
      const $ = cheerio.load(await this.get(`${LIST}/page/${page}/?s=${encodeURIComponent(query)}${extra}`));
      let results = cards($);
      if (!results.length && page === 1 && !filter.query && $('div.summary.entry-summary h1').length) {
        const mangaId = pathOf($('link[rel="canonical"]').attr('href'));
        if (mangaId) results = [{ mangaId, title: $('div.summary.entry-summary h1').first().text().trim(), image: $('meta[property="og:image"]').attr('content'), medium: 'novel' }];
      }
      const next = $('a.nav-next, a.next.page-numbers').length;
      return { results: withAge(results), metadata: results.length && next ? { page: page + 1 } : undefined };
    }
    const order = ['popularity', 'date', 'rating'].includes(request && request.feed) ? request.feed : 'popularity';
    const $ = cheerio.load(await this.get(`${LIST}/page/${page}/?orderby=${order}${extra}`));
    const results = cards($);
    const next = $('a.nav-next, a.next.page-numbers').length;
    return { results: withAge(results), metadata: results.length && next ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const $ = cheerio.load(await this.get(`${SITE}/${mangaId}/`));
    const info = $('div.summary.entry-summary');
    const attribute = (name) => $(`tr.woocommerce-product-attributes-item--attribute_pa_${name} td`).first().text().trim();
    const status = attribute('estado').toLowerCase();
    return {
      mangaInfo: {
        title: info.find('h1').first().text().trim() || mangaId,
        image: $('div.woocommerce-product-gallery__image img').first().attr('src') || $('meta[property="og:image"]').attr('content'),
        desc: info.find('div.woocommerce-product-details__short-description p').map((i, el) => $(el).text().trim()).get().filter(Boolean).join('\n\n'),
        author: attribute('escritor') || undefined,
        artist: attribute('ilustrador') || undefined,
        status: /proceso|emisi/.test(status) ? 'ONGOING' : /complet/.test(status) ? 'COMPLETED' : /pausa/.test(status) ? 'HIATUS' : /cancel/.test(status) ? 'CANCELLED' : 'UNKNOWN',
        tags: info.find('div.product_meta span.tagged_as a, div.product_meta span.posted_in a').map((i, el) => $(el).text().trim()).get().filter(Boolean),
        webURL: `${SITE}/${mangaId}/`,
        medium: 'novel',
      },
    };
  }

  async getChapters(mangaId) {
    const $ = cheerio.load(await this.get(`${SITE}/${mangaId}/`));
    const chapters = [];
    const seen = new Set();
    let volume;
    let paid = 0;
    $('.wpb_wrapper a[href]').each((i, el) => {
      const href = $(el).attr('href');
      const chapterId = pathOf(href);
      if (!chapterId || !/\/\d{4}\/\d{2}\/\d{2}\//.test(href) || seen.has(chapterId)) return;
      seen.add(chapterId);
      const found = /-volumen-(\d+)-/.exec(href);
      if (found) volume = +found[1] ? String(+found[1]) : undefined;
      if (PAID.test(chapterId)) {
        paid += 1;
        return;
      }
      const title = $(el).text().trim().replace(/\bCapitulo\b/g, 'Capítulo');
      chapters.push({
        id: chapterId,
        chapterId,
        name: volume ? `Vol. ${volume} – ${title}` : title,
        volume,
        time: dateOf(href),
      });
    });
    if (!chapters.length && paid) throw new Error('NovelasLigeras: every chapter of this novel is for subscribers of the site');
    return chapters.map((chapter, i) => ({ ...chapter, number: i + 1 })).reverse();
  }

  async getChapterDetails(mangaId, chapterId) {
    const $ = cheerio.load(await this.get(`${SITE}/${chapterId}/`));
    const body = $('div.wpb_text_column.wpb_content_element > div').first();
    body.find('h1, h2, script, style, noscript, ins, a.track-ad, div[style]').remove();
    const paragraphs = body
      .find('p')
      .map((i, el) => $(el).text().replace(/\s+/g, ' ').trim())
      .get()
      .filter((text) => text && text !== 'Publicidad');
    if (PAID.test(chapterId) && paragraphs.join('').length < 200) throw new Error('NovelasLigeras: this chapter is for subscribers of the site only');
    if (!paragraphs.length) throw new Error('NovelasLigeras: the chapter has no text');
    return { id: chapterId, mangaId, pages: [], text: paragraphs.join('\n\n') };
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'text/html' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`NovelasLigeras: HTTP ${response.status} from ${url}`);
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
