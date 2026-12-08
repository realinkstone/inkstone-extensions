const CONFIG = {
  "name": "ManhwaGalaxy",
  "origin": "https://manhwagalaxy.com",
  "mangaPath": "manhwa",
  "searchParam": "q",
  "referer": true,
  "imageHeaders": false,
  "genres": "list",
  "genreList": [
    "action=Action",
    "adult=Adult",
    "adventure=Adventure",
    "comedy=Comedy",
    "cooking=Cooking",
    "crime=Crime",
    "demons=Demons",
    "doujinshi=Doujinshi",
    "drama=Drama",
    "ecchi=Ecchi",
    "fantasy=Fantasy",
    "game=Game",
    "gender-bender=Gender Bender",
    "gl=GL",
    "harem=Harem",
    "hentai=Hentai",
    "historical=Historical",
    "horror=Horror",
    "isekai=Isekai",
    "josei=Josei",
    "magic=Magic",
    "manhua=Manhua",
    "manhwa=Manhwa",
    "martial-arts=Martial Arts",
    "mature=Mature",
    "medical=Medical",
    "military=Military",
    "mystery=Mystery",
    "psychological=Psychological",
    "reincarnation=Reincarnation",
    "revenge=Revenge",
    "romance=Romance",
    "rpg=RPG",
    "school-life=School Life",
    "sci-fi=Sci-Fi",
    "seinen=Seinen",
    "shoujo=Shoujo",
    "shounen=Shounen",
    "slice-of-life=Slice of Life",
    "smut=Smut",
    "sports=Sports",
    "superhero=Superhero",
    "supernatural=Supernatural",
    "thriller=Thriller",
    "tragedy=Tragedy",
    "uncensored=Uncensored",
    "webtoon=Webtoon",
    "webtoons=Webtoons",
    "yuri=Yuri"
  ]
};
const SITE_BASE = CONFIG.origin;
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const ADULT_GENRE = /^(adult|hentai|smut|erotica|nsfw|18\+|sexual content|uncensored)$/i;
const SUGGESTIVE_GENRE = /^(mature|ecchi|borderline h)$/i;

function isBlockedGenre(name) {
  const n = String(name || '').trim().toLowerCase();
  return /loli|shota/.test(n) && n !== 'loli' && n !== 'shota';
}

