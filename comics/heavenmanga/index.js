const SITE_BASE = 'https://heavenmanga.com';
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const FEEDS = [
  { id: 'latest', name: 'Latest Updates' },
  { id: 'popular', name: 'Popular' },
];

const GENRES = [
  ['accion', 'Acción'], ['adulto', 'Adulto'], ['artes-marciales', 'Artes Marciales'],
  ['aventura', 'Aventura'], ['comedia', 'Comedia'], ['drama', 'Drama'],
  ['ecchi', 'Ecchi'], ['fantasia', 'Fantasía'], ['gore', 'Gore'],
  ['harem', 'Harem'], ['hentai', 'Hentai'], ['historico', 'Histórico'],
  ['horror', 'Horror'], ['josei', 'Josei'], ['magia', 'Magia'],
  ['mecha', 'Mecha'], ['misterio', 'Misterio'], ['psicologico', 'Psicológico'],
  ['romance', 'Romance'], ['seinen', 'Seinen'], ['shojo', 'Shojo'],
  ['shonen', 'Shonen'], ['sobrenatural', 'Sobrenatural'], ['tragedia', 'Tragedia'],
  ['yaoi', 'Yaoi'], ['yuri', 'Yuri'],
];

const ADULT_GENRE = /^(adult|adulto|hentai|smut|erotica|erótico|erotico|nsfw|\+18|18\+|gore)$/i;
const SUGGESTIVE_GENRE = /^(mature|maduro|ecchi|bl|yaoi)$/i;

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
  return String(href || '').replace(/^https?:\/\/[^/]+/i, '').split(/[?#]/)[0].replace(/\/+$/, '');
}

function parseGrid($) {
  const results = [];
  const seen = new Set();
  $('div.page-item-detail').each((_, el) => {
    const card = $(el);
    const a = card.find('a').first();
    const mangaId = relPath(a.attr('href'));
    const title = cleanText(card.find('div.manga-name').first().text()) || cleanText(a.attr('title'));
    const img = card.find('img').first();
    const image = absolute(img.attr('data-src') || img.attr('src'));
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
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 3 } });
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
    const tags = ((request && request.includedTags) || []).filter((t) => t && t.id);
    const feed = FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0];
    const page = (metadata && metadata.page) || 1;

    if (query) {
      if (query.length < 2) return { results: [], metadata: undefined };
      const url = page > 1
        ? `${SITE_BASE}/buscar?query=${encodeURIComponent(query)}&pages=${page}`
        : `${SITE_BASE}/buscar?query=${encodeURIComponent(query)}`;
      const $ = cheerio.load(await this.requestHTML(url));
      const results = [];
      const seen = new Set();
      $('div.c-tabs-item__content').each((_, el) => {
        const card = $(el);
        const a = card.find('h4 a').first();
        const mangaId = relPath(a.attr('href'));
        const title = cleanText(a.text());
        const img = card.find('img').first();
        const image = absolute(img.attr('data-src') || img.attr('src'));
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
      const hasNext = $('ul.pagination a[rel="next"]').length > 0 && results.length > 0;
      return { results, metadata: hasNext ? { page: page + 1 } : undefined };
    }

    if (tags.length > 0) {
      const gUrl = page > 1
        ? `${SITE_BASE}/genero/${encodeURIComponent(tags[0].id)}.html?pages=${page}`
        : `${SITE_BASE}/genero/${encodeURIComponent(tags[0].id)}.html`;
      const $ = cheerio.load(await this.requestHTML(gUrl));
      const results = parseGrid($);
      const hasNext = $('ul.pagination a[rel="next"]').length > 0 && results.length > 0;
      return { results, metadata: hasNext ? { page: page + 1 } : undefined };
    }

    const order = feed.id === 'latest' ? 'latest' : 'views';
    const $ = cheerio.load(await this.requestHTML(`${SITE_BASE}/top?orderby=${order}&pages=${page}`));
    const results = parseGrid($);
    const hasNext = $('ul.pagination a[rel="next"]').length > 0 && results.length > 0;
    return { results, metadata: hasNext ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const url = absolute(mangaId);
    const $ = cheerio.load(await this.requestHTML(url));
    const ogTitle = cleanText($('meta[property="og:title"]').attr('content'))
      .replace(/\s+Espa[ñn]ol\s+Online.*$/i, '')
      .replace(/\s*\|.*$/, '')
      .trim();
    const h1Text = cleanText($('div.post-title h1, div.post-title h3, h1').first().text());
    const safeH1 = h1Text && !/verificaci[oó]n|verificando|edad\s+adulta/i.test(h1Text) ? h1Text : '';
    const title = ogTitle || safeH1 || mangaId.split('/').pop().replace(/-/g, ' ');
    const img = $('div.tab-summary div.summary_image img, div.summary_image img').first();
    const image = absolute(img.attr('data-src') || img.attr('src'));
    const tags = [];
    $('div.tab-summary div.genres-content a, div.genres-content a').each((_, el) => {
      const g = cleanText($(el).text());
      if (g && tags.indexOf(g) === -1) tags.push(g);
    });
    const desc = cleanText($('div.description-summary p').text()) || title;
    const info = {
      title,
      image,
      referer: SITE_BASE + '/',
      author: '',
      desc,
      status: 'UNKNOWN',
      tags,
      webURL: url,
      medium: 'comics',
    };
    if (tags.some((t) => ADULT_GENRE.test(t))) info.ageRating = 18;
    else if (tags.some((t) => SUGGESTIVE_GENRE.test(t))) info.ageRating = 16;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const base = absolute(mangaId);
    const qs =
      'columns[0][data]=number&columns[0][orderable]=true' +
      '&columns[1][data]=created_at&columns[1][searchable]=true' +
      '&order[0][column]=1&order[0][dir]=desc&start=0&length=99999';
    const response = await this.requests.schedule(App.createRequest({
      url: `${base}?${qs}`,
      method: 'GET',
      headers: { 'User-Agent': UA, Referer: base, 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' },
    }));
    if (response.status < 200 || response.status >= 300) throw new Error(`HeavenManga HTTP ${response.status}`);
    const json = JSON.parse(response.data);
    const list = Array.isArray(json && json.data) ? json.data : [];
    const rows = [];
    const seen = new Set();
    list.forEach((c) => {
      if (!c || !c.id) return;
      const cid = String(c.id);
      if (seen.has(cid)) return;
      seen.add(cid);
      const slug = cleanText(c.slug || cid);
      const numM = /(\d+(?:\.\d+)?)/.exec(slug);
      const number = numM ? parseFloat(numM[1]) : 0;
      const time = c.created_at ? Date.parse(String(c.created_at).replace(' ', 'T') + 'Z') : undefined;
      rows.push({
        id: cid,
        chapterId: cid,
        name: `Capítulo ${slug}`,
        number,
        time: Number.isFinite(time) ? time : undefined,
      });
    });
    rows.sort((a, b) => a.number - b.number);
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
    const html = await this.requestHTML(`${SITE_BASE}/manga/ver/${encodeURIComponent(chapterId)}`);
    const m = /var\s+pUrl\s*=\s*(\[[\s\S]*?\])\s*;/.exec(html);
    let pages = [];
    if (m) {
      const cleaned = m[1].replace(/,\s*\]/g, ']').replace(/,\s*\}/g, '}');
      try {
        const arr = JSON.parse(cleaned);
        pages = arr.map((p) => absolute(p && p.imgURL)).filter(Boolean);
      } catch (e) {}
    }
    if (pages.length === 0) throw new Error('HeavenManga returned no pages for this chapter');
    let gone = false;
    try {
      const probe = await this.requests.schedule(App.createRequest({ url: pages[0], method: 'HEAD', headers: { Referer: SITE_BASE + '/' } }));
      const head = {};
      Object.keys(probe.headers || {}).forEach((k) => { head[k.toLowerCase()] = String(probe.headers[k]); });
      gone = probe.status === 404 || probe.status === 410 || (head['content-type'] || '').indexOf('text/html') === 0 || /suspendedpage/.test(head.location || '');
    } catch (e) {
      gone = false;
    }
    if (gone) throw new Error('HeavenManga no longer has the images of this chapter (its image host answers Not Found or an error page, in its own reader too)');
    return { id: chapterId, mangaId, pages, referer: SITE_BASE + '/' };
  }

  async requestHTML(url) {
    const response = await this.requests.schedule(App.createRequest({
      url,
      method: 'GET',
      headers: { 'User-Agent': UA, Referer: SITE_BASE + '/' },
    }));
    if (response.status < 200 || response.status >= 300) throw new Error(`HeavenManga HTTP ${response.status}`);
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
