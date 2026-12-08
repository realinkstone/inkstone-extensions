const SITE_BASE = 'https://manhwashot.lat';
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const FEEDS = [
  { id: 'latest', name: 'Latest Updates', path: '/ultimas-actualizaciones/' },
  { id: 'explore', name: 'Explore', path: '/explorar/' },
  { id: 'ranking', name: 'Popular', path: '/ranking/' },
];

const ADULT_GENRE = /^(adult|adulto|hentai|smut|erotica|erótico|erotico|nsfw|\+18|18\+|porn|sin censura|contenido sexual)$/i;
const SUGGESTIVE_GENRE = /^(mature|maduro|ecchi|bl|yaoi)$/i;

function cleanText(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

function absolute(url) {
  const u = (url || '').trim();
  if (!u) return '';
  if (/^https?:\/\//i.test(u)) return u;
  if (u.indexOf('//') === 0) return 'https:' + u;
  return SITE_BASE + (u.charAt(0) === '/' ? '' : '/') + u;
}

function mapStatus(text) {
  const s = (text || '').toLowerCase();
  if (s.includes('finaliz') || s.includes('complet') || s.includes('terminad')) return 'COMPLETED';
  if (s.includes('pausa') || s.includes('hiatus')) return 'HIATUS';
  if (s.includes('cancel') || s.includes('abandonad')) return 'CANCELLED';
  if (s.includes('emisi') || s.includes('en curso') || s.includes('publicand') || s.includes('publicánd') || s.includes('ongoing')) return 'ONGOING';
  return 'UNKNOWN';
}

function parseCards($) {
  const results = [];
  const seen = new Set();
  $('a.s-card-imglink, a[href^="/manga/"]').each((_, el) => {
    const a = $(el);
    const href = (a.attr('href') || '').trim();
    const m = /^\/manga\/([^/]+)\/?$/.exec(href);
    if (!m) return;
    const mangaId = m[1];
    if (!mangaId || seen.has(mangaId)) return;
    const img = a.find('img').first();
    if (!img.length) return;
    const rawAlt = cleanText(img.attr('alt'));
    const title = rawAlt.replace(/\s+portada$/i, '').trim() || cleanText(a.attr('title')) || cleanText(a.closest('article, .s-card, li, div').find('h2, h3, .s-card-title').first().text());
    if (!title) return;
    const image = absolute(img.attr('src') || img.attr('data-src') || '');
    if (!image || /^data:/.test(image)) return;
    seen.add(mangaId);
    results.push({
      mangaId,
      title,
      image,
      referer: SITE_BASE + '/',
      webURL: `${SITE_BASE}/manga/${encodeURIComponent(mangaId)}/`,
      medium: 'comics',
    });
  });
  return results;
}

function hasNextPage($, page) {
  let found = false;
  $('a[href*="page="]').each((_, el) => {
    const href = $(el).attr('href') || '';
    const m = /[?&]page=(\d+)/.exec(href);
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
    try {
      const html = await this.requestHTML(`${SITE_BASE}/genero/`);
      const $ = cheerio.load(html);
      const tags = [];
      const seen = new Set();
      $('a[href^="/genero/"]').each((_, el) => {
        const href = ($(el).attr('href') || '').trim();
        const m = /^\/genero\/([^/]+)\/?$/.exec(href);
        if (!m || seen.has(m[1])) return;
        const label = cleanText($(el).text()).replace(/\s*\(\d+\)\s*$/, '').replace(/\s+\d+$/, '').trim();
        if (!label) return;
        seen.add(m[1]);
        tags.push({ id: m[1], label });
      });
      return tags;
    } catch (e) {
      console.error('ManhwaShot getSearchTags failed: ' + (e && e.message));
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'comics') return { results: [] };
    const query = ((request && request.title) || '').trim();
    const tags = ((request && request.includedTags) || []).filter((t) => t && t.id);
    const page = (metadata && metadata.page) || 1;

    let url;
    if (query) {
      url = `${SITE_BASE}/explorar/?q=${encodeURIComponent(query)}&page=${page}`;
    } else if (tags.length > 0) {
      url = `${SITE_BASE}/genero/${encodeURIComponent(tags[0].id)}/?page=${page}`;
    } else {
      const feed = FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0];
      url = `${SITE_BASE}${feed.path}?page=${page}`;
    }

    let html;
    try {
      html = await this.requestHTML(url);
    } catch (e) {
      if (page > 1 || query) return { results: [], metadata: undefined };
      throw e;
    }
    const $ = cheerio.load(html);
    const results = parseCards($);
    return { results, metadata: results.length > 0 && hasNextPage($, page) ? { page: page + 1 } : undefined };
  }

  async titleHtml(mangaId) {
    const kept = this.pageCache.get(mangaId);
    if (kept && Date.now() - kept.at < 300000) return kept.html;
    const html = await this.requestHTML(`${SITE_BASE}/manga/${encodeURIComponent(mangaId)}/`);
    this.pageCache.set(mangaId, { at: Date.now(), html });
    return html;
  }

  async getMangaDetails(mangaId) {
    const url = `${SITE_BASE}/manga/${encodeURIComponent(mangaId)}/`;
    const html = await this.titleHtml(mangaId);
    const $ = cheerio.load(html);
    const title = cleanText($('h1').first().text()) || mangaId;

    let image = '';
    $('img').each((_, el) => {
      if (image) return;
      const src = ($(el).attr('src') || '').trim();
      const alt = ($(el).attr('alt') || '').toLowerCase();
      if (src && !/^data:/.test(src) && src.indexOf('favicon') < 0 && src.indexOf('logo') < 0 && (alt.indexOf('portada') >= 0 || src.indexOf('/img/') >= 0)) {
        image = absolute(src);
      }
    });
    if (!image) image = absolute($('meta[property="og:image"]').attr('content') || '');

    const metaDesc = cleanText($('meta[name="description"]').attr('content') || '');
    let desc = '';
    $('p').each((_, el) => {
      const t = cleanText($(el).text());
      if (t.length > desc.length && t.length > 40 && t.indexOf('cookies') < 0) desc = t;
    });
    if (!desc) desc = metaDesc;

    const tags = [];
    $('a[href^="/genero/"]').each((_, el) => {
      const t = cleanText($(el).text());
      if (t && tags.indexOf(t) < 0) tags.push(t);
    });

    const status = mapStatus(metaDesc + ' ' + cleanText($('body').text().slice(0, 1200)));
    const info = {
      title,
      image,
      referer: SITE_BASE + '/',
      desc,
      status,
      completed: status === 'COMPLETED',
      tags,
      webURL: url,
      medium: 'comics',
    };
    if (tags.some((t) => ADULT_GENRE.test(t))) info.ageRating = 18;
    else if (tags.some((t) => SUGGESTIVE_GENRE.test(t))) info.ageRating = 16;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const html = await this.titleHtml(mangaId);
    const $ = cheerio.load(html);
    const prefix = `/manga/${mangaId}/`;
    const rows = [];
    const seen = new Set();
    $(`a[href^="${prefix}"]`).each((_, el) => {
      const a = $(el);
      const href = (a.attr('href') || '').trim();
      const rest = href.slice(prefix.length).replace(/\/+$/, '');
      if (!rest || rest.indexOf('/') >= 0 || /^(wiki|resenas|reseñas|comentarios)$/i.test(rest)) return;
      const rawText = cleanText(a.text());
      if (/^(leer desde el inicio|último capítulo|ultimo capitulo|reseñas|resenas)$/i.test(rawText)) return;
      if (seen.has(rest)) return;
      seen.add(rest);
      const numM = /(?:capitulo|cap|chapter|ch)[-_ ]*(\d+(?:[._-]\d+)?)/i.exec(rest) || /(\d+(?:\.\d+)?)/.exec(rawText);
      const num = numM ? parseFloat(numM[1].replace(/[_-]/g, '.')) : 0;
      const name = numM ? `Capítulo ${numM[1].replace(/[_-]/g, '.')}` : `Capítulo ${rest}`;
      rows.push({ id: rest, chapterId: rest, name, number: Number.isFinite(num) ? num : 0 });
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
    const url = `${SITE_BASE}/manga/${encodeURIComponent(mangaId)}/${encodeURIComponent(chapterId)}/`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);
    const pages = [];
    const seen = new Set();
    $('img').each((_, el) => {
      const img = $(el);
      const src = (img.attr('src') || img.attr('data-src') || '').trim();
      const alt = (img.attr('alt') || '').toLowerCase();
      if (!src || /^data:/.test(src)) return;
      if (alt.indexOf('página') >= 0 || alt.indexOf('pagina') >= 0 || src.indexOf('WP-manga/data') >= 0) {
        const full = absolute(src);
        if (!seen.has(full)) {
          seen.add(full);
          pages.push(full);
        }
      }
    });
    if (pages.length === 0) throw new Error('ManhwaShot returned no pages for this chapter');
    return { id: chapterId, mangaId, pages, referer: SITE_BASE + '/' };
  }

  async requestHTML(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { 'User-Agent': UA } }));
    if (response.status < 200 || response.status >= 300) throw new Error(`ManhwaShot HTTP ${response.status}`);
    return response.data;
  }
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      hosts: ['img.manhwashot.lat'],
      match: (u) => /[?&](w|width)=\d{3,4}(&|$)/.test(u) && !/\/_next\/image/.test(u) && !/i[0-3]\.wp\.com/.test(u),
      low: (u) => (Number(/[?&](?:w|width)=(\d+)/.exec(u)[1]) <= 240 ? u : u.replace(/([?&](?:w|width)=)\d+/, (m, k) => k + '240').replace(/&(?:h|height)=\d+/, '')),
      high: (u) => (Number(/[?&](?:w|width)=(\d+)/.exec(u)[1]) >= 720 ? u : u.replace(/([?&](?:w|width)=)\d+/, (m, k) => k + '720').replace(/&(?:h|height)=\d+/, '')),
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
