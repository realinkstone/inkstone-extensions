const SITE_BASE = 'https://submanhwa.com';
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const FEEDS = [
  { id: 'popular', name: 'Popular' },
  { id: 'latest', name: 'Latest Updates' },
];

const GENRES = [
  { id: 'cat:22', label: 'Seinen' },
  { id: 'romance', label: 'Romance' },
  { id: 'drama', label: 'Drama' },
  { id: 'comedia', label: 'Comedia' },
  { id: 'harem', label: 'Harem' },
  { id: 'ecchi', label: 'Ecchi' },
  { id: 'fetiches', label: 'Fetiches' },
  { id: 'milf', label: 'Milf' },
  { id: 'maduras', label: 'Maduras' },
  { id: 'mujer-madura', label: 'Mujer madura' },
  { id: 'mujer-casada', label: 'Mujer casada' },
  { id: 'relacion-secreta', label: 'Relación secreta' },
  { id: 'dominacion', label: 'Dominación' },
  { id: 'vida-escolar', label: 'Vida Escolar' },
  { id: 'universidad', label: 'Universidad' },
  { id: 'convivencia', label: 'Convivencia' },
  { id: 'cohabitacion', label: 'Cohabitación' },
  { id: 'venganza', label: 'Venganza' },
  { id: 'corrupcion', label: 'Corrupción' },
  { id: 'masoquismo', label: 'Masoquismo' },
  { id: 'pareja-sexual', label: 'Pareja Sexual' },
  { id: 'ninfomanas', label: 'Ninfómanas' },
  { id: 'infidelidad', label: 'Infidelidad' },
  { id: 'netori', label: 'Netori' },
  { id: 'netorare', label: 'Netorare' },
  { id: 'netorase', label: 'Netorase' },
  { id: 'ntr', label: 'NTR' },
];

const MONTHS_EN = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

const ADULT_GENRE = /^(adult|adulto|hentai|smut|erotica|erótico|erotico|nsfw|\+18|18\+|gore)$/i;
const SUGGESTIVE_GENRE = /^(mature|maduro|ecchi|bl|yaoi)$/i;
const BLOCKED_TAG = /(^|[^a-z])(loli[a-z]*|shota[a-z]*|toddlercon|ni[nñ]os)([^a-z]|$)/i;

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

