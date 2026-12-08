const GENRES = [
  ['accion', 'Accion'],
  ['adaptacion', 'Adaptacion'],
  ['adaptation', 'Adaptation'],
  ['adulta', 'Adulta'],
  ['adulto', 'Adulto'],
  ['ahegao', 'Ahegao'],
  ['anal', 'Anal'],
  ['apocaliptico', 'Apocaliptico'],
  ['artes-marciales', 'Artes Marciales'],
  ['aventura', 'Aventura'],
  ['boys-love', 'Boys Love'],
  ['ciencia-ficcion', 'Ciencia Ficcion'],
  ['comedia', 'Comedia'],
  ['crimen', 'Crimen'],
  ['demonios', 'Demonios'],
  ['deporte', 'Deporte'],
  ['deportes', 'Deportes'],
  ['drama', 'Drama'],
  ['ecchi', 'Ecchi'],
  ['familia', 'Familia'],
  ['fantasia', 'Fantasia'],
  ['girls-love', 'Girls Love'],
  ['harem', 'Harem'],
  ['historia', 'Historia'],
  ['historica', 'Historica'],
  ['historico', 'Historico'],
  ['horror', 'Horror'],
  ['isekai', 'Isekai'],
  ['josei', 'Josei'],
  ['madura', 'Madura'],
  ['madure', 'Madure'],
  ['maduro', 'Maduro'],
  ['magia', 'Magia'],
  ['misterio', 'Misterio'],
  ['obsceno', 'Obsceno'],
  ['psicoligico', 'Psicoligico'],
  ['psicologico', 'Psicologico'],
  ['recuentos-de-la-vida', 'Recuentos de la vida'],
  ['reencarnacion', 'Reencarnacion'],
  ['regresion', 'Regresion'],
  ['romance', 'Romance'],
  ['seinen', 'Seinen'],
  ['shojo', 'Shojo'],
  ['shonen', 'Shonen'],
  ['shoujo', 'Shoujo'],
  ['shounen', 'Shounen'],
  ['sin-censura', 'Sin censura'],
  ['slice-of-life', 'Slice of Life'],
  ['smut', 'Smut'],
  ['sobrenatural', 'Sobrenatural'],
  ['supernatural', 'Supernatural'],
  ['superpoderes', 'Superpoderes'],
  ['supervivencia', 'Supervivencia'],
  ['suspense', 'Suspense'],
  ['suspenso', 'Suspenso'],
  ['thriller', 'Thriller'],
  ['tizon', 'Tizon'],
  ['tragedia', 'Tragedia'],
  ['transmigracion', 'Transmigracion'],
  ['vampiros', 'Vampiros'],
  ['venganza', 'Venganza'],
  ['vida-escola', 'Vida Escola'],
  ['vida-escolar', 'Vida escolar'],
  ['yaoi', 'Yaoi'],
  ['yuri', 'Yuri'],
];

const SITE_BASE = 'https://tmomanhwa.com';
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const FEEDS = [
  { id: 'latest', name: 'Latest Updates', path: '/biblioteca/' },
  { id: 'adult', name: 'Manhwa +18', path: '/leer-manhwa-18/' },
];

