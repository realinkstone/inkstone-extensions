const SITE_BASE = 'https://doujinhentai.net';
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const FEEDS = [
  { id: 'last', name: 'Latest Updates' },
  { id: 'views', name: 'Popular' },
];

const MONTHS_EN = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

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

function parseList($) {
  const results = [];
  const seen = new Set();
  $('div.group.bg-white.rounded-2xl a.block').each((_, el) => {
    const a = $(el);
    const mangaId = relPath(a.attr('href'));
    const title = cleanText(a.find('h3.font-bold').first().text());
    const img = a.find('img').first();
    const image = absolute(img.attr('src') || img.attr('data-src'));
    if (!mangaId || !title || !image || seen.has(mangaId)) return;
    seen.add(mangaId);
    results.push({
      mangaId,
      title,
      image,
      referer: SITE_BASE + '/',
      webURL: absolute(mangaId),
      medium: 'comics',
      ageRating: 18,
    });
  });
  return results;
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
    try {
      const $ = cheerio.load(await this.requestHTML(`${SITE_BASE}/lista-manga-hentai`));
      const tags = [];
      const seen = new Set();
      $('a[href*="/lista-manga-hentai/category/"]').each((_, el) => {
        const a = $(el);
        const m = /\/lista-manga-hentai\/category\/([^/?#]+)/.exec(a.attr('href') || '');
        const label = cleanText(a.text());
        if (!m || !label || seen.has(m[1])) return;
        seen.add(m[1]);
        tags.push({ id: m[1], label });
      });
      return tags;
    } catch (e) {
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'comics') return { results: [] };
    const query = cleanText(request && request.title);
    const tags = ((request && request.includedTags) || []).filter((t) => t && t.id);
    const feed = FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0];
    const page = (metadata && metadata.page) || 1;

    let url;
    if (query) {
      url = `${SITE_BASE}/lista-manga-hentai?search=${encodeURIComponent(query)}&page=${page}`;
    } else if (tags.length > 0) {
      url = `${SITE_BASE}/lista-manga-hentai/category/${encodeURIComponent(tags[0].id)}?page=${page}`;
    } else {
      url = `${SITE_BASE}/lista-manga-hentai?orderby=${encodeURIComponent(feed.id)}&page=${page}`;
    }
    const $ = cheerio.load(await this.requestHTML(url));
    const results = parseList($);
    const hasNext = $('a[rel="next"]').length > 0 && results.length > 0;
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
    const main = $('main#main-content').first().length ? $('main#main-content').first() : $('body');
    const title = cleanText(main.find('h1').first().text()) || mangaId;
    const image = absolute(main.find('figure img').first().attr('src') || main.find('img').first().attr('src'));

    const people = [];
    main.find('a[rel="author"], a[href*="/artist/"]').each((_, el) => {
      const p = cleanText($(el).text());
      if (p && people.indexOf(p) === -1) people.push(p);
    });

    const tags = [];
    main.find('a[rel="tag"][href*="/category/"], a[rel="tag"][href*="/tag/"]').each((_, el) => {
      const g = cleanText($(el).text()).replace(/^#/, '');
      if (g && tags.indexOf(g) === -1) tags.push(g);
    });

    const desc = cleanText(main.find('div.prose').first().text()) || title;
    const stText = cleanText(main.find('span[aria-label^="Estado"]').first().text()).toLowerCase();
    let status = 'UNKNOWN';
    if (stText.includes('ongoing') || stText.includes('en curso')) status = 'ONGOING';
    else if (stText.includes('complet')) status = 'COMPLETED';

    return {
      mangaInfo: {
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
        ageRating: 18,
      },
    };
  }

  async getChapters(mangaId) {
    const $ = cheerio.load(await this.titleHtml(mangaId));
    const rows = [];
    const seen = new Set();
    $('div.flex.items-center.gap-4.p-3.mb-2.border.rounded-lg').each((_, el) => {
      const box = $(el);
      const a = box.find('div.flex-1 > a.font-bold').first().length
        ? box.find('div.flex-1 > a.font-bold').first()
        : box.find('div.flex-1 a').first();
      const cid = relPath(a.attr('href'));
      if (!cid || seen.has(cid)) return;
      seen.add(cid);
      const baseName = cleanText(a.text()).replace(/^Leer\s+/i, '');
      const sub = cleanText(box.find('div.flex-1 div.text-sm.font-medium').first().text());
      const name = (sub && sub !== baseName ? `${baseName}: ${sub}` : baseName) || cid;
      const numM = /(\d+(?:\.\d+)?)/.exec(name);
      const number = numM ? parseFloat(numM[1]) : 0;
      const group = cleanText(box.find('div.text-sm.text-right a[href*="/user/"]').first().text()) || undefined;
      const dateText = cleanText(box.find('div.text-sm.text-right span.font-medium').last().text());
      const time = parseDateEn(dateText);
      rows.push({ id: cid, chapterId: cid, name, number, time, group });
    });
    rows.reverse();
    let last = -Infinity;
    return rows.map((r) => {
      let number = r.number;
      if (number <= last) number = Math.round((last + 0.0001) * 10000) / 10000;
      last = number;
      const ch = { id: r.id, chapterId: r.id, name: r.name, number };
      if (r.time !== undefined) ch.time = r.time;
      if (r.group) ch.group = r.group;
      return ch;
    });
  }

  async getChapterDetails(mangaId, chapterId) {
    const html = await this.requestHTML(absolute(chapterId));
    let pages = [];
    const m = /pageUrls\s*=\s*(\{[\s\S]*?\})\s*;/.exec(html);
    if (m) {
      try {
        const obj = JSON.parse(m[1]);
        pages = Object.keys(obj)
          .map((k) => ({ idx: parseInt(k, 10) || 0, url: absolute(obj[k]) }))
          .sort((a, b) => a.idx - b.idx)
          .map((p) => p.url)
          .filter(Boolean);
      } catch (e) {}
    }
    if (pages.length === 0) {
      const $ = cheerio.load(html);
      $('div#vertical-pages-container div[data-page] img').each((_, el) => {
        const src = cleanText($(el).attr('src') || $(el).attr('data-src'));
        if (src) pages.push(absolute(src));
      });
    }
    if (pages.length === 0 && /P[aá]gina no encontrada/i.test(html)) {
      throw new Error('DoujinHentai has no pages for this chapter (its own reader answers "Página no encontrada")');
    }
    if (pages.length === 0) throw new Error('DoujinHentai returned no pages for this chapter');
    let gone = false;
    try {
      const probe = await this.requests.schedule(App.createRequest({ url: pages[0], method: 'HEAD', headers: { Referer: SITE_BASE + '/' } }));
      const fallback = Object.keys(probe.headers || {}).some((k) => k.toLowerCase() === 'x-s4-fallback');
      gone = fallback || probe.status === 404;
    } catch (e) {
      gone = false;
    }
    if (gone) throw new Error('DoujinHentai no longer has the images of this chapter (its image server answers a placeholder, in the site\'s own reader too)');
    return { id: chapterId, mangaId, pages, referer: SITE_BASE + '/' };
  }

  async requestHTML(url) {
    const response = await this.requests.schedule(App.createRequest({
      url,
      method: 'GET',
      headers: { 'User-Agent': UA, Referer: SITE_BASE + '/' },
    }));
    if (response.status < 200 || response.status >= 300) throw new Error(`DoujinHentai HTTP ${response.status}`);
    return response.data;
  }
}

module.exports = { Source };

;(function () {
  var Source = module.exports && module.exports.Source;
  if (typeof Source !== 'function') return;

  var FLAGS = {"check":true,"explicit":true};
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
