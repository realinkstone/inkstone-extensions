const WEB_BASE = 'https://tapas.io';
const APP_BASE = 'https://m.tapas.io';
const COSMOS_BASE = 'https://story-api.tapas.io';

const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const PAGE_SIZE = 25;

const WEEKDAYS = [
  { id: 'mon', name: 'Monday', code: 'MON' },
  { id: 'tue', name: 'Tuesday', code: 'TUE' },
  { id: 'wed', name: 'Wednesday', code: 'WED' },
  { id: 'thu', name: 'Thursday', code: 'THU' },
  { id: 'fri', name: 'Friday', code: 'FRI' },
  { id: 'sat', name: 'Saturday', code: 'SAT' },
  { id: 'sun', name: 'Sunday', code: 'SUN' },
];
const WEEKDAY_BY_ID = {};
WEEKDAYS.forEach((d) => {
  WEEKDAY_BY_ID[d.id] = d.code;
});

const SORT_IDS = ['POPULAR', 'NEWEST_EPISODE', 'NEWEST_SERIES'];

const MONTHS_ABBR = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

function qs(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

function normalizeWhitespace(str) {
  return (str || '').replace(/\s+/g, ' ').trim();
}

function parseListDate(text) {
  const m = normalizeWhitespace(text).match(/^([A-Za-z]{3})[a-z]*\s+(\d{1,2}),\s*(\d{4})$/);
  if (!m) return undefined;
  const month = MONTHS_ABBR[m[1].toLowerCase()];
  if (month === undefined) return undefined;
  return Date.UTC(parseInt(m[3], 10), month, parseInt(m[2], 10));
}

function parseDigits(text) {
  const m = (text || '').match(/[\d,]+/);
  if (!m) return undefined;
  const n = parseInt(m[0].replace(/,/g, ''), 10);
  return Number.isNaN(n) ? undefined : n;
}

function coverFromAsset(assetProperty) {
  const asset = assetProperty || {};
  const path =
    (asset.thumbnailImage && asset.thumbnailImage.path) || (asset.bookCoverImage && asset.bookCoverImage.path);
  return path ? `${path}.jpg` : '';
}

function mapIssueStatus(value) {
  const s = (value || '').toUpperCase();
  if (s === 'ON_GOING') return 'ONGOING';
  if (s === 'COMPLETED') return 'COMPLETED';
  if (s === 'HIATUS') return 'HIATUS';
  return 'UNKNOWN';
}

function mapScheduleText(text) {
  const t = (text || '').toLowerCase();
  if (t.includes('completed')) return 'COMPLETED';
  if (t.includes('hiatus')) return 'HIATUS';
  if (t.includes('update')) return 'ONGOING';
  return 'UNKNOWN';
}

function toPartialManga(item) {
  const tags = (item.genreList || []).map((g) => g.value).filter(Boolean);
  const authorList = (item.authorList || []).filter(Boolean);
  const manga = {
    mangaId: String(item.seriesId),
    title: (item.title || '').trim(),
    image: coverFromAsset(item.assetProperty),
    webURL: `${WEB_BASE}/series/${item.seriesId}`,
    medium: 'comics',
  };
  if (authorList.length) manga.author = authorList.join(', ');
  if (item.description) manga.summary = item.description;
  if (tags.length) manga.tags = tags;
  if (item.publisher) manga.publisher = item.publisher;
  if (item.serviceProperty && typeof item.serviceProperty.viewCount === 'number') {
    manga.views = item.serviceProperty.viewCount;
  }
  if (mapIssueStatus(item.issueStatus) === 'COMPLETED') manga.completed = true;
  return manga;
}

function extractLandingItems(data, isDayGrouped) {
  if (!isDayGrouped) return (data && data.items) || [];
  const groups = (data && data.items) || [];
  const items = [];
  groups.forEach((g) => {
    (g.items || []).forEach((it) => items.push(it));
  });
  return items;
}

class Source {
  getSourceFeeds() {
    return [
      ...WEEKDAYS.map((d) => ({ id: d.id, name: d.name })),
      { id: 'popular', name: 'Popular' },
      { id: 'new', name: 'New' },
      { id: 'completed', name: 'Completed' },
      { id: 'all', name: 'All Genres' },
    ];
  }

  async getSearchTags() {
    try {
      const json = await this.requestCosmosJSON(
        `/cosmos/api/v1/landing/genre?${qs({ category_type: 'COMIC', subtab_id: 17, page: 0, size: 1 })}`,
      );
      const list = (json.data && json.data.genreList) || [];
      return list
        .filter((g) => g.key)
        .map((g) => ({ id: g.key, label: g.value }));
    } catch (e) {
      console.error('Tapas getSearchTags failed: ' + (e && e.message));
      return [];
    }
  }

  async getSortOptions() {
    return [
      { id: 'POPULAR', label: 'Popular' },
      { id: 'NEWEST_EPISODE', label: 'Newest episode' },
      { id: 'NEWEST_SERIES', label: 'Newest series' },
    ];
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'comics') {
      return { results: [] };
    }

    const query = ((request && request.title) || '').trim();

    if (query) {
      if (metadata) return { results: [] };
      const html = await this.requestHTML(
        `${APP_BASE}/search?${qs({ q: query, t: 'COMICS' })}`,
      );
      const $ = cheerio.load(html);
      const results = [];
      $('li.v-link').each((_, el) => {
        const card = $(el);
        const mangaId = (card.attr('data-series-id') || '').trim();
        const title = normalizeWhitespace(card.find('.desc-wrap .title').first().text());
        if (!mangaId || !title) return;
        const image = (card.find('img.thumb').first().attr('src') || '').trim();
        const author = normalizeWhitespace(card.find('.desc-wrap .sub-title a').first().text());
        const href = (card.attr('data-href') || '').trim();
        const manga = { mangaId, title, image, medium: 'comics' };
        if (author) manga.author = author;
        if (href) manga.webURL = `${WEB_BASE}${href}`;
        results.push(manga);
      });
      return { results };
    }

    const page = (metadata && metadata.page) || 0;
    const includedTags = (request && request.includedTags) || [];
    const genreTag = includedTags[0] && includedTags[0].id;
    const sortId = SORT_IDS.includes(request && request.sortId) ? request.sortId : undefined;
    const feedId = (request && request.feed) || 'popular';

    let json;
    let dayGrouped = false;
    if (genreTag) {
      json = await this.requestCosmosJSON(
        `/cosmos/api/v1/landing/genre?${qs({
          category_type: 'COMIC',
          genre_type: genreTag,
          subtab_id: 17,
          sort_option: sortId,
          page,
          size: PAGE_SIZE,
        })}`,
      );
    } else if (WEEKDAY_BY_ID[feedId]) {
      json = await this.requestCosmosJSON(
        `/cosmos/api/v1/landing/daily?${qs({
          category_type: 'COMIC',
          daily_type: WEEKDAY_BY_ID[feedId],
          subtab_id: 7,
          page,
          size: PAGE_SIZE,
        })}`,
      );
    } else if (feedId === 'new') {
      dayGrouped = true;
      json = await this.requestCosmosJSON(
        `/cosmos/api/v1/landing/new?${qs({ category_type: 'COMIC', subtab_id: 4, page, size: PAGE_SIZE })}`,
      );
    } else if (feedId === 'completed') {
      json = await this.requestCosmosJSON(
        `/cosmos/api/v1/landing/completed?${qs({
          category_type: 'COMIC',
          subtab_id: 6,
          sort_option: sortId,
          page,
          size: PAGE_SIZE,
        })}`,
      );
    } else if (feedId === 'all') {
      json = await this.requestCosmosJSON(
        `/cosmos/api/v1/landing/genre?${qs({
          category_type: 'COMIC',
          subtab_id: 17,
          sort_option: sortId,
          page,
          size: PAGE_SIZE,
        })}`,
      );
    } else {
      json = await this.requestCosmosJSON(
        `/cosmos/api/v1/landing/ranking?${qs({ category_type: 'COMIC', subtab_id: 3, page, size: PAGE_SIZE })}`,
      );
    }

    const items = extractLandingItems(json.data, dayGrouped);
    const results = items.filter((it) => it && it.seriesId != null).map(toPartialManga);
    const pagination = json.meta && json.meta.pagination;
    const hasNext = pagination ? pagination.last === false : false;
    return { results, metadata: hasNext ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const url = `${APP_BASE}/series/${encodeURIComponent(mangaId)}/info`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);

    const title = normalizeWhitespace($('.title-wrapper a.title').first().text()) || String(mangaId);
    const image = ($('.thumb-wrapper .thumb.js-thumbnail img').first().attr('src') || '').trim();

    const authors = [];
    $('.creator-item .creator-info__top .name').each((_, el) => {
      const name = normalizeWhitespace($(el).text());
      if (name) authors.push(name);
    });

    const desc = normalizeWhitespace($('.description.js-series-description .description__body').first().text());

    const tags = [];
    $('.detail-row__body--genre .genre-btn').each((_, el) => {
      const t = normalizeWhitespace($(el).text());
      if (t) tags.push(t);
    });

    const scheduleText = normalizeWhitespace($('.schedule .schedule-label').first().text());
    const status = mapScheduleText(scheduleText);

    const viewsText = $('.stats .stats__row').first().attr('data-title') || '';
    const views = parseDigits(viewsText);

    const mangaInfo = {
      title,
      image,
      desc,
      status,
      tags,
      webURL: url,
      medium: 'comics',
    };
    if (authors.length) mangaInfo.author = authors.join(', ');
    if (views !== undefined) mangaInfo.views = views;
    if (status === 'COMPLETED') mangaInfo.completed = true;
    return { mangaInfo };
  }

  async getChapters(mangaId) {
    const chapters = [];
    const fetchPage = async (page) => {
      const url = `${APP_BASE}/series/${encodeURIComponent(mangaId)}/episodes?${qs({
        page,
        sort: 'OLDEST',
        large: true,
      })}`;
      const text = await this.requestHTML(url);
      const json = JSON.parse(text);
      if (!json || json.code !== 200 || !json.data) {
        throw new Error(
          `Tapas: episodes page ${page} of ${mangaId} returned an unreadable envelope ` +
            `(code ${json && json.code}); refusing to return a partial chapter list`
        );
      }
      return json;
    };

    const jsons = [await fetchPage(1)];
    const first = jsons[0].data.pagination || {};
    const perPage = Number(first.limit) || Number(first.max_limit) || 0;
    const total = Number(first.total) || 0;
    if (first.has_next && perPage > 0 && total > perPage) {
      const lastPage = Math.min(Math.ceil(total / perPage), 200);
      const byPage = {};
      let next = 2;
      let failure = null;
      const lane = async () => {
        while (next <= lastPage && !failure) {
          const page = next;
          next += 1;
          try {
            byPage[page] = await fetchPage(page);
          } catch (e) {
            failure = failure || e;
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(6, lastPage - 1) }, lane));
      if (failure) throw failure;
      for (let page = 2; page <= lastPage; page++) jsons.push(byPage[page]);
    } else {
      for (let page = 2; page <= 200 && jsons[jsons.length - 1].data.pagination && jsons[jsons.length - 1].data.pagination.has_next; page++) {
        jsons.push(await fetchPage(page));
      }
    }

    for (const json of jsons) {
      const $ = cheerio.load(json.data.body || '');
      $('a.episode-item').each((_, el) => {
        const a = $(el);
        const id = (a.attr('data-id') || '').trim();
        if (!id) return;
        const numberRaw = a.attr('data-scene-number');
        const number = numberRaw !== undefined ? parseFloat(numberRaw) : chapters.length + 1;
        const classAttr = a.attr('class') || '';
        const locked = classAttr.split(/\s+/).includes('js-have-to-sign');
        const titleText = normalizeWhitespace(a.find('.info .title .title__body').first().text());
        const baseName = titleText || `Episode ${Number.isNaN(number) ? '' : number}`;
        const dateText = normalizeWhitespace(a.find('.info .additional span').first().text());
        const time = parseListDate(dateText);

        const chapter = {
          id,
          chapterId: id,
          name: locked ? `${baseName} (Locked, WUF)` : baseName,
          number: Number.isNaN(number) ? chapters.length + 1 : number,
        };
        if (time !== undefined) chapter.time = time;
        chapters.push(chapter);
      });
    }
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const url = `${APP_BASE}/episode/${encodeURIComponent(chapterId)}`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);

    const pages = [];
    $('.viewer__body img.content__img').each((_, el) => {
      const src = ($(el).attr('data-src') || '').trim();
      if (src && !src.startsWith('data:')) pages.push(src);
    });

    return { id: chapterId, mangaId, pages };
  }

  async requestCosmosJSON(path) {
    const text = await this.requestRaw(`${COSMOS_BASE}${path}`);
    return JSON.parse(text);
  }

  async requestHTML(url) {
    return this.requestRaw(url);
  }

  async requestRaw(url) {
    const manager = App.createRequestManager({});
    const request = App.createRequest({
      url,
      method: 'GET',
      headers: { 'User-Agent': UA },
    });
    const response = await manager.schedule(request);
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`HTTP ${response.status}`);
    }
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
