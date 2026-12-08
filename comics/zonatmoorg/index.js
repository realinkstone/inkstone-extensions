const SITE = 'https://zonatmo.org';

const PAGE_CACHE_MS = 5 * 60 * 1000;

function libraryPath(href) {
  const match = /\/library\/([^?#]+)/.exec(href || '');
  return match ? match[1] : null;
}

function dateOf(text) {
  const match = /(\d{2})\/(\d{2})\/(\d{4})/.exec(text || '');
  return match ? Date.UTC(+match[3], +match[2] - 1, +match[1]) : undefined;
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.pages = new Map();
    this.genres = null;
  }

  getSourceFeeds() {
    return [
      { id: 'likes_count', name: 'Popular' },
      { id: 'creation', name: 'Newest' },
    ];
  }

  async getSearchTags() {
    if (!this.genres) {
      this.genres = (async () => {
        const $ = cheerio.load(await this.get(`${SITE}/biblioteca`));
        return $('input[name="genders[]"]')
          .map((i, el) => ({ id: $(el).attr('value'), label: $(`label[for="${$(el).attr('id')}"]`).text().trim() }))
          .get()
          .filter((tag) => tag.id && tag.label);
      })();
      this.genres.catch(() => {
        this.genres = null;
      });
    }
    return this.genres;
  }

  async getSearchResults(request, metadata) {
    const query = ((request && request.title) || '').trim();
    const tags = (request && request.includedTags) || [];
    const page = (metadata && metadata.page) || 1;
    const order = request && request.feed === 'creation' && !query ? 'creation' : 'likes_count';
    const genres = tags.map((tag) => `&genders[]=${encodeURIComponent(tag.id)}`).join('');
    const url = `${SITE}/biblioteca?title=${encodeURIComponent(query)}&filter_by=title&order_item=${order}&order_dir=desc&_pg=1&page=${page}${genres}`;
    const html = JSON.parse(await this.get(url, { 'X-Requested-With': 'XMLHttpRequest', Referer: `${SITE}/biblioteca`, Accept: 'application/json' })).html;
    const $ = cheerio.load(html || '');
    const results = $('#library-grid .element')
      .map((i, el) => {
        const link = $(el).find('a[href*="/library/"]').first();
        const mangaId = libraryPath(link.attr('href'));
        const heading = link.find('.thumbnail-title h4');
        const title = (heading.attr('title') || heading.text()).trim();
        const image = link.find('img.cover-bg-img').attr('src') || link.find('.thumbnail.book').attr('data-bg');
        return mangaId && title ? { mangaId, title, image, medium: 'comics' } : null;
      })
      .get()
      .filter(Boolean);
    const next = $('a[rel="next"]').length || $('.pagination a').filter((i, el) => /Siguiente|›/.test($(el).text())).length;
    return { results, metadata: results.length && next ? { page: page + 1 } : undefined };
  }

  titlePage(mangaId) {
    const cached = this.pages.get(mangaId);
    if (cached && Date.now() - cached.at < PAGE_CACHE_MS) return cached.promise;
    const promise = this.get(`${SITE}/library/${mangaId}`);
    this.pages.set(mangaId, { at: Date.now(), promise });
    promise.catch(() => this.pages.delete(mangaId));
    return promise;
  }

  async getMangaDetails(mangaId) {
    const $ = cheerio.load(await this.titlePage(mangaId));
    const after = (label) => $('h5.element-subtitle').filter((i, el) => $(el).text().trim() === label).first().next();
    const fact = (label) => {
      const dd = $('dl.zt-hd__facts div').filter((i, el) => $(el).find('dt').first().text().trim().toLowerCase() === label).first().find('dd');
      return dd.find('a').map((i, el) => $(el).text().trim()).get().join(', ') || dd.text().trim();
    };
    const people = (label, newLabel) => fact(newLabel) || after(label).find('a').map((i, el) => $(el).text().trim()).get().join(', ') || undefined;
    const status = ($('.zt-hd__state').first().text() || after('Estado').text()).trim().toLowerCase();
    const title = $('h1.zt-hd__title').first().text().trim()
      || $('h1.element-title').first().contents().filter((i, node) => node.type === 'text').text().trim()
      || mangaId;
    let tags = $('.zt-hd__genre').map((i, el) => $(el).text().trim()).get().filter(Boolean);
    if (tags.length === 0) tags = $('.element-header-content-text a[href*="/tag/"]').map((i, el) => $(el).text().trim()).get().filter(Boolean);
    const info = {
      title,
      image: $('.zt-hd__cover img').attr('src') || $('meta[property="og:image"]').attr('content') || $('img.book-thumbnail').attr('src'),
      desc: $('#manga-synopsis').text().trim(),
      author: people('Autor/es', 'autor'),
      artist: people('Artista/s', 'artista'),
      status: /emisi|public[aá]ndose|publicando/.test(status) ? 'ONGOING' : /complet|finaliz/.test(status) ? 'COMPLETED' : /pausa|hiatus/.test(status) ? 'HIATUS' : /cancel/.test(status) ? 'CANCELLED' : 'UNKNOWN',
      tags,
      webURL: `${SITE}/library/${mangaId}`,
      medium: 'comics',
    };
    const plain = tags.map((t) => t.toLowerCase());
    if (plain.some((t) => /^(\+?18\+?|adulto|hentai|erotico|erotica|er\u00f3tico|smut)$/.test(t))) info.ageRating = 18;
    else if (plain.some((t) => /^(maduro|ecchi)$/.test(t))) info.ageRating = 16;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const $ = cheerio.load(await this.titlePage(mangaId));
    const chapters = $('li.upload-link')
      .map((i, row) => {
        const number = $(row).attr('data-chapter-number');
        const time = dateOf($(row).find('.text-muted.small').first().text());
        return $(row)
          .find('a[href*="/view_uploads/"]')
          .map((j, link) => {
            const id = /view_uploads\/(\d+)/.exec($(link).attr('href'))[1];
            const group = $(link).parent().find('a[href*="/groups/"]').first().text().trim();
            return { id, chapterId: id, name: `Capítulo ${number}`, number: Number.isFinite(+number) ? +number : undefined, group: group || undefined, time };
          })
          .get();
      })
      .get();
    return Array.from(new Map(chapters.map((chapter) => [chapter.id, chapter])).values());
  }

  async getChapterDetails(mangaId, chapterId) {
    const $ = cheerio.load(await this.get(`${SITE}/view_uploads/${encodeURIComponent(chapterId)}`));
    const pages = $('#reader-wrap img.reader-image')
      .map((i, el) => $(el).attr('src'))
      .get()
      .filter((src) => /^https?:\/\//.test(src));
    return { id: chapterId, mangaId, pages };
  }

  async get(url, headers) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: headers || { Accept: 'text/html' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`ZonaTMO: HTTP ${response.status} from ${url}`);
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