function cleanText(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

function mapStatus(text) {
  const s = String(text || '').toLowerCase();
  if (s.indexOf('ongoing') >= 0) return 'ONGOING';
  if (s.indexOf('completed') >= 0) return 'COMPLETED';
  if (s.indexOf('hiatus') >= 0) return 'HIATUS';
  return 'UNKNOWN';
}

function parseDate(text) {
  const m = /^(?:(\d{1,2})\s+)?([A-Za-z]{3})[a-z]*\.?\s+(\d{2,4})$/.exec(cleanText(text));
  if (!m) return undefined;
  const month = MONTHS[m[2].toLowerCase()];
  if (month === undefined) return undefined;
  const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  return Date.UTC(year, month, m[1] ? Number(m[1]) : 1);
}

function withImageAuth(target) {
  if (CONFIG.imageHeaders) target.headers = { 'User-Agent': UA, Referer: SITE_BASE + '/' };
  else if (CONFIG.referer) target.referer = SITE_BASE + '/';
  return target;
}

function absolute(url) {
  const u = String(url || '').trim();
  if (!u) return '';
  if (/^https?:/i.test(u)) return u;
  if (u.indexOf('//') === 0) return 'https:' + u;
  return SITE_BASE + (u.charAt(0) === '/' ? '' : '/') + u;
}

function slugOf(href) {
  const parts = String(href || '').replace(/^https?:\/\/[^/]+/i, '').split(/[?#]/)[0].split('/').filter(Boolean);
  const at = parts.indexOf(CONFIG.mangaPath);
  return at >= 0 && parts[at + 1] ? decodeURIComponent(parts[at + 1]) : '';
}

function listUrl(segments, page) {
  const path = (page > 1 ? segments.concat(['page', String(page)]) : segments).map(encodeURIComponent).join('/');
  return `${SITE_BASE}/${path}${path ? '/' : ''}`;
}

class Source {
  constructor() {
    this._genres = null;
  }

  getSourceFeeds() {
    const feeds = [{ id: 'latest', name: 'Latest Updates' }];
    if (CONFIG.popularPath || CONFIG.popularHome) feeds.push({ id: 'popular', name: 'Popular' });
    return feeds;
  }

  async getSearchTags() {
    if (CONFIG.genres === 'none') return [];
    if (this._genres) return this._genres;
    if (CONFIG.genres === 'list') {
      this._genres = (CONFIG.genreList || [])
        .map((s) => ({ id: s.slice(0, s.indexOf('=')), label: s.slice(s.indexOf('=') + 1) }))
        .filter((t) => t.id && t.label && !isBlockedGenre(t.label));
      return this._genres;
    }
    try {
      const $ = cheerio.load(await this.requestHTML(SITE_BASE + '/'));
      const seen = new Set();
      const tags = [];
      $('.genre-list a, a.item-nav[href*="/genre/"], a.item-nav-mb[href*="/genre/"]').each((_, el) => {
        const href = $(el).attr('href') || '';
        const m = /\/genre\/([^/?#]+)/.exec(href);
        const label = cleanText($(el).text());
        if (!m || !label || seen.has(m[1]) || isBlockedGenre(label)) return;
        seen.add(m[1]);
        tags.push({ id: m[1], label });
      });
      tags.sort((a, b) => a.label.localeCompare(b.label));
      this._genres = tags;
      return tags;
    } catch (e) {
      console.error(CONFIG.name + ' getSearchTags failed: ' + (e && e.message));
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'comics') return { results: [] };
    const title = cleanText((request && request.title) || '');
    const page = Math.max(1, (metadata && metadata.page) || 1);
    const genre = ((request && request.includedTags) || []).find((t) => t && t.id);
    const feed = (request && request.feed) || 'latest';

    let url;
    if (title) url = `${SITE_BASE}/search/?${encodeURIComponent(CONFIG.searchParam || 's')}=${encodeURIComponent(title)}&page=${page}`;
    else if (genre) url = listUrl(['genre', String(genre.id)], page);
    else if (feed === 'popular' && CONFIG.popularPath) url = listUrl([CONFIG.popularPath], page) + '?order=views';
    else if (feed === 'popular' && CONFIG.popularHome) url = SITE_BASE + '/';
    else url = listUrl([], page);

    let $;
    try {
      $ = cheerio.load(await this.requestHTML(url));
    } catch (e) {
      if (genre && !title && / HTTP 404$/.test(String(e && e.message))) return { results: [], metadata: undefined };
      throw e;
    }
    const results = [];
    const seen = new Set();
    const rows = feed === 'popular' && !title && !genre && CONFIG.popularHome ? $('.item-move') : $('.latest-list .latest-item, .list .list-item');
    rows.each((_, el) => {
      const e = $(el);
      const link = e.find('.latest-right a:has(h3, h4), .item-title a, .name a').first();
      let id = '';
      e.find('a[href]').each((_, a) => {
        const href = $(a).attr('href') || '';
        if (!id) id = slugOf(href) || decodeURIComponent((/[?&]slug=([^&#]+)/.exec(href) || [])[1] || '');
      });
      if (!id || seen.has(id)) return;
      seen.add(id);
      const manga = {
        mangaId: id,
        title: cleanText(link.text()) || id,
        medium: 'comics',
        webURL: `${SITE_BASE}/${CONFIG.mangaPath}/${encodeURIComponent(id)}/`,
      };
      const img = e.find('.latest-left img, .item-img img, img').first();
      const src = absolute(img.attr('data-src') || img.attr('src'));
      if (src) manga.image = src;
      withImageAuth(manga);
      results.push(manga);
    });
    const hasNext = $('#pagination li.next a').length > 0;
    return { results, metadata: hasNext && results.length > 0 && !(feed === 'popular' && !title && !genre && CONFIG.popularHome) ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const url = `${SITE_BASE}/${CONFIG.mangaPath}/${encodeURIComponent(mangaId)}/`;
    const $ = cheerio.load(await this.requestHTML(url));
    const title = cleanText($('h1.main-info-title, .post-title h1, .manga-detail .info h1').first().text());
    if (!title) throw new Error(CONFIG.name + ': title not found');
    const info = (...labels) => {
      let found = null;
      $('.main-info-list li > h5, .post-content_item .summary-heading > h5, .info-item > span.sh').each((_, el) => {
        const label = cleanText($(el).text()).replace(/[:\-\s]+$/, '');
        if (!found && labels.indexOf(label) >= 0) found = $(el).closest('li, .post-content_item, .info-item');
      });
      return found;
    };
    const names = (row) => {
      if (!row) return [];
      const links = row.find('a');
      const out = [];
      (links.length ? links.map((_, a) => cleanText($(a).text())).get() : [cleanText(row.children().not('h5, .summary-heading, .sh').first().text())]).forEach((n) => {
        if (n && out.indexOf(n) < 0) out.push(n);
      });
      return out;
    };
    const tags = names(info('Genres', 'Genre(s)'));
    if (tags.some(isBlockedGenre)) throw new Error(CONFIG.name + ' does not serve this title: it carries a Lolicon or Shotacon style tag');
    const people = names(info('Author(s)', 'Author')).concat(names(info('Artist(s)', 'Artist'))).filter((n, i, a) => a.indexOf(n) === i && !/^(updating|n\/a|unknown)$/i.test(n));
    const statusRow = info('Status');
    const status = mapStatus(statusRow ? statusRow.text() : $('.manga-detail .info p.type').first().text());
    const block = $('.short-desc-content, .dsct, .description-summary').first();
    const paragraphs = [];
    block.find('p, li').each((_, el) => {
      const t = cleanText($(el).text());
      if (t) paragraphs.push(t);
    });
    if (paragraphs.length === 0 && block.length) {
      const t = cleanText(block.text());
      if (t) paragraphs.push(t);
    }
    const alt = cleanText((info('Alternative') || $()).find('p, div').first().text());
    const desc = paragraphs.concat(alt ? ['Alternative names: ' + alt] : []).join('\n\n');
    const cover = $('img.img-cover, .summary_image img, .manga-detail .poster img').first();
    const result = {
      title,
      image: absolute(cover.attr('data-src') || cover.attr('src')) || undefined,
      author: people.join(', ') || undefined,
      desc: desc || undefined,
      status,
      completed: status === 'COMPLETED',
      tags,
      webURL: url,
      medium: 'comics',
    };
    withImageAuth(result);
    if (tags.some((t) => ADULT_GENRE.test(t))) result.ageRating = 18;
    else if (tags.some((t) => SUGGESTIVE_GENRE.test(t))) result.ageRating = 16;
    return { mangaInfo: result };
  }

  async getChapters(mangaId) {
    const $ = cheerio.load(await this.requestHTML(`${SITE_BASE}/${CONFIG.mangaPath}/${encodeURIComponent(mangaId)}/`));
    const rows = [];
    const seen = new Set();
    $('ul.chapter-list li, ul.row-content-chapter li, .list-items li.item').each((_, el) => {
      const li = $(el);
      const a = li.find('a[href]').first();
      const parts = (a.attr('href') || '').replace(/^https?:\/\/[^/]+/i, '').split(/[?#]/)[0].split('/').filter(Boolean);
      const at = parts.indexOf(CONFIG.mangaPath);
      const id = at >= 0 ? parts.slice(at + 2).join('~') : '';
      if (!id || seen.has(id)) return;
      seen.add(id);
      const name = cleanText(li.find('.chapter-name, .item a > span:first-child').first().text()) || id;
      const n = /(\d+(?:\.\d+)?)/.exec(name) || /(\d+(?:[-.]\d+)?)/.exec(id);
      const row = { id, chapterId: id, name, number: n ? parseFloat(n[1].replace('-', '.')) : 0 };
      const time = parseDate(li.find('.ct-update, .chapter-time, .item a > span:nth-child(2)').first().text());
      if (time !== undefined) row.time = time;
      rows.push(row);
    });
    rows.reverse();
    let last = -Infinity;
    return rows.map((r) => {
      let number = r.number;
      if (number <= last) number = Math.round((last + 0.0001) * 10000) / 10000;
      last = number;
      return { ...r, number };
    });
  }

  async getChapterDetails(mangaId, chapterId) {
    const url = `${SITE_BASE}/${CONFIG.mangaPath}/${encodeURIComponent(mangaId)}/${String(chapterId).split('~').map(encodeURIComponent).join('/')}/`;
    const $ = cheerio.load(await this.requestHTML(url));
    const pages = [];
    const seen = new Set();
    $('.reading-content img, .read-content img').each((_, el) => {
      const e = $(el);
      const src = absolute(e.attr('data-src') || e.attr('data-lazy-src') || e.attr('src'));
      if (!src || /^data:/i.test(src) || seen.has(src)) return;
      seen.add(src);
      pages.push(src);
    });
    if (pages.length === 0) throw new Error(CONFIG.name + ' returned no pages for this chapter');
    const details = { id: chapterId, mangaId, pages };
    withImageAuth(details);
    return details;
  }

  async requestHTML(url) {
    const manager = App.createRequestManager(CONFIG.rateLimit ? { rateLimit: CONFIG.rateLimit } : {});
    const request = App.createRequest({ url, method: 'GET', headers: { 'User-Agent': UA } });
    const response = await manager.schedule(request);
    if (response.status < 200 || response.status >= 300) throw new Error(`${CONFIG.name} HTTP ${response.status}`);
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
