const SITE_BASE = 'https://raventard.xyz';
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const TYPE_PAGE_SIZE = 30;

const FEEDS = [
  { id: 'latest', name: 'Latest Updates' },
  { id: 'comics', name: 'All Series' },
  { id: 'popular', name: 'Popular' },
];

const ADULT_GENRE = /^(adult|adulto|hentai|smut|erotica|erótico|erotico|nsfw|\+18|18\+)$/i;
const SUGGESTIVE_GENRE = /^(mature|maduro|ecchi|bl|yaoi)$/i;

function cleanText(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function absolute(url) {
  const u = String(url || '').replace(/[\r\n\t]+/g, '').trim();
  if (!u) return '';
  if (/^https?:\/\//i.test(u)) return u;
  if (u.indexOf('//') === 0) return 'https:' + u;
  return SITE_BASE + (u.charAt(0) === '/' ? '' : '/') + u;
}

function relPath(href) {
  return String(href || '').replace(/^https?:\/\/[^/]+/i, '').trim();
}

function parseRelativeDate(text) {
  const s = cleanText(text).toLowerCase();
  const m = /(\d+)/.exec(s);
  if (!m) return undefined;
  const n = parseInt(m[1], 10);
  const now = Date.now();
  if (s.includes('segundo')) return now - n * 1000;
  if (s.includes('minuto')) return now - n * 60000;
  if (s.includes('hora')) return now - n * 3600000;
  if (s.includes('día') || s.includes('dia')) return now - n * 86400000;
  if (s.includes('semana')) return now - n * 7 * 86400000;
  if (s.includes('mes')) return now - n * 30 * 86400000;
  if (s.includes('año') || s.includes('ano')) return now - n * 365 * 86400000;
  return undefined;
}

function parseFigures($, selector) {
  const results = [];
  const seen = new Set();
  $(selector).each((_, el) => {
    const fig = $(el);
    const a = fig.find('a').first();
    const mangaId = relPath(a.attr('href'));
    const title = cleanText(fig.find('figcaption').first().text());
    const image = absolute(fig.find('img').first().attr('src') || fig.find('img').first().attr('data-src'));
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
  return results;
}

class Source {
  constructor() {
    this.pageCache = new Map();
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 2 } });
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async projects() {
    if (this.projectList && Date.now() - this.projectListAt < 600000) return this.projectList;
    const html = await this.requestHTML(`${SITE_BASE}/comics`);
    const m = /proyectos\s*=\s*(\[[\s\S]+?\])\s*;/.exec(html);
    if (!m) return [];
    let list = [];
    try { list = JSON.parse(m[1]); } catch (e) { return []; }
    this.projectList = Array.isArray(list) ? list : [];
    this.projectListAt = Date.now();
    return this.projectList;
  }

  async getSearchTags() {
    const found = new Map();
    (await this.projects()).forEach((it) => {
      const o = it && it.origin;
      const name = cleanText(o && o.nombre);
      if (o && o.id !== undefined && name && !found.has(String(o.id))) found.set(String(o.id), name);
    });
    return Array.from(found.entries())
      .sort((a, b) => Number(a[0]) - Number(b[0]))
      .map((e) => ({ id: e[0], label: e[1] }));
  }

  projectCard(it, q) {
    const title = cleanText(it && (it.title || it.nombre || it.name));
    if (!title || (q && !title.toLowerCase().includes(q))) return null;
    const slug = it.slug || it.url || '';
    const mangaId = slug.indexOf('/') === 0 ? slug : `/sr2/${slug}`;
    const img = absolute(it.portada || it.cover || it.imagen || it.image || it.thumbnail || '');
    if (!mangaId || !img) return null;
    return {
      mangaId,
      title,
      image: img,
      referer: SITE_BASE + '/',
      webURL: absolute(mangaId),
      medium: 'comics',
    };
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'comics') return { results: [] };
    const query = cleanText(request && request.title);
    const feed = FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0];
    const page = (metadata && metadata.page) || 1;
    const tagIds = ((request && request.includedTags) || []).map((t) => t && t.id).filter(Boolean).map(String);

    if (tagIds.length) {
      const wanted = (await this.getSearchTags()).filter((t) => tagIds.indexOf(t.id) !== -1).map((t) => t.id);
      if (!wanted.length) return { results: [], metadata: undefined };
      const q = query.toLowerCase();
      const all = [];
      const seen = new Set();
      (await this.projects()).forEach((it) => {
        if (!it || !it.origin || wanted.indexOf(String(it.origin.id)) === -1) return;
        const card = this.projectCard(it, q);
        if (!card || seen.has(card.mangaId)) return;
        seen.add(card.mangaId);
        all.push(card);
      });
      const start = (page - 1) * TYPE_PAGE_SIZE;
      const results = all.slice(start, start + TYPE_PAGE_SIZE);
      return { results, metadata: start + TYPE_PAGE_SIZE < all.length ? { page: page + 1 } : undefined };
    }

    if (query) {
      if (page > 1) return { results: [], metadata: undefined };
      const q = query.toLowerCase();
      const results = [];
      const seen = new Set();
      (await this.projects()).forEach((it) => {
        const card = this.projectCard(it, q);
        if (!card || seen.has(card.mangaId)) return;
        seen.add(card.mangaId);
        results.push(card);
      });
      return { results, metadata: undefined };
    }

    if (feed.id === 'popular') {
      if (page > 1) return { results: [], metadata: undefined };
      const $ = cheerio.load(await this.requestHTML(SITE_BASE));
      return { results: parseFigures($, 'div#div-diario figure, div#div-semanal figure, div#div-mensual figure'), metadata: undefined };
    }

    if (feed.id === 'latest') {
      if (page > 1) return { results: [], metadata: undefined };
      const $ = cheerio.load(await this.requestHTML(SITE_BASE));
      return { results: parseFigures($, 'section.flex > div.grid > figure'), metadata: undefined };
    }

    const $ = cheerio.load(await this.requestHTML(`${SITE_BASE}/comics?page=${page}`));
    const results = parseFigures($, 'section.flex > div.grid > figure');
    const hasNext = $('nav > ul.pagination > li > a[rel="next"]').length > 0 && results.length > 0;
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
    const title = cleanText($('main.wrap-project').first().attr('data-project')) || cleanText($('h1').first().text()) || mangaId;
    const image = absolute($('#coverProject').first().attr('src') || $('img').first().attr('src'));
    const container = $('section#section-sinopsis').first();
    const desc = cleanText(container.find('p').text()) || title;
    const tags = [];
    container.find('a > span').each((_, el) => {
      const g = cleanText($(el).text());
      if (g && tags.indexOf(g) === -1) tags.push(g);
    });

    const info = {
      title,
      image,
      referer: SITE_BASE + '/',
      author: '',
      desc,
      status: 'UNKNOWN',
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
    const rows = [];
    const seen = new Set();
    $('section#section-list-cap div.grid > a').each((_, el) => {
      const a = $(el);
      const cid = relPath(a.attr('href'));
      if (!cid || seen.has(cid)) return;
      seen.add(cid);
      const name = cleanText(a.find('div#name').first().text()) || cleanText(a.text()) || cid;
      const numM = /(\d+(?:\.\d+)?)/.exec(name);
      const number = numM ? parseFloat(numM[1]) : 0;
      const time = parseRelativeDate(a.find('time').first().text());
      rows.push({ id: cid, chapterId: cid, name, number, time });
    });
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
    const url = absolute(chapterId);
    let html = await this.requestHTML(url);
    let $ = cheerio.load(html);
    const form = $('form#redirectForm[method="post"]').first();
    if (form.length > 0) {
      const action = absolute(form.attr('action') || url);
      const parts = [];
      form.find('input').each((_, inp) => {
        const k = $(inp).attr('name');
        const v = $(inp).attr('value') || '';
        if (k) parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
      });
      const response = await this.requests.schedule(App.createRequest({
        url: action,
        method: 'POST',
        headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded', Referer: url },
        body: parts.join('&'),
      }));
      if (response.status >= 200 && response.status < 300) {
        $ = cheerio.load(response.data);
      }
    }
    const pages = [];
    const seen = new Set();
    $('main.contenedor-imagen > section img[src], main > img[src]').each((_, el) => {
      const src = absolute($(el).attr('src'));
      if (!src || /brakeout\.png/i.test(src) || seen.has(src)) return;
      seen.add(src);
      pages.push(src);
    });
    if (pages.length === 0) throw new Error('RavenManga returned no pages for this chapter');
    let gone = false;
    try {
      const probe = await this.requests.schedule(App.createRequest({ url: pages[0], method: 'HEAD', headers: {} }));
      gone = probe.status === 404;
    } catch (e) {
      gone = false;
    }
    if (gone) throw new Error('RavenManga no longer has the images of this chapter (its image host answers Not Found, in its own reader too)');
    return { id: chapterId, mangaId, pages };
  }

  async requestHTML(url) {
    const response = await this.requests.schedule(App.createRequest({
      url,
      method: 'GET',
      headers: { 'User-Agent': UA, Referer: SITE_BASE + '/' },
    }));
    if (response.status < 200 || response.status >= 300) throw new Error(`RavenManga HTTP ${response.status}`);
    return response.data;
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
