const SITE = 'https://saycomic.com';
const LANG = 'es';
const BASE = `${SITE}/${LANG}`;

function absolute(url) {
  const u = String(url || '').trim();
  if (!u) return undefined;
  return /^https?:\/\//.test(u) ? u : SITE + (u.charAt(0) === '/' ? '' : '/') + u;
}

function slugOf(href) {
  const m = /\/series\/([^/?#]+)/.exec(String(href || ''));
  return m ? m[1] : '';
}

function statusOf(text) {
  const t = String(text || '').toLowerCase();
  if (/curso|emisi|ongoing|publica/.test(t)) return 'ONGOING';
  if (/complet|finaliz|terminad/.test(t)) return 'COMPLETED';
  if (/pausa|hiatus/.test(t)) return 'HIATUS';
  if (/cancel|abandon/.test(t)) return 'CANCELLED';
  return 'UNKNOWN';
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.lastChapter = 0;
  }

  getSourceFeeds() {
    return [
      { id: 'popular', name: 'Popular' },
      { id: 'latest', name: 'Latest' },
    ];
  }

  async getSearchTags() {
    const $ = cheerio.load(await this.get(`${BASE}/series`));
    return $('select[name=genre] option')
      .map((i, el) => {
        const id = String($(el).attr('value') || '').trim();
        return id ? { id, label: $(el).text().trim() || id } : null;
      })
      .get()
      .filter(Boolean);
  }

  async getSearchResults(request, metadata) {
    const page = (metadata && metadata.page) || 1;
    const query = ((request && request.title) || '').trim();
    const tags = (request && request.includedTags) || [];
    let url;
    if (tags.length) url = `${BASE}/genres/${encodeURIComponent(tags[0].id)}`;
    else if (query) url = `${BASE}/series`;
    else url = `${BASE}/${request && request.feed === 'latest' ? 'latest' : 'popular'}`;
    const params = [];
    if (query) params.push(`q=${encodeURIComponent(query)}`);
    if (page > 1) params.push(`page=${page}`);
    const $ = cheerio.load(await this.get(params.length ? `${url}?${params.join('&')}` : url));
    const results = $('article.series-card')
      .map((i, el) => {
        const link = $(el).find('.series-card-body h2 a').first();
        const mangaId = slugOf(link.attr('href'));
        if (!mangaId) return null;
        return { mangaId, title: link.text().trim() || mangaId, image: absolute($(el).find('.series-card-cover img, a img').first().attr('src')), webURL: `${BASE}/series/${mangaId}`, medium: 'comics' };
      })
      .get()
      .filter(Boolean);
    const more = $('nav.pagination > span + a').length > 0;
    return { results, metadata: more && results.length ? { page: page + 1 } : undefined };
  }

  async page(mangaId) {
    return cheerio.load(await this.get(`${BASE}/series/${encodeURIComponent(mangaId)}`));
  }

  async getMangaDetails(mangaId) {
    const $ = await this.page(mangaId);
    const rows = $('.series-v72-meta-row strong.series-creator-links');
    const people = [rows.eq(0), rows.eq(1)]
      .map((r) => r.find('a').map((i, a) => $(a).text().trim()).get().filter((n) => n && !/^updating$/i.test(n)).join(', '))
      .filter((p, i, all) => p && all.indexOf(p) === i);
    const type = $('.series-v72-meta-pair > div:nth-child(2) strong').first().text().trim();
    const tags = [type].concat($('.series-v72-genres a').map((i, a) => $(a).text().trim()).get()).filter((t, i, all) => t && all.indexOf(t) === i);
    const status = statusOf($('.series-v72-meta-pair > div:first-child strong').first().text());
    const alt = $('.series-v72-alt').first().text().trim();
    const info = {
      title: $('h1').first().clone().children().remove().end().text().trim() || mangaId,
      image: absolute($('.series-v72-cover img').first().attr('src')),
      desc: [$('.series-v72-description').first().text().trim(), alt && !/updating/i.test(alt) ? `Otros nombres: ${alt}` : ''].filter(Boolean).join('\n\n'),
      author: people.join(', ') || undefined,
      status,
      completed: status === 'COMPLETED',
      tags,
      webURL: `${BASE}/series/${mangaId}`,
      medium: 'comics',
    };
    if (tags.some((t) => /^(adulto|smut|hentai|\+18|mature|maduro)$/i.test(t))) info.ageRating = 18;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const $ = await this.page(mangaId);
    const seen = new Set();
    const chapters = [];
    $('.series-v72-chapter-list > a.series-v72-chapter-row').each((i, el) => {
      const row = $(el);
      const id = String(row.attr('href') || '').replace(/^https?:\/\/[^/]+/, '');
      if (!id || seen.has(id)) return;
      seen.add(id);
      const name = row.find('.series-chapter-number-text').first().text().trim() || id;
      const chapter = { id, name: row.find('.chapter-mini-lock').length ? `${name} (Locked, VIP)` : name };
      const number = parseFloat(row.attr('data-chapter-number'));
      if (Number.isFinite(number)) chapter.number = number;
      const time = Date.parse(row.find('time').first().attr('datetime') || '');
      if (!Number.isNaN(time)) chapter.time = time;
      chapters.push(chapter);
    });
    if (!chapters.length && !$('.series-v72-chapter-list').length) throw new Error('SayComic: the series page has no chapter list');
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const wait = this.lastChapter + 6000 - Date.now();
    this.lastChapter = Math.max(Date.now(), this.lastChapter + 6000);
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    const $ = cheerio.load(await this.get(absolute(chapterId)));
    const pages = $('.reader-pages > img')
      .map((i, el) => absolute($(el).attr('src') || $(el).attr('data-src')))
      .get()
      .filter(Boolean);
    if (!pages.length) throw new Error('SayComic returned no pages for this chapter (it may be VIP)');
    return { id: chapterId, mangaId, pages };
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { Accept: 'text/html' } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`SayComic: HTTP ${response.status}`);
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
