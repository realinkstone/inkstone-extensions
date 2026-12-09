const SITE = 'https://xtoonhub1.com';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const FEEDS = [
  { id: 'updated', name: 'Latest Updates', sort: 1 },
  { id: 'top-all', name: 'Top All', sort: 2 },
  { id: 'top-month', name: 'Top This Month', sort: 3 },
  { id: 'top-week', name: 'Top This Week', sort: 5 },
  { id: 'chapters', name: 'Most Chapters', sort: 8 },
  { id: 'follows', name: 'Most Followed', sort: 9 },
];

const CATEGORIES = ['action', 'adult', 'adventure', 'bl', 'comedy', 'cooking', 'crime', 'demons', 'drama', 'ecchi', 'fantasy', 'fetish', 'gender-bender', 'gl', 'harem',
  'hentai', 'historical', 'horror', 'isekai', 'josei', 'magic', 'manhwa', 'martial-arts', 'mature', 'medical', 'military', 'monster-girls', 'mystery', 'office-workers',
  'psychological', 'reincarnation', 'revenge', 'romance', 'romane', 'school-life', 'sci-fi', 'seinen', 'shoujo', 'shounen', 'slice-of-life', 'smut', 'sport', 'sports',
  'supernatural', 'thriller', 'tragedy', 'uncensored', 'yaoi', 'yuri'];
const CATEGORY_NAMES = { bl: 'BL', gl: 'GL', 'sci-fi': 'Sci-Fi', 'martial-arts': 'Martial Arts', 'school-life': 'School Life', 'slice-of-life': 'Slice of Life',
  'gender-bender': 'Gender Bender', 'monster-girls': 'Monster Girls', 'office-workers': 'Office Workers', romane: 'Romance' };

const ADULT_LABELS = ['adult', 'hentai', 'smut', 'uncensored'];
const MATURE_LABELS = ['mature', 'ecchi', 'fetish'];

const STATUS = { ongoing: 'ONGOING', completed: 'COMPLETED', hiatus: 'HIATUS', cancelled: 'CANCELLED', canceled: 'CANCELLED' };

function oneLine(text) {
  return String(text === undefined || text === null ? '' : text).replace(/\s+/g, ' ').trim();
}

