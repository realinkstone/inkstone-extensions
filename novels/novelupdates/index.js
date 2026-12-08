const SITE = 'https://www.novelupdates.com';
const FINDER = `${SITE}/series-finder/`;
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const CHAPTER_PAGES = 8;

const FEEDS = [
  { id: 'recent', name: 'Latest Updates', sort: 'sdate', order: 'desc' },
  { id: 'popular', name: 'Most Read', sort: 'sread', order: 'desc' },
  { id: 'ranking', name: 'Top Ranked', sort: 'srank', order: 'asc' },
];

const GENRES = [
  [8, 'Action'], [280, 'Adult'], [13, 'Adventure'], [17, 'Comedy'], [9, 'Drama'], [292, 'Ecchi'], [5, 'Fantasy'], [168, 'Gender Bender'],
  [3, 'Harem'], [330, 'Historical'], [343, 'Horror'], [324, 'Josei'], [14, 'Martial Arts'], [4, 'Mature'], [10, 'Mecha'], [245, 'Mystery'],
  [486, 'Psychological'], [15, 'Romance'], [6, 'School Life'], [11, 'Sci-fi'], [18, 'Seinen'], [157, 'Shoujo'], [851, 'Shoujo Ai'], [12, 'Shounen'],
  [1692, 'Shounen Ai'], [7, 'Slice of Life'], [281, 'Smut'], [1357, 'Sports'], [16, 'Supernatural'], [132, 'Tragedy'], [479, 'Wuxia'],
  [480, 'Xianxia'], [3954, 'Xuanhuan'], [560, 'Yaoi'], [922, 'Yuri'],
];

const EXPLICIT_18 = ['adult', 'smut'];
const SUGGESTIVE_16 = ['mature', 'ecchi'];
const BLOCKED_NAME = /(^|[^a-z])(lolicon|shotacon|toddlercon)([^a-z]|$)/i;

function clean(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function absolute(url) {
  const raw = String(url || '').trim();
  if (!raw || raw.startsWith('data:')) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith('//')) return 'https:' + raw;
  return SITE + (raw.startsWith('/') ? '' : '/') + raw;
}

