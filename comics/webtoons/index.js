const SITE_BASE = 'https://www.webtoons.com';
const MOBILE_BASE = 'https://m.webtoons.com';
const IMAGE_DOMAIN = 'https://webtoon-phinf.pstatic.net';
const IMAGE_REFERER = 'https://www.webtoons.com/';
const LANGUAGES = ['en', 'es'];
const CANVAS_AGE_RATING = 16;

const MOBILE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const DESKTOP_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const GENRES = [
  { code: 'DRAMA', id: 'drama', seo: 'drama', label: 'Drama' },
  { code: 'FANTASY', id: 'fantasy', seo: 'fantasy', label: 'Fantasy' },
  { code: 'COMEDY', id: 'comedy', seo: 'comedy', label: 'Comedy' },
  { code: 'ACTION', id: 'action', seo: 'action', label: 'Action' },
  { code: 'SLICE_OF_LIFE', id: 'slice_of_life', seo: 'slice-of-life', label: 'Slice of life' },
  { code: 'ROMANCE', id: 'romance', seo: 'romance', label: 'Romance' },
  { code: 'SUPER_HERO', id: 'super_hero', seo: 'super-hero', label: 'Superhero' },
  { code: 'SF', id: 'sf', seo: 'sf', label: 'Sci-fi' },
  { code: 'THRILLER', id: 'thriller', seo: 'thriller', label: 'Thriller' },
  { code: 'SUPERNATURAL', id: 'supernatural', seo: 'supernatural', label: 'Supernatural' },
  { code: 'MYSTERY', id: 'mystery', seo: 'mystery', label: 'Mystery' },
  { code: 'SPORTS', id: 'sports', seo: 'sports', label: 'Sports' },
  { code: 'HISTORICAL', id: 'historical', seo: 'historical', label: 'Historical' },
  { code: 'HEARTWARMING', id: 'heartwarming', seo: 'heartwarming', label: 'Heart-warming' },
  { code: 'HORROR', id: 'horror', seo: 'horror', label: 'Horror' },
  { code: 'GRAPHIC_NOVEL', id: 'graphic_novel', seo: 'graphic-novel', label: 'Graphic Novel' },
  { code: 'TIPTOON', id: 'tiptoon', seo: 'tiptoon', label: 'Informative' },
];

const GENRE_CODE_TO_SEO = {};
GENRES.forEach((g) => {
  GENRE_CODE_TO_SEO[g.code] = g.seo;
});

const WEEKDAYS = [
  { id: 'monday', key: 'MONDAY', name: 'Monday' },
  { id: 'tuesday', key: 'TUESDAY', name: 'Tuesday' },
  { id: 'wednesday', key: 'WEDNESDAY', name: 'Wednesday' },
  { id: 'thursday', key: 'THURSDAY', name: 'Thursday' },
  { id: 'friday', key: 'FRIDAY', name: 'Friday' },
  { id: 'saturday', key: 'SATURDAY', name: 'Saturday' },
  { id: 'sunday', key: 'SUNDAY', name: 'Sunday' },
  { id: 'complete', key: 'COMPLETE', name: 'Complete' },
];

function lang() {
  const value = App.getSourceSetting('language');
  return LANGUAGES.includes(value) ? value : 'en';
}

function normalizeWhitespace(str) {
  return (str || '').replace(/\s+/g, ' ').trim();
}

function buildMangaId(genreSeo, titleSlug, titleNo) {
  return `${genreSeo}/${titleSlug}/${titleNo}`;
}

function parseMangaId(mangaId) {
  const parts = (mangaId || '').split('/');
  return { genreSeo: parts[0] || '', titleSlug: parts[1] || '', titleNo: parts[2] || '' };
}

function buildChapterId(episodeNo, episodeSlug) {
  return `${episodeNo}:${episodeSlug}`;
}

function parseChapterId(chapterId) {
  const idx = (chapterId || '').indexOf(':');
  if (idx === -1) return { episodeNo: chapterId, episodeSlug: '' };
  return { episodeNo: chapterId.slice(0, idx), episodeSlug: chapterId.slice(idx + 1) };
}