function categoryName(slug) {
  return CATEGORY_NAMES[slug] || slug.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

function ageOfLabels(labels) {
  const words = (Array.isArray(labels) ? labels : []).map((w) => oneLine(w).toLowerCase());
  if (words.some((w) => ADULT_LABELS.indexOf(w) >= 0)) return 18;
  if (words.some((w) => MATURE_LABELS.indexOf(w) >= 0)) return 16;
  return 0;
}

function absolute(url) {
  const s = oneLine(url);
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  return s.charAt(0) === '/' ? SITE + s : `${SITE}/${s}`;
}

function slugOf(href) {
  const m = /\/comic\/([^/?#"]+)/.exec(String(href || ''));
  return m ? decodeURIComponent(m[1]) : '';
}

function chapterNumber(chapterSlug) {
  const m = /^chapter-(\d+(?:-\d+)?)$/.exec(chapterSlug);
  if (!m) return NaN;
  return parseFloat(m[1].replace('-', '.'));
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.details = new Map();
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    return CATEGORIES.map((slug) => ({ id: slug, label: categoryName(slug) }));
  }

  async page(path) {
    const response = await this.requests.schedule(App.createRequest({ url: SITE + path, method: 'GET', headers: { 'User-Agent': UA, Accept: 'text/html,*/*' } }));
    if (response.status === 404) throw new Error('XToonHub: not found (HTTP 404)');
    if (response.status < 200 || response.status >= 300) throw new Error(`XToonHub: HTTP ${response.status}`);
    return String(response.data || '');
  }

  cardsOf(html) {
    const $ = cheerio.load(html);
    const out = [];
    const seen = new Set();
    $('.item-manga .item').each((_, item) => {
      const link = $(item).find('a.title-manga').first();
      const box = link.attr('data-box');
      const href = link.attr('href') || $(item).find('.image-item a').first().attr('href');
      const slug = slugOf(href);
      if (!slug || seen.has(slug)) return;
      seen.add(slug);
      const title = oneLine(link.text() || $(item).find('.image-item a').first().attr('title'));
      const img = $(item).find('img').first();
      const image = absolute(img.attr('data-original') || img.attr('data-src') || img.attr('src'));
      let labels = null;
      if (box) {
        const para = $(box).find('p').filter((_, p) => oneLine($(p).find('label').text()) === 'Categories:').first();
        if (para.length) labels = oneLine(para.text()).replace(/^Categories:\s*/, '').split(',').map((w) => oneLine(w).toLowerCase().replace(/\s+/g, '-')).filter(Boolean);
      }
      out.push({ slug, title, image, labels });
    });
    return out;
  }

  hasNext(html, page) {
    const $ = cheerio.load(html);
    const exact = new RegExp(`[?&]page=${page + 1}$`);
    return $('a[href]').filter((_, a) => exact.test(String($(a).attr('href')))).length > 0;
  }

  async ratedCards(cards) {
    const out = [];
    for (const c of cards) {
      let labels = c.labels;
      if (!labels) {
        const info = await this.getMangaDetails(c.slug).catch(() => null);
        labels = info ? info.mangaInfo.tags.map((t) => t.toLowerCase().replace(/\s+/g, '-')) : [];
      }
      out.push({ mangaId: c.slug, title: c.title, image: c.image, medium: 'comics', ageRating: ageOfLabels(labels) });
    }
    return out;
  }

  async getSearchResults(request, metadata) {
    const query = oneLine(request && request.title);
    const page = (metadata && Number(metadata.page)) || 1;
    const included = Array.isArray(request && request.includedTags) ? request.includedTags : [];
    const genre = included.map((t) => oneLine(t && typeof t === 'object' ? t.id || t.label : t)).filter(Boolean)[0];
    let path;
    if (query) {
      path = `/search?keyword=${encodeURIComponent(query)}&page=${page}`;
    } else if (genre) {
      path = `/search/${encodeURIComponent(genre)}?page=${page}`;
    } else {
      const feed = FEEDS.find((f) => f.id === ((request && request.feed) || FEEDS[0].id)) || FEEDS[0];
      path = `/search?sort=${feed.sort}&page=${page}`;
    }
    const html = await this.page(path);
    const cards = this.cardsOf(html);
    const results = await this.ratedCards(cards);
    const more = cards.length > 0 && this.hasNext(html, page);
    return { results, metadata: more ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const slug = oneLine(mangaId);
    if (!slug) throw new Error('XToonHub: no title id');
    if (this.details.has(slug)) return this.details.get(slug);
    const html = await this.page(`/comic/${encodeURIComponent(slug)}`);
    const $ = cheerio.load(html);
    const title = oneLine($('h1').first().text());
    if (!title) throw new Error('XToonHub: title not found');
    const labels = [];
    $('li.category a').each((_, a) => {
      const word = (/\/search\/([^/?#"]+)/.exec($(a).attr('href') || '') || [])[1];
      if (word) labels.push(decodeURIComponent(word));
    });
    const author = oneLine($('li.author .detail-info').first().text());
    const statusWord = oneLine($('li.status .label').first().text()).toLowerCase();
    const desc = oneLine($('.detail-summary').first().text());
    const info = {
      title,
      image: absolute($('meta[property="og:image"]').attr('content')),
      desc: desc || undefined,
      status: STATUS[statusWord] || 'UNKNOWN',
      tags: labels.map(categoryName),
      webURL: `${SITE}/comic/${slug}`,
      medium: 'comics',
      ageRating: ageOfLabels(labels),
    };
    if (author) info.author = author;
    const result = { mangaInfo: info };
    this.details.set(slug, result);
    return result;
  }

  async getChapters(mangaId) {
    const slug = oneLine(mangaId);
    const html = await this.page(`/comic/${encodeURIComponent(slug)}`);
    const $ = cheerio.load(html);
    const prefix = `/comic/${slug}/`;
    const seen = new Map();
    $('#list-chapter-dt a[href]').each((_, a) => {
      const href = String($(a).attr('href') || '');
      const i = href.indexOf(prefix);
      if (i < 0) return;
      const chapterSlug = decodeURIComponent(href.slice(i + prefix.length).split(/[?#]/)[0]);
      const number = chapterNumber(chapterSlug);
      if (!chapterSlug || !Number.isFinite(number) || seen.has(chapterSlug)) return;
      const name = oneLine($(a).text()) || `Chapter ${number}`;
      seen.set(chapterSlug, { id: chapterSlug, chapterId: chapterSlug, name, number });
    });
    const chapters = [...seen.values()];
    if (!chapters.length) throw new Error('XToonHub has no chapters for this title yet');
    chapters.sort((a, b) => b.number - a.number);
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const slug = oneLine(mangaId);
    const chapter = oneLine(chapterId);
    if (!/^chapter-\d+(?:-\d+)?$/.test(chapter)) throw new Error('XToonHub: unknown chapter id ' + chapter);
    const html = await this.page(`/comic/${encodeURIComponent(slug)}/${encodeURIComponent(chapter)}`);
    const $ = cheerio.load(html);
    const pages = [];
    const seen = new Set();
    $('.page-chapter img[data-src]').each((_, img) => {
      const src = String($(img).attr('data-src') || '');
      if (!/^https?:\/\//i.test(src) || seen.has(src)) return;
      seen.add(src);
      pages.push(absolute(src));
    });
    if (!pages.length) throw new Error('XToonHub has no pages for this chapter yet');
    return { id: chapter, mangaId: slug, pages };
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