function cleanText(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function absolute(url) {
  const u = String(url || '').trim();
  if (!u) return '';
  if (/^https?:\/\//i.test(u)) return u;
  if (u.indexOf('//') === 0) return 'https:' + u;
  return SITE_BASE + (u.charAt(0) === '/' ? '' : '/') + u;
}

function mapStatus(text) {
  const s = String(text || '').toLowerCase();
  if (s.includes('finaliz') || s.includes('complet') || s.includes('terminad')) return 'COMPLETED';
  if (s.includes('pausa') || s.includes('hiatus')) return 'HIATUS';
  if (s.includes('cancel') || s.includes('abandonad')) return 'CANCELLED';
  if (s.includes('emisi') || s.includes('curso') || s.includes('public') || s.includes('ongoing')) return 'ONGOING';
  return 'UNKNOWN';
}

function parseList($) {
  const results = [];
  const seen = new Set();
  $('a[href*="/manhwa/"]').each((_, el) => {
    const a = $(el);
    const href = (a.attr('href') || '').trim();
    const m = /\/manhwa\/([^/?#]+)\/?$/.exec(href);
    if (!m) return;
    const mangaId = m[1];
    if (!mangaId || seen.has(mangaId)) return;
    const card = a.closest('article, .item, .card, li, div');
    const img = a.find('img').first().length ? a.find('img').first() : card.find('img').first();
    if (!img.length) return;
    const image = absolute(img.attr('data-src') || img.attr('data-lazy-src') || img.attr('src') || '');
    if (!image || /^data:/.test(image)) return;
    const title = cleanText(a.attr('title')) || cleanText(img.attr('alt')) || cleanText(card.find('h2, h3, h4, .title').first().text()) || cleanText(a.text());
    if (!title) return;
    seen.add(mangaId);
    results.push({
      mangaId,
      title,
      image,
      referer: SITE_BASE + '/',
      ageRating: 18,
      webURL: `${SITE_BASE}/manhwa/${encodeURIComponent(mangaId)}/`,
      medium: 'comics',
    });
  });
  return results;
}

function hasNextPage($, page) {
  let found = false;
  $('a[href*="page="], a[href*="/page/"], a.next, a[rel="next"]').each((_, el) => {
    const a = $(el);
    if (a.hasClass('next') || a.attr('rel') === 'next') {
      found = true;
      return;
    }
    const href = a.attr('href') || '';
    const m = /(?:[?&]page=|\/page\/)(\d+)/.exec(href);
    if (m && parseInt(m[1], 10) > page) found = true;
  });
  return found;
}

class Source {
  constructor() {
    this.pageCache = new Map();
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 4 } });
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    return GENRES.map(([id, label]) => ({ id, label }));
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'comics') return { results: [] };
    const query = cleanText(request && request.title);
    const page = (metadata && metadata.page) || 1;
    const genre = ((request && request.includedTags) || [])
      .map((tag) => String((tag && tag.id) || '').trim())
      .find((id) => /^[a-z0-9-]{1,60}$/.test(id));

    let url;
    if (genre) {
      url = `${SITE_BASE}/genero/${genre}/` + (page > 1 ? `page/${page}/` : '');
    } else if (query) {
      url = `${SITE_BASE}/search/?s=${encodeURIComponent(query)}` + (page > 1 ? `&page=${page}` : '');
    } else {
      const feed = FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0];
      url = page > 1 ? `${SITE_BASE}${feed.path}page/${page}/` : `${SITE_BASE}${feed.path}`;
    }

    let html;
    try {
      html = await this.requestHTML(url);
    } catch (e) {
      const unknownGenre = genre && /HTTP 404/.test(String(e && e.message));
      if (page > 1 || (query && !genre) || unknownGenre) return { results: [], metadata: undefined };
      throw e;
    }
    const $ = cheerio.load(html);
    const results = parseList($);
    return { results, metadata: results.length > 0 && hasNextPage($, page) ? { page: page + 1 } : undefined };
  }

  async titleHtml(mangaId) {
    const kept = this.pageCache.get(mangaId);
    if (kept && Date.now() - kept.at < 300000) return kept.html;
    const html = await this.requestHTML(`${SITE_BASE}/manhwa/${encodeURIComponent(mangaId)}/`);
    this.pageCache.set(mangaId, { at: Date.now(), html });
    return html;
  }

  async getMangaDetails(mangaId) {
    const url = `${SITE_BASE}/manhwa/${encodeURIComponent(mangaId)}/`;
    const $ = cheerio.load(await this.titleHtml(mangaId));
    const title = cleanText($('h1').first().text()) || mangaId;
    let image = absolute($('meta[property="og:image"]').attr('content') || '');
    if (!image) {
      $('img').each((_, el) => {
        if (image) return;
        const src = ($(el).attr('data-src') || $(el).attr('src') || '').trim();
        if (src && !/^data:/.test(src) && !/logo|icon|avatar/i.test(src)) image = absolute(src);
      });
    }
    let desc = '';
    $('p').each((_, el) => {
      const t = cleanText($(el).text());
      if (t.length > desc.length && t.length > 35 && t.indexOf('cookies') < 0) desc = t;
    });
    if (!desc) desc = cleanText($('meta[name="description"]').attr('content') || '');
    const tags = [];
    $('a[href*="/genero/"], a[href*="/genre/"], .genres a').each((_, el) => {
      const t = cleanText($(el).text());
      if (t && tags.indexOf(t) < 0) tags.push(t);
    });
    const status = mapStatus(cleanText($('body').text().slice(0, 1500)));
    return {
      mangaInfo: {
        title,
        image,
        referer: SITE_BASE + '/',
        desc,
        status,
        completed: status === 'COMPLETED',
        tags,
        ageRating: 18,
        webURL: url,
        medium: 'comics',
      },
    };
  }

  async getChapters(mangaId) {
    const $ = cheerio.load(await this.titleHtml(mangaId));
    const escaped = mangaId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`/manhwa/${escaped}/([^/?#]+)`);
    const rows = [];
    const seen = new Set();
    $('a[href*="/manhwa/"]').each((_, el) => {
      const a = $(el);
      const href = (a.attr('href') || '').trim();
      const m = re.exec(href);
      if (!m || seen.has(m[1])) return;
      seen.add(m[1]);
      const cid = m[1];
      const rawText = cleanText(a.text());
      const numM = /(\d+(?:\.\d+)?)/.exec(cid) || /(\d+(?:\.\d+)?)/.exec(rawText);
      const number = numM ? parseFloat(numM[1]) : 0;
      const name = rawText && rawText.length < 70 && !/^(leer|empezar|primero|último)/i.test(rawText) ? rawText : `Capítulo ${number || cid}`;
      rows.push({ id: cid, chapterId: cid, name, number });
    });
    rows.sort((a, b) => a.number - b.number);
    let last = -Infinity;
    return rows.map((r) => {
      let number = r.number;
      if (number <= last) number = Math.round((last + 0.0001) * 10000) / 10000;
      last = number;
      return { id: r.id, chapterId: r.id, name: r.name, number };
    });
  }

  async getChapterDetails(mangaId, chapterId) {
    const url = `${SITE_BASE}/manhwa/${encodeURIComponent(mangaId)}/${encodeURIComponent(chapterId)}/`;
    const $ = cheerio.load(await this.requestHTML(url));
    const pages = [];
    const seen = new Set();
    $('img').each((_, el) => {
      const src = ($(el).attr('data-src') || $(el).attr('data-lazy-src') || $(el).attr('src') || '').trim();
      if (!src || /^data:/.test(src) || !/\.(?:webp|jpe?g|png)(?:\?|$)/i.test(src)) return;
      if (/logo|icon|avatar|banner|cover/i.test(src)) return;
      const full = absolute(src);
      if (!seen.has(full)) {
        seen.add(full);
        pages.push(full);
      }
    });
    if (pages.length === 0) throw new Error('TmoManhwa returned no pages for this chapter');
    return { id: chapterId, mangaId, pages, referer: SITE_BASE + '/' };
  }

  async requestHTML(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { 'User-Agent': UA } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`TmoManhwa HTTP ${response.status}`);
    return response.data;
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
