const ORIGIN = 'https://enchiladascan.github.io';
const SITE = `${ORIGIN}/enchiladaweb`;
const STATUS = { 'en publicación': 'ONGOING', 'en publicacion': 'ONGOING', 'en emisión': 'ONGOING', finalizado: 'COMPLETED', pausado: 'HIATUS', cancelado: 'CANCELLED' };

function absolute(url) {
  const u = String(url || '').trim();
  if (!u) return undefined;
  if (/^https?:\/\//.test(u)) return u;
  if (u.indexOf('/enchiladaweb/') === 0) return ORIGIN + u;
  return SITE + (u.charAt(0) === '/' ? '' : '/') + u;
}

function sectionPath(item) {
  return String(item.post_url || '').replace(/^\/+|\/+$/g, '');
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.catalog = null;
  }

  async items() {
    if (!this.catalog) {
      const data = JSON.parse(await this.get(`${SITE}/catalogo.json`, 'application/json'));
      if (!data || !Array.isArray(data.items)) throw new Error('EnchiladaScan: the catalog changed');
      this.catalog = data.items;
    }
    return this.catalog;
  }

  async getSearchTags() {
    const seen = new Map();
    (await this.items()).forEach((item) =>
      (item.tags || []).forEach((t) => {
        const key = String(t).toLowerCase();
        if (!seen.has(key)) seen.set(key, { id: key, label: String(t) });
      }),
    );
    return Array.from(seen.values());
  }

  async getSearchResults(request) {
    const query = ((request && request.title) || '').trim().toLowerCase();
    const tags = ((request && request.includedTags) || []).map((t) => String(t.id).toLowerCase());
    const results = (await this.items())
      .filter((item) => String(item.title || '').toLowerCase().includes(query))
      .filter((item) => tags.every((t) => (item.tags || []).some((x) => String(x).toLowerCase() === t)))
      .map((item) => ({
        mangaId: sectionPath(item),
        title: item.title,
        image: absolute(item.portada),
        tags: item.tags || [],
        completed: item.seccion === 'terminados',
        webURL: `${SITE}/${sectionPath(item)}/`,
        medium: 'comics',
      }));
    return { results };
  }

  async page(mangaId) {
    return cheerio.load(await this.get(`${SITE}/${mangaId}/`));
  }

  async getMangaDetails(mangaId) {
    const $ = await this.page(mangaId);
    const meta = (label) => {
      const li = $('.manga-meta-list > li').filter((i, el) => $(el).text().indexOf(label) >= 0).first();
      return li.clone().children('strong').remove().end().text().trim();
    };
    const status = STATUS[meta('Estado').toLowerCase()] || 'UNKNOWN';
    const tags = meta('Género')
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const people = [meta('Autor'), meta('Arte')].filter((p, i, all) => p && all.indexOf(p) === i);
    const info = {
      title: $('.manga-title').first().text().trim() || mangaId,
      image: absolute($('.manga-cover img').first().attr('src')),
      desc: $('.manga-sinopsis').first().text().trim(),
      author: people.join(', ') || undefined,
      status,
      completed: status === 'COMPLETED',
      tags,
      webURL: `${SITE}/${mangaId}/`,
      medium: 'comics',
    };
    if (tags.some((t) => /ecchi/i.test(t))) info.ageRating = 16;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const $ = await this.page(mangaId);
    if (!$('ul#chaptersList').length) throw new Error('EnchiladaScan: the series page has no chapter list');
    const seen = new Set();
    const chapters = [];
    $('ul#chaptersList > li a').each((i, el) => {
      const href = String($(el).attr('href') || '');
      const id = href.replace(/^https?:\/\/[^/]+/, '').replace(/\/$/, '');
      if (!id || seen.has(id)) return;
      seen.add(id);
      const name = $(el).find('.cap-title').first().text().trim() || id;
      const chapter = { id, name };
      const num = /(\d+(?:\.\d+)?)/.exec($(el).find('.cap-number').first().text() || name);
      if (num) chapter.number = parseFloat(num[1]);
      chapters.push(chapter);
    });
    return chapters.reverse();
  }

  async getChapterDetails(mangaId, chapterId) {
    const parts = chapterId.split('/').filter(Boolean);
    const chapter = parts.pop();
    const series = parts.pop();
    const pages = JSON.parse(await this.get(`${SITE}/assets/mangas/${encodeURIComponent(series)}/${encodeURIComponent(chapter)}/images.json`, 'application/json'));
    if (!Array.isArray(pages) || !pages.length) throw new Error('EnchiladaScan returned no pages for this chapter');
    return { id: chapterId, mangaId, pages: pages.map(absolute) };
  }

  async get(url, accept) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: accept || 'text/html' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`EnchiladaScan: HTTP ${response.status}`);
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
