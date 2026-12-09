function repairText(text) {
  const value = String(text === undefined || text === null ? '' : text);
  if (!/[\u00c2-\u00f4][\u0080-\u00bf]/.test(value)) return value;
  try {
    return decodeURIComponent(escape(value));
  } catch (e) {
    return value;
  }
}

const SITE = 'https://kuramanga.com';
const PAGE_ROWS = 21;
const JSON_ROWS = 18;

const FEEDS = [
  { id: 'latest', name: 'Latest Updates' },
  { id: 'popular', name: 'Popular Today' },
  { id: 'new', name: 'New Releases' },
  { id: 'az', name: 'A to Z' },
];

const GENRES_18 = ['adult', 'smut', 'hentai', 'erotica', 'explicit sex', 'hardcore', 'borderline h', 'uncensored', 'bdsm', 'threesome', 'incest'];
const GENRES_16 = ['mature', 'ecchi'];
const INDEX_18 = ['Smut', 'Explicit Sex', 'Borderline H', 'Uncensored', 'Hentai', 'Erotica', 'Hardcore'];
const INDEX_16 = ['Mature', 'Ecchi'];

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

function oneLine(text) {
  return String(text === undefined || text === null ? '' : text)
    .replace(/\s+/g, ' ')
    .trim();
}

function ageOfGenres(genres) {
  const names = (genres || []).map((g) => oneLine(g).toLowerCase());
  if (names.some((g) => GENRES_18.indexOf(g) >= 0)) return 18;
  if (names.some((g) => GENRES_16.indexOf(g) >= 0)) return 16;
  return 0;
}