function relPath(href) {
  return String(href || '').replace(/^https?:\/\/[^/]+/i, '').split(/[?#]/)[0];
}

function parseDateEn(text) {
  const m = /(\d{1,2})\s+([a-z]+)\.?\s+(\d{4})/i.exec(cleanText(text));
  if (!m) return undefined;
  const mon = MONTHS_EN[m[2].slice(0, 3).toLowerCase()];
  if (mon === undefined) return undefined;
  const t = Date.UTC(parseInt(m[3], 10), mon, parseInt(m[1], 10));
  return Number.isFinite(t) ? t : undefined;
}

class Source {
  constructor() {
    this.pageCache = new Map();
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 3 } });
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    if (this.tagList) return this.tagList;
    let tags = [];
    try {
      const $ = cheerio.load(await this.requestHTML(`${SITE_BASE}/biblioteca`));
      const seen = new Set(['cat:22']);
      tags.push({ id: 'cat:22', label: 'Seinen' });
      $('a.tag-chip[href*="genre=tag_"]').each((_, a) => {
        const link = $(a);
        const found = /genre=tag_([^&#]+)/.exec(link.attr('href') || '');
        if (!found) return;
        let slug = found[1];
        try {
          slug = decodeURIComponent(slug);
        } catch (e) {
          return;
        }
        slug = slug.toLowerCase();
        const clone = link.clone();
        clone.find('small').remove();
        const label = cleanText(clone.text());
        if (!slug || !label || seen.has(slug) || BLOCKED_TAG.test(slug) || BLOCKED_TAG.test(label)) return;
        seen.add(slug);
        tags.push({ id: slug, label });
      });
      if (tags.length < 30) tags = [];
    } catch (e) {
      tags = [];
    }
    if (!tags.length) return GENRES.map((g) => ({ id: g.id, label: g.label }));
    this.tagList = tags;
    return tags;
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'comics') return { results: [] };
    const query = cleanText(request && request.title);
    const feed = FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0];
    const tags = ((request && request.includedTags) || []).map((t) => cleanText(t && (t.id || t.label)).toLowerCase()).filter(Boolean);
    const page = (metadata && metadata.page) || 1;
    if (tags.some((t) => BLOCKED_TAG.test(t))) return { results: [], metadata: undefined };

    if (query) {
      const $ = cheerio.load(await this.requestHTML(`${SITE_BASE}/biblioteca?search=${encodeURIComponent(query)}&page=${page}`));
      const results = [];
      const seen = new Set();
      $('a.lib-card').each((_, el) => {
        const a = $(el);
        const mangaId = relPath(a.attr('href'));
        const title = cleanText(a.find('.lib-title').first().text());
        const image = absolute(a.find('img').first().attr('src') || a.find('img').first().attr('data-src'));
        if (!mangaId || !title || !image || seen.has(mangaId)) return;
        seen.add(mangaId);
        results.push({
          mangaId,
          title,
          image,
          referer: SITE_BASE + '/',
          webURL: absolute(mangaId),
          medium: 'comics',
        });
      });
      const hasNext = $('.lib-pages a[aria-label="Siguiente"]').length > 0 && results.length > 0;
      return { results, metadata: hasNext ? { page: page + 1 } : undefined };
    }

    if (feed.id === 'latest' && tags.length === 0) {
      if (page > 1) return { results: [], metadata: undefined };
      const $ = cheerio.load(await this.requestHTML(SITE_BASE));
      const results = [];
      const seen = new Set();
      $('article.up-card').each((_, el) => {
        const card = $(el);
        const a = card.find('a').first();
        const mangaId = relPath(a.attr('href'));
        const title = cleanText(card.find('a.up-title').first().text()) || cleanText(a.text());
        const image = absolute(card.find('img').first().attr('src') || card.find('img').first().attr('data-src'));
        if (!mangaId || !title || !image || seen.has(mangaId)) return;
        seen.add(mangaId);
        results.push({
          mangaId,
          title,
          image,
          referer: SITE_BASE + '/',
          webURL: absolute(mangaId),
          medium: 'comics',
        });
      });
      return { results, metadata: undefined };
    }

    let filterQs = `page=${page}&sortBy=views&asc=false`;
    tags.forEach((t) => {
      if (t.indexOf('cat:') === 0) filterQs += `&cat=${encodeURIComponent(t.slice(4))}`;
      else filterQs += `&tag=${encodeURIComponent(t)}`;
    });
    const $ = cheerio.load(await this.requestHTML(`${SITE_BASE}/filterList?${filterQs}`));
    const results = [];
    const seen = new Set();
    $('.series-card').each((_, el) => {
      const card = $(el);
      const a = card.find('a').first();
      const mangaId = relPath(a.attr('href'));
      const title = cleanText(card.find('.series-title').first().text());
      const image = absolute(card.find('img').first().attr('src') || card.find('img').first().attr('data-src'));
      if (!mangaId || !title || !image || seen.has(mangaId)) return;
      seen.add(mangaId);
      results.push({
        mangaId,
        title,
        image,
        referer: SITE_BASE + '/',
        webURL: absolute(mangaId),
        medium: 'comics',
      });
    });
    const hasNext = $('li a[rel="next"]').length > 0 && results.length > 0;
    return { results, metadata: hasNext ? { page: page + 1 } : undefined };
  }

  async titleHtml(mangaId) {
    const kept = this.pageCache.get(mangaId);
    if (kept && Date.now() - kept.at < 300000) return kept.html;
    const html = await this.requestHTML(absolute(mangaId));
    this.pageCache.set(mangaId, { at: Date.now(), html });
    return html;
  }

  async getMangaDetails(mangaId) {
    const $ = cheerio.load(await this.titleHtml(mangaId));
    const infoEl = $('.sr-info').first();
    const title = cleanText(infoEl.find('h1').first().text()) || cleanText($('h1').first().text()) || mangaId;
    const image = absolute($('img.sr-cover').first().attr('src') || $('img').first().attr('src'));
    const desc = cleanText($('.sr-summary > p').text()) || title;
    const tags = [];
    infoEl.find('.sr-badge.type, .sr-cat, .sr-tag').each((_, el) => {
      const g = cleanText($(el).text());
      if (g && tags.indexOf(g) === -1) tags.push(g);
    });
    const people = [];
    $('.sr-meta dt').each((_, el) => {
      const label = cleanText($(el).text()).toLowerCase();
      if (label.includes('autor') || label.includes('artist')) {
        $(el).next('dd').find('a').each((__, a) => {
          const p = cleanText($(a).text());
          if (p && people.indexOf(p) === -1) people.push(p);
        });
      }
    });
    let status = 'UNKNOWN';
    if (infoEl.find('.ongoing').length > 0) status = 'ONGOING';
    else if (infoEl.find('.ended').length > 0) status = 'COMPLETED';

    const info = {
      title,
      image,
      referer: SITE_BASE + '/',
      author: people.join(', '),
      desc,
      status,
      completed: status === 'COMPLETED',
      tags,
      webURL: absolute(mangaId),
      medium: 'comics',
    };
    if (tags.some((t) => ADULT_GENRE.test(t))) info.ageRating = 18;
    else if (tags.some((t) => SUGGESTIVE_GENRE.test(t))) info.ageRating = 16;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const $ = cheerio.load(await this.titleHtml(mangaId));
    const itemId = cleanText($('#item-rating').first().attr('data-item'));
    if (!itemId) throw new Error('SubManhwa: series ID not found');
    const rows = [];
    const seen = new Set();
    const limit = 50;
    for (let page = 0; page < 20; page++) {
      const url = `${SITE_BASE}/lista-capitulos/serie/${encodeURIComponent(itemId)}?orden=desc&offset=${page * limit}&limit=${limit}`;
      const response = await this.requests.schedule(App.createRequest({
        url,
        method: 'GET',
        headers: { 'User-Agent': UA, Accept: 'application/json', Referer: absolute(mangaId) },
      }));
      if (response.status < 200 || response.status >= 300) break;
      const dto = JSON.parse(response.data);
      const $frag = cheerio.load(dto.html || '');
      let count = 0;
      $frag('[id^="chapter-card"]').each((_, el) => {
        const card = $frag(el);
        const a = card.find('a.lc-t').first();
        const cid = relPath(a.attr('href'));
        if (!cid || seen.has(cid)) return;
        seen.add(cid);
        count++;
        const name = cleanText(a.text()) || cid;
        const numM = /(\d+(?:\.\d+)?)/.exec(name);
        const number = numM ? parseFloat(numM[1]) : 0;
        const rawDate = cleanText(card.find('.lc-d').first().text()).replace(/^[^\d]+/, '');
        const time = parseDateEn(rawDate);
        rows.push({ id: cid, chapterId: cid, name, number, time });
      });
      if (count === 0 || !dto.mas) break;
    }
    rows.reverse();
    let last = -Infinity;
    return rows.map((r) => {
      let number = r.number;
      if (number <= last) number = Math.round((last + 0.0001) * 10000) / 10000;
      last = number;
      const ch = { id: r.id, chapterId: r.id, name: r.name, number };
      if (r.time !== undefined) ch.time = r.time;
      return ch;
    });
  }

  async getChapterDetails(mangaId, chapterId) {
    const $ = cheerio.load(await this.requestHTML(absolute(chapterId)));
    const pages = [];
    $('#all img').each((_, el) => {
      const img = $(el);
      const src = cleanText(img.attr('data-src') || img.attr('src'));
      if (src) pages.push(absolute(src));
    });
    if (pages.length === 0) throw new Error('SubManhwa returned no pages for this chapter');
    return { id: chapterId, mangaId, pages, referer: SITE_BASE + '/' };
  }

  async requestHTML(url) {
    const response = await this.requests.schedule(App.createRequest({
      url,
      method: 'GET',
      headers: { 'User-Agent': UA, 'Accept-Language': 'es-PE,es;q=0.9,en-US;q=0.8,en;q=0.7', Referer: SITE_BASE + '/' },
    }));
    if (response.status < 200 || response.status >= 300) throw new Error(`SubManhwa HTTP ${response.status}`);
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