function slugOfHref(href) {
  const m = /\/series\/([^/?#]+)/.exec(String(href || ''));
  return m ? m[1] : '';
}

function ageOf(genres) {
  let age = 0;
  for (const g of genres) {
    const k = clean(g).toLowerCase();
    if (EXPLICIT_18.indexOf(k) >= 0) return 18;
    if (SUGGESTIVE_16.indexOf(k) >= 0) age = 16;
  }
  return age;
}

function dateOf(text) {
  const m = /(\d{1,2})[\/-](\d{1,2})[\/-](\d{2,4})/.exec(String(text || ''));
  if (!m) return undefined;
  let year = parseInt(m[3], 10);
  if (year < 100) year += 2000;
  const t = Date.UTC(year, parseInt(m[1], 10) - 1, parseInt(m[2], 10), 12, 0, 0);
  return Number.isFinite(t) && t > 1e11 ? t : undefined;
}

function chapterNumber(label) {
  const t = String(label || '');
  const m = /(?:^|[^a-z])c(\d+(?:\.\d+)?)/i.exec(t) || /ch(?:apter|\.)?\s*(\d+(?:\.\d+)?)/i.exec(t) || /^\s*(\d+(?:\.\d+)?)\s*$/.exec(t);
  const n = m ? parseFloat(m[1]) : NaN;
  return Number.isFinite(n) ? n : undefined;
}

function statusOf(text) {
  const t = clean(text).toLowerCase();
  if (/hiatus/.test(t)) return 'HIATUS';
  if (/complete/.test(t)) return 'COMPLETED';
  if (/ongoing/.test(t)) return 'ONGOING';
  if (/drop|cancel|abandon/.test(t)) return 'CANCELLED';
  return 'UNKNOWN';
}

function genreIds(tags) {
  const out = [];
  for (const t of tags || []) {
    const raw = String(t && typeof t === 'object' ? (t.id !== undefined && t.id !== '' ? t.id : t.label) : t === undefined || t === null ? '' : t)
      .trim()
      .toLowerCase();
    const hit = GENRES.find((g) => String(g[0]) === raw || g[1].toLowerCase() === raw);
    if (hit && out.indexOf(hit[0]) < 0) out.push(hit[0]);
  }
  return out;
}

function pagerOf($) {
  const box = $('.digg_pagination').first();
  if (!box.length) return null;
  const page = parseInt(clean(box.find('em.current').first().text()), 10);
  let pages = Number.isFinite(page) ? page : 1;
  box.find('a').each((_, a) => {
    const n = parseInt(clean($(a).text()), 10);
    if (Number.isFinite(n) && /^\d+$/.test(clean($(a).text())) && n > pages) pages = n;
  });
  return { page: Number.isFinite(page) ? page : 1, pages };
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 1, requestsPerMinute: 10 } });
    this.cache = new Map();
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    return GENRES.map((g) => ({ id: String(g[0]), label: g[1] }));
  }

  parseList($) {
    const results = [];
    const seen = new Set();
    $('.search_main_box_nu').each((_, el) => {
      const box = $(el);
      const link = box.find('.search_title a').first();
      const slug = slugOfHref(link.attr('href'));
      const title = clean(link.text());
      if (!slug || !title || seen.has(slug)) return;
      seen.add(slug);
      const genres = [];
      box.find('.search_genre a[href*="/genre/"]').each((__, a) => {
        const g = clean($(a).text());
        if (g) genres.push(g);
      });
      const body = box.find('.search_body_nu').first().clone();
      body.find('.search_title, .search_stats, .search_genre, .dots, .morelink').remove();
      const summary = clean(body.text());
      const row = {
        mangaId: slug,
        title,
        image: absolute(box.find('.search_img_nu img').first().attr('src')),
        tags: genres,
        ageRating: ageOf(genres),
        medium: 'novel',
        webURL: `${SITE}/series/${slug}/`,
      };
      if (summary) row.summary = summary;
      results.push(row);
    });
    return { results, pager: pagerOf($) };
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'novel') return { results: [] };
    const query = clean(request && request.title);
    const page = (metadata && metadata.page) || 1;
    const feed = FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0];
    const ids = genreIds(request && request.includedTags);
    const params = ['sf=1'];
    if (query) params.push(`sh=${encodeURIComponent(query)}`);
    if (ids.length) params.push(`gi=${ids.join(',')}`, 'mgi=and');
    const sort = query ? { sort: 'srank', order: 'asc' } : feed;
    params.push(`sort=${sort.sort}`, `order=${sort.order}`);
    if (page > 1) params.push(`pg=${page}`);
    const parsed = this.parseList(cheerio.load(await this.get(`${FINDER}?${params.join('&')}`)));
    if (parsed.pager && parsed.pager.page !== page) return { results: [] };
    const more = parsed.pager ? page < parsed.pager.pages : parsed.results.length >= 25;
    return { results: parsed.results, metadata: more && parsed.results.length ? { page: page + 1 } : undefined };
  }

  async seriesPage(mangaId, page) {
    const slug = String(mangaId || '');
    if (!/^[A-Za-z0-9_-]+$/.test(slug)) throw new Error('NovelUpdates: unknown series id ' + slug);
    const url = `${SITE}/series/${slug}/${page > 1 ? `?pg=${page}` : ''}`;
    const hit = this.cache.get(url);
    if (hit && Date.now() - hit.at < 60000) return cheerio.load(hit.body);
    const body = await this.get(url);
    if (this.cache.size > 20) this.cache.clear();
    this.cache.set(url, { at: Date.now(), body });
    return cheerio.load(body);
  }

  async getMangaDetails(mangaId) {
    const $ = await this.seriesPage(mangaId, 1);
    const title = clean($('.seriestitlenu').first().text());
    if (!title) throw new Error('NovelUpdates: this series was not found');
    const genres = [];
    $('#seriesgenre a').each((_, a) => {
      const g = clean($(a).text());
      if (g && genres.indexOf(g) < 0) genres.push(g);
    });
    const tags = [];
    $('#showtags a').each((_, a) => {
      const g = clean($(a).text());
      if (g && tags.indexOf(g) < 0) tags.push(g);
    });
    if (genres.concat(tags).some((t) => BLOCKED_NAME.test(t))) throw new Error('This title is not available in this source.');
    const names = (sel) => {
      const out = [];
      $(sel + ' a').each((_, a) => {
        const n = clean($(a).text());
        if (n && out.indexOf(n) < 0) out.push(n);
      });
      return out;
    };
    const author = names('#showauthors');
    const artist = names('#showartists').filter((n) => author.indexOf(n) < 0);
    const other = clean($('#editassociated').first().text());
    let desc = clean($('#editdescription').first().text());
    if (!desc) desc = other ? `Other names: ${other}` : title;
    const year = clean($('#edityear').first().text());
    const lang = clean($('#showlang').first().text());
    const type = clean($('#showtype').first().text());
    const image = absolute($('.seriesimg img').first().attr('src') || $('meta[property="og:image"]').attr('content'));
    const info = {
      title,
      image,
      desc,
      status: statusOf($('#editstatus').first().text()),
      tags: genres.concat(tags.slice(0, 40)),
      ageRating: ageOf(genres),
      webURL: `${SITE}/series/${mangaId}/`,
      medium: 'novel',
    };
    const writers = author.concat(artist);
    if (writers.length) info.author = writers.join(', ');
    const publisher = clean($('#showopublisher').first().text());
    if (publisher && !/^n\/a$/i.test(publisher)) info.publisher = publisher;
    if (/^\d{4}$/.test(year)) info.releaseDate = year;
    const extra = [type, lang].filter(Boolean).join(' · ');
    if (extra) info.desc = `${desc}\n\n${extra}${other ? `\nOther names: ${other}` : ''}`;
    return { mangaInfo: info };
  }

  releaseRows($) {
    const rows = [];
    $('#myTable tbody tr').each((_, tr) => {
      const cells = $(tr).children('td');
      if (cells.length < 3) return;
      const when = clean($(cells[0]).text());
      const group = clean($(cells[1]).text());
      const span = $(cells[2]).find('span').first();
      const label = clean(span.attr('title')) || clean($(cells[2]).text());
      if (!label) return;
      rows.push({ when, group, label });
    });
    return rows;
  }

  async getChapters(mangaId) {
    const first = await this.seriesPage(mangaId, 1);
    const pager = pagerOf(first);
    const pages = [this.releaseRows(first)];
    const last = Math.min(pager ? pager.pages : 1, CHAPTER_PAGES);
    for (let p = 2; p <= last; p += 1) {
      const next = await this.seriesPage(mangaId, p);
      const got = pagerOf(next);
      if (got && got.page !== p) break;
      const rows = this.releaseRows(next);
      if (!rows.length) break;
      pages.push(rows);
    }
    const chapters = [];
    const used = new Set();
    for (const rows of pages) {
      for (const r of rows) {
        const base = `${r.group || 'group'}|${r.label}|${r.when}`.replace(/\s+/g, '');
        let id = base;
        let n = 2;
        while (used.has(id)) id = `${base}#${n++}`;
        used.add(id);
        const number = chapterNumber(r.label);
        const row = { id, name: r.label };
        if (number !== undefined) row.number = number;
        if (r.group) row.group = r.group;
        const time = dateOf(r.when);
        if (time !== undefined) row.time = time;
        chapters.push(row);
      }
    }
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const parts = String(chapterId || '').split('|');
    const group = parts[0] && parts[0] !== 'group' ? parts[0] : 'a translation group';
    const label = parts[1] || 'this release';
    const text = [
      'NovelUpdates does not keep the text of any novel.',
      `It only records that ${group} released ${label}.`,
      'The chapter is on that group\'s own website, and NovelUpdates gives no link to it for a visitor who is not signed in, so this source cannot open it.',
      'Use the series page on NovelUpdates to follow the releases, and read the text on the translator\'s site.',
    ].join('\n\n');
    return { id: chapterId, mangaId, pages: [], text };
  }

  async get(url) {
    const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml' } }));
    const body = String(response.data || '');
    if (response.status === 429) throw new Error('NovelUpdates: too many requests (HTTP 429), wait a minute and try again');
    const checked = /<title>\s*Just a moment/i.test(body) || ((response.status === 403 || response.status === 503) && /cf-chl|challenge-platform|cf_chl_opt/i.test(body));
    if (checked) throw { message: "NovelUpdates: Cloudflare's check page came back instead of the site", kind: 'challenge', origin: SITE };
    if (response.status === 404) throw new Error('NovelUpdates: not found (HTTP 404)');
    if (response.status < 200 || response.status >= 300) throw new Error(`NovelUpdates: HTTP ${response.status}`);
    return body;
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