function parseHrefParts(href) {
  const m = (href || '').match(/\/[a-z-]+\/([a-z0-9-]+)\/([a-z0-9-]+)\/list\?title_no=(\d+)/);
  if (!m) return null;
  return { genreSeo: m[1], titleSlug: m[2], titleNo: m[3] };
}

function absoluteImage(path) {
  if (!path) return '';
  if (/^https?:\/\//.test(path)) return path;
  return `${IMAGE_DOMAIN}${path}?type=q70`;
}

function parseAbbreviatedCount(text) {
  const t = (text || '').trim().replace(/,/g, '');
  const m = t.match(/^([\d.]+)\s*([KMB])?$/i);
  if (!m) return undefined;
  const n = parseFloat(m[1]);
  if (Number.isNaN(n)) return undefined;
  const mult = { K: 1e3, M: 1e6, B: 1e9 }[(m[2] || '').toUpperCase()] || 1;
  return Math.round(n * mult);
}

function mapStatus(text) {
  const s = (text || '').toLowerCase();
  if (s.includes('complet') || s.includes('finaliz')) return 'COMPLETED';
  if (s.includes('hiatus') || s.includes('pausa')) return 'HIATUS';
  return 'ONGOING';
}

function extractAgeRating(text) {
  const m = (text || '').match(/\((\d+)\+\)/);
  return m ? parseInt(m[1], 10) : undefined;
}

function findLabeledDD($, labels) {
  let found = null;
  $('.details_area dt').each((_, dt) => {
    if (found) return;
    if (labels.includes(normalizeWhitespace($(dt).text()))) {
      found = $(dt).next('dd');
    }
  });
  return found;
}

function parseGenreListItem(item) {
  const genreSeo = item.representGenreSeoCode || 'drama';
  const titleSlug = item.titleGroupName || '';
  const titleNo = String(item.titleNo);
  return {
    mangaId: buildMangaId(genreSeo, titleSlug, titleNo),
    title: item.title || '',
    image: absoluteImage(item.posterThumbnail),
    referer: IMAGE_REFERER,
    author: item.twoAuthorNames || undefined,
    summary: item.synopsis || undefined,
    webURL: `${SITE_BASE}/${lang()}/${genreSeo}/${titleSlug}/list?title_no=${titleNo}`,
    medium: 'comics',
  };
}

function parseSearchItem(item, isCanvas) {
  const genreSeo = isCanvas ? 'canvas' : (GENRE_CODE_TO_SEO[item.representGenre] || 'drama');
  const titleSlug = item.titleGroupName || (isCanvas ? '-' : '');
  const titleNo = String(item.titleNo);
  const authors = [item.writingAuthorName, item.pictureAuthorName].filter(Boolean);
  const uniqueAuthors = authors.filter((a, i) => authors.indexOf(a) === i);
  const manga = {
    mangaId: buildMangaId(genreSeo, titleSlug, titleNo),
    title: item.title || '',
    image: absoluteImage(item.thumbnailMobile),
    referer: IMAGE_REFERER,
    author: uniqueAuthors.join(', ') || undefined,
    views: typeof item.readCount === 'number' ? item.readCount : undefined,
    webURL: `${SITE_BASE}/${lang()}/${genreSeo}/${titleSlug || '-'}/list?title_no=${titleNo}`,
    medium: 'comics',
  };
  if (isCanvas) manga.ageRating = CANVAS_AGE_RATING;
  return manga;
}

function parseOriginalsList($, dayKey, markCompleted) {
  const results = [];
  $(`.originals_${dayKey}_list .link._titleItem`).each((_, el) => {
    const $el = $(el);
    const parts = parseHrefParts($el.attr('href'));
    if (!parts) return;

    const title = normalizeWhitespace($el.find('.info_text .title').text());
    const image = ($el.find('img').attr('src') || '').trim();
    if (!title || !image) return;

    const manga = {
      mangaId: buildMangaId(parts.genreSeo, parts.titleSlug, parts.titleNo),
      title,
      image,
      referer: IMAGE_REFERER,
      views: parseAbbreviatedCount($el.find('.info_text .view_count').text()),
      tags: [normalizeWhitespace($el.find('.info_text .genre').text())].filter(Boolean),
      webURL: `${SITE_BASE}/${lang()}/${parts.genreSeo}/${parts.titleSlug}/list?title_no=${parts.titleNo}`,
      medium: 'comics',
    };
    if (markCompleted) manga.completed = true;
    results.push(manga);
  });
  return results;
}

class Source {
  getSourceFeeds() {
    return WEEKDAYS.map((d) => ({ id: d.id, name: d.name }));
  }

  async getSearchTags() {
    return GENRES.map((g) => ({ id: g.id, label: g.label }));
  }

  async getSortOptions() {
    return [
      { id: 'MANA', label: 'Popularity' },
      { id: 'LIKEIT', label: 'Likes' },
      { id: 'UPDATE', label: 'Date' },
    ];
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'comics') {
      return { results: [] };
    }

    const query = (request && request.title) || '';
    const page = (metadata && metadata.page) || 1;

    if (query) {
      const start = (page - 1) * 20 + 1;
      const base = `${MOBILE_BASE}/${lang()}/search/result?keyword=${encodeURIComponent(query)}`;
      const [originals, canvas] = await Promise.all([
        this.requestMobileJSON(`${base}&searchType=WEBTOON&start=${start}`),
        this.requestMobileJSON(`${base}&searchType=CHALLENGE&start=${start}`),
      ]);
      const webtoonResult = (originals && originals.result && originals.result.webtoonResult) || { titleList: [], totalCount: 0 };
      const challengeResult = (canvas && canvas.result && canvas.result.challengeResult) || { titleList: [], totalCount: 0 };
      const webtoonList = webtoonResult.titleList || [];
      const challengeList = challengeResult.titleList || [];
      const results = [
        ...webtoonList.map((item) => parseSearchItem(item, false)),
        ...challengeList.map((item) => parseSearchItem(item, true)),
      ];
      const hasNext =
        start - 1 + webtoonList.length < (webtoonResult.totalCount || 0) ||
        start - 1 + challengeList.length < (challengeResult.totalCount || 0);
      return { results, metadata: hasNext ? { page: page + 1 } : undefined };
    }

    const includedTags = (request && request.includedTags) || [];
    if (includedTags.length > 0 && includedTags[0] && includedTags[0].id) {
      const sortId = ['MANA', 'LIKEIT', 'UPDATE'].includes(request && request.sortId) ? request.sortId : 'MANA';
      const url = `${MOBILE_BASE}/${lang()}/genres/${encodeURIComponent(includedTags[0].id)}/title?sortOrder=${sortId}&page=${page}`;
      const json = await this.requestMobileJSON(url);
      const items = Array.isArray(json) ? json : [];
      const results = items.map(parseGenreListItem);
      const hasNext = items.length >= 12;
      return { results, metadata: hasNext ? { page: page + 1 } : undefined };
    }

    const feedId = (request && request.feed) || 'monday';
    const day = WEEKDAYS.find((d) => d.id === feedId) || WEEKDAYS[0];
    const html = await this.requestMobileHTML(`${MOBILE_BASE}/${lang()}/originals/${day.id}`);
    const $ = cheerio.load(html);
    const results = parseOriginalsList($, day.key, day.id === 'complete');
    return { results };
  }

  async getMangaDetails(mangaId) {
    const { genreSeo, titleSlug, titleNo } = parseMangaId(mangaId);
    const url = `${MOBILE_BASE}/${lang()}/${genreSeo}/${titleSlug || '-'}/list?title_no=${titleNo}`;
    const html = await this.requestMobileHTML(url);
    const $ = cheerio.load(html);

    const scope = $('.detail_info_wrap');
    const title = normalizeWhitespace(scope.find('.info_area .subject').first().text()) || titleSlug;
    const image = (scope.find('.img_area img').first().attr('src') || '').trim();
    const author = normalizeWhitespace(scope.find('.info_area .author').first().text()) || undefined;
    const desc = normalizeWhitespace(scope.find('.summary._summary').first().text());

    const tags = [];
    scope.find('.tag_box .tag').each((_, el) => {
      const t = normalizeWhitespace($(el).text());
      if (t) tags.push(t);
    });

    const statusDD = findLabeledDD($, ['Status', 'Estado']);
    const status = mapStatus(statusDD ? statusDD.text() : '');

    const ratingDD = findLabeledDD($, ['Content Rating']);
    let ageRating = ratingDD ? extractAgeRating(ratingDD.text()) : undefined;
    if (ageRating === undefined && genreSeo === 'canvas') ageRating = CANVAS_AGE_RATING;

    const mangaInfo = {
      title,
      image,
      referer: IMAGE_REFERER,
      author,
      desc,
      status,
      tags,
      webURL: url,
      medium: 'comics',
    };
    if (ageRating !== undefined) mangaInfo.ageRating = ageRating;
    return { mangaInfo };
  }

  async getChapters(mangaId) {
    const { genreSeo, titleNo } = parseMangaId(mangaId);
    const apiKind = genreSeo === 'canvas' ? 'canvas' : 'webtoon';
    const chapters = [];
    let cursor;
    for (let i = 0; i < 20; i++) {
      let url = `${MOBILE_BASE}/api/v1/${apiKind}/${encodeURIComponent(titleNo)}/episodes?pageSize=500&readingLanguageCode=${lang()}`;
      if (cursor !== undefined) url += `&cursor=${encodeURIComponent(cursor)}`;
      const json = await this.requestMobileJSON(url);
      const result = (json && json.result) || {};
      const episodeList = result.episodeList || [];

      episodeList.forEach((ep) => {
        if (!ep.viewerLink) return;
        const hrefParts = ep.viewerLink.split('/').filter(Boolean);
        const episodeSlug = hrefParts[hrefParts.length - 2] || '-';
        const chapterId = buildChapterId(ep.episodeNo, episodeSlug);
        const chapter = {
          id: chapterId,
          chapterId,
          name: ep.episodeTitle || `Ep. ${ep.episodeNo}`,
          number: ep.episodeNo,
        };
        if (typeof ep.exposureDateMillis === 'number') chapter.time = ep.exposureDateMillis;
        chapters.push(chapter);
      });

      const nextCursor = result.nextCursor;
      if (!episodeList.length || !nextCursor) break;
      cursor = nextCursor;
    }
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const { genreSeo, titleSlug, titleNo } = parseMangaId(mangaId);
    const { episodeNo, episodeSlug } = parseChapterId(chapterId);
    const url = `${SITE_BASE}/${lang()}/${genreSeo}/${titleSlug || '-'}/${episodeSlug || '-'}/viewer?title_no=${titleNo}&episode_no=${episodeNo}`;
    const html = await this.requestDesktopHTML(url);
    const $ = cheerio.load(html);

    const pages = [];
    $('#_imageList img._images').each((_, el) => {
      const src = ($(el).attr('data-url') || '').trim();
      if (src) pages.push(src);
    });

    return { id: chapterId, mangaId, pages, referer: IMAGE_REFERER };
  }

  async requestMobileHTML(url) {
    return this.requestRaw(url, MOBILE_UA);
  }

  async requestDesktopHTML(url) {
    return this.requestRaw(url, DESKTOP_UA);
  }

  async requestMobileJSON(url) {
    const text = await this.requestRaw(url, MOBILE_UA);
    return JSON.parse(text);
  }

  async requestRaw(url, userAgent) {
    const manager = App.createRequestManager({});
    const request = App.createRequest({
      url,
      method: 'GET',
      headers: { 'User-Agent': userAgent, Referer: IMAGE_REFERER },
    });
    const response = await manager.schedule(request);
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`HTTP ${response.status}`);
    }
    return response.data;
  }
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      match: (u) => /pstatic\.net\/.*[?&]type=q\d+/.test(u),
      low: (u) => u.replace(/([?&]type=)q\d+/, '$1q50'),
      high: (u) => u.replace(/([?&]type=)q\d+/, '$1q90'),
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