function slugOf(href) {
  const m = String(href || '').match(/^(?:https?:\/\/[^/]+)?\/([^/?#]+)\/?(?:[?#].*)?$/);
  if (!m) return '';
  try {
    return decodeURIComponent(m[1]);
  } catch (e) {
    return m[1];
  }
}

function coverOf(src) {
  const url = String(src || '').trim();
  if (!/^https:\/\//.test(url)) return '';
  return url.replace(/class=thumbq75/, 'class=cardq75');
}

function parseDate(text) {
  const m = String(text || '').match(/([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),\s*(\d{4})/);
  if (!m) return undefined;
  const month = MONTHS[m[1].toLowerCase()];
  if (month === undefined) return undefined;
  return Date.UTC(Number(m[3]), month, Number(m[2]));
}

function statusOf(text) {
  const key = oneLine(text).toLowerCase().replace(/[\s-]+/g, '_');
  if (key === 'ongoing') return 'ONGOING';
  if (key === 'completed') return 'COMPLETED';
  if (key === 'hiatus' || key === 'on_hold') return 'HIATUS';
  if (key === 'canceled' || key === 'cancelled') return 'CANCELLED';
  return 'UNKNOWN';
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.pages = new Map();
    this.home = null;
    this.tags = null;
    this.hard = null;
    this.hardAt = 0;
    this.hardLoading = null;
    this.soft = null;
    this.softAt = 0;
    this.softLoading = null;
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async get(url, headers) {
    let last = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      const target = attempt === 0 ? url : url + (url.indexOf('?') >= 0 ? '&' : '?') + 'r=1';
      try {
        const response = await this.requests.schedule(App.createRequest({ url: target, method: 'GET', headers: headers || {} }));
        if (response.status >= 502 && response.status <= 504 && attempt === 0) {
          last = new Error(`KuraManga: HTTP ${response.status}`);
          continue;
        }
        return response;
      } catch (e) {
        if (e && (e.kind === 'challenge' || e.kind === 'blocked')) throw e;
        last = e;
      }
    }
    throw last || new Error('KuraManga: request failed');
  }

  async html(path) {
    const response = await this.get(`${SITE}${path}`);
    if (response.status === 404) {
      const error = new Error('KuraManga: not found (HTTP 404)');
      error.notFound = true;
      throw error;
    }
    if (response.status < 200 || response.status >= 300) throw new Error(`KuraManga: HTTP ${response.status}`);
    return repairText(response.data);
  }

  async list(query) {
    const response = await this.get(`${SITE}/search?ajax=1&${query}`, { 'X-Requested-With': 'XMLHttpRequest' });
    if (response.status < 200 || response.status >= 300) throw new Error(`KuraManga: HTTP ${response.status}`);
    let body;
    try {
      body = JSON.parse(repairText(response.data));
    } catch (e) {
      throw new Error('KuraManga answered something that is not JSON');
    }
    if (!body || body.error || !Array.isArray(body.data)) throw new Error('KuraManga search failed');
    return { rows: body.data, total: Number(body.total) || 0 };
  }

  async genreSet(name) {
    const set = new Set();
    const first = await this.list(`adult=0&genre=${encodeURIComponent(name)}&page=1`);
    for (const row of first.rows) if (row && row.normalized_title) set.add(String(row.normalized_title));
    const pages = Math.min(6, Math.ceil(first.total / JSON_ROWS));
    const rest = [];
    for (let page = 2; page <= pages; page++) rest.push(this.list(`adult=0&genre=${encodeURIComponent(name)}&page=${page}`));
    for (const more of await Promise.all(rest)) for (const row of more.rows) if (row && row.normalized_title) set.add(String(row.normalized_title));
    return set;
  }

  async unionOf(names) {
    try {
      const sets = await Promise.all(names.map((n) => this.genreSet(n)));
      const all = new Set();
      sets.forEach((set) => set.forEach((slug) => all.add(slug)));
      return all;
    } catch (e) {
      console.error('KuraManga rating index failed: ' + (e && e.message));
      return null;
    }
  }

  async ratingIndex() {
    const fresh = (at) => at && Date.now() - at < 1800000;
    if (!fresh(this.hardAt)) {
      if (!this.hardLoading) {
        this.hardLoading = this.unionOf(INDEX_18).then((set) => {
          this.hardLoading = null;
          if (set) {
            this.hard = set;
            this.hardAt = Date.now();
          }
        });
      }
      await this.hardLoading;
    }
    if (!fresh(this.softAt) && !this.softLoading) {
      this.softLoading = this.unionOf(INDEX_16).then((set) => {
        this.softLoading = null;
        if (set) {
          this.soft = set;
          this.softAt = Date.now();
        }
      });
    }
    if (this.softLoading) await Promise.race([this.softLoading, new Promise((resolve) => setTimeout(resolve, 2500))]);
    return { hard: this.hard || new Set(), hardOk: fresh(this.hardAt), soft: this.soft || new Set() };
  }

  rateCard(slug, flagged, genres, index) {
    if (flagged) return 18;
    const fromGenres = ageOfGenres(genres);
    if (fromGenres > 0) return fromGenres;
    if (index.hard.has(slug)) return 18;
    if (index.soft.has(slug)) return 16;
    return index.hardOk ? 0 : undefined;
  }

  async getSearchTags() {
    if (!this.tags) {
      const $ = cheerio.load(await this.html('/search'));
      const names = [];
      $('#genresDropdown a').each((i, a) => {
        const name = oneLine($(a).text());
        if (name && names.indexOf(name) < 0) names.push(name);
      });
      if (!names.length) throw new Error('KuraManga: the genre list was not found on the search page');
      this.tags = names.map((n) => ({ id: n, label: n }));
    }
    return this.tags;
  }

  jsonCard(row) {
    const slug = oneLine(row && row.normalized_title);
    const title = oneLine(row && row.title);
    if (!slug || !title) return null;
    const genres = Array.isArray(row.genres) ? row.genres.map((g) => oneLine(g)).filter(Boolean) : [];
    const card = { mangaId: slug, title, image: coverOf(row.thumb), referer: SITE + '/', tags: genres, medium: 'comics' };
    const summary = oneLine(row.summary);
    if (summary) card.summary = summary;
    card.ageRating = row.is_adult ? 18 : ageOfGenres(genres);
    return card;
  }

  async homeHtml() {
    if (this.home && Date.now() - this.home.at < 60000) return this.home.promise;
    const promise = this.html('/');
    this.home = { at: Date.now(), promise };
    promise.catch(() => {
      if (this.home && this.home.promise === promise) this.home = null;
    });
    return promise;
  }

  async getSearchResults(request, metadata) {
    const query = oneLine(request && request.title);
    const included = Array.isArray(request && request.includedTags) ? request.includedTags : [];
    const genres = included.map((t) => oneLine(t && typeof t === 'object' ? t.id || t.label : t)).filter(Boolean);
    const page = Math.max(1, Number(metadata && metadata.page) || 1);
    const feed = String((request && request.feed) || FEEDS[0].id);

    if (query || genres.length || feed === 'az') {
      let q = `page=${page}`;
      if (query) q += `&name=${encodeURIComponent(query)}`;
      if (genres.length) q += `&genre=${encodeURIComponent(genres.join(','))}`;
      const { rows, total } = await this.list(q);
      const results = [];
      const seen = new Set();
      for (const row of rows) {
        const card = this.jsonCard(row);
        if (card && !seen.has(card.mangaId)) {
          seen.add(card.mangaId);
          results.push(card);
        }
      }
      return { results, metadata: results.length && page * JSON_ROWS < total ? { page: page + 1 } : undefined };
    }

    if (feed === 'popular' || feed === 'new') {
      if (page > 1) return { results: [], metadata: undefined };
      const [html, index] = await Promise.all([this.homeHtml(), this.ratingIndex().catch(() => ({ hard: new Set(), hardOk: false, soft: new Set() }))]);
      const $ = cheerio.load(html);
      const wanted = feed === 'popular' ? 'popular today' : 'new releases';
      const results = [];
      const seen = new Set();
      $('section').each((i, section) => {
        if (oneLine($(section).find('h2.section-title').first().text()).toLowerCase() !== wanted) return;
        $(section)
          .find('.glide__slide a.sp-card')
          .each((j, a) => {
            const card = $(a);
            const slug = slugOf(card.attr('href'));
            const title = oneLine(card.find('.sp-cap h3').first().text());
            if (!slug || !title || seen.has(slug)) return;
            seen.add(slug);
            const tags = card
              .find('.sp-ov-tags span')
              .map((k, s) => oneLine($(s).text()))
              .get()
              .filter(Boolean);
            const flagged = card.hasClass('is-adult') || card.find('.sp-b-adult').length > 0;
            const item = { mangaId: slug, title, image: coverOf(card.find('img').first().attr('src')), referer: SITE + '/', tags, medium: 'comics' };
            const summary = oneLine(card.find('.sp-ov-sum').first().text());
            if (summary && !/^No summary available/i.test(summary)) item.summary = summary;
            const age = this.rateCard(slug, flagged, tags, index);
            if (age !== undefined) item.ageRating = age;
            results.push(item);
          });
      });
      if (!results.length) throw new Error('KuraManga: the home page sliders were not found');
      return { results, metadata: undefined };
    }

    let html;
    try {
      html = await this.html(page > 1 ? `/?page=${page}` : '/');
    } catch (e) {
      if (e && e.notFound && page > 1) return { results: [], metadata: undefined };
      throw e;
    }
    const index = await this.ratingIndex().catch(() => ({ hard: new Set(), hardOk: false, soft: new Set() }));
    const $ = cheerio.load(html);
    const results = [];
    const seen = new Set();
    $('.update-list .update-row')
      .not('.lu-reserve')
      .each((i, row) => {
        const r = $(row);
        const link = r.find('a.update-series-link').first();
        const slug = slugOf(link.attr('href'));
        const title = oneLine(link.text());
        if (!slug || !title || seen.has(slug)) return;
        seen.add(slug);
        const item = { mangaId: slug, title, image: coverOf(r.find('.update-thumb img').first().attr('src')), referer: SITE + '/', medium: 'comics' };
        const age = this.rateCard(slug, r.hasClass('is-adult'), [], index);
        if (age !== undefined) item.ageRating = age;
        results.push(item);
      });
    if (!results.length && page === 1) throw new Error('KuraManga: the Latest Updates list was not found on the home page');
    return { results, metadata: results.length >= PAGE_ROWS ? { page: page + 1 } : undefined };
  }

  titlePage(slug) {
    const key = String(slug);
    const kept = this.pages.get(key);
    if (kept && Date.now() - kept.at < 180000) return kept.promise;
    const promise = this.html(`/${encodeURIComponent(key)}`);
    this.pages.set(key, { at: Date.now(), promise });
    promise.catch(() => {
      const now = this.pages.get(key);
      if (now && now.promise === promise) this.pages.delete(key);
    });
    return promise;
  }

  async getMangaDetails(mangaId) {
    const $ = cheerio.load(await this.titlePage(mangaId));
    const title = oneLine($('h1.manga-title').first().text());
    if (!title) throw new Error('KuraManga: title not found');
    const genres = $('.genre-list a')
      .map((i, a) => oneLine($(a).text()))
      .get()
      .filter(Boolean);
    const info = {
      title,
      image: coverOf($('.cover-image').first().attr('src')),
      referer: SITE + '/',
      status: statusOf($('.mp-status').first().text()),
      tags: genres,
      webURL: `${SITE}/${encodeURIComponent(mangaId)}`,
      medium: 'comics',
    };
    const desc = oneLine($('.summary-inner').first().text());
    if (desc) info.desc = desc;
    info.ageRating = $('.adult-badge').length > 0 ? 18 : ageOfGenres(genres);
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const $ = cheerio.load(await this.titlePage(mangaId));
    const rows = [];
    const seen = new Set();
    $('#chapterList .chapter-item').each((i, el) => {
      const link = $(el).find('a').first();
      const id = String(link.attr('href') || '').split(/[?#]/)[0].split('/').filter(Boolean).pop() || '';
      if (!/^chapter-/.test(id) || seen.has(id)) return;
      seen.add(id);
      const name = oneLine(link.text()) || id.replace(/^chapter-/, 'Chapter ').replace('-', '.');
      const n = name.match(/(\d+(?:\.\d+)?)/);
      const fromId = id.match(/^chapter-(\d+)(?:-(\d+))?$/);
      const row = { id, chapterId: id, name };
      if (n) row.number = parseFloat(n[1]);
      else if (fromId) row.number = parseFloat(fromId[1] + (fromId[2] ? '.' + fromId[2] : ''));
      const time = parseDate($(el).find('time').first().text());
      if (time !== undefined) row.time = time;
      rows.push(row);
    });
    const declared = oneLine($('.mp-panel-sub').first().text()).match(/(\d+)\s+chapters?/i);
    if (declared && rows.length < Number(declared[1])) throw new Error(`KuraManga: read ${rows.length} of ${declared[1]} chapters`);
    return rows;
  }

  async getChapterDetails(mangaId, chapterId) {
    const $ = cheerio.load(await this.html(`/${encodeURIComponent(mangaId)}/${encodeURIComponent(chapterId)}`));
    const pages = [];
    $('.chapter-images img').each((i, img) => {
      const url = oneLine($(img).attr('src') || $(img).attr('data-src'));
      if (/^https?:\/\//.test(url) && pages.indexOf(url) < 0) pages.push(url);
    });
    if (!pages.length) throw new Error('KuraManga has no pages for this chapter');
    return { id: chapterId, mangaId, pages, referer: SITE + '/' };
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
