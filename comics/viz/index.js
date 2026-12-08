const SITE_BASE = 'https://www.viz.com';
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const API_REFERER = `${SITE_BASE}/`;

const DEVICE_ID = 1;

const PAGE_INDEX_MAX = 99;
const PAGE_INDICES = Array.from({ length: PAGE_INDEX_MAX + 1 }, (_, i) => i).join(',');

const FEEDS = [
  { id: 'free-chapters', name: 'Latest Free Chapters', path: '/manga-books/shonenjump/section/free-chapters' },
  { id: 'trending-manga', name: "What's Hot This Week", path: '/manga-books/shonenjump/section/trending-manga' },
  { id: 'new-manga', name: 'New Series', path: '/manga-books/shonenjump/section/new-manga' },
  { id: 'fan-favorites', name: 'Fan Favorites', path: '/manga-books/shonenjump/section/fan-favorites' },
  { id: 'latest-manga', name: 'Latest Vault Chapters', path: '/manga-books/shonenjump/section/latest-manga' },
  { id: 'naruto-boruto', name: 'Naruto & Boruto', path: '/manga-books/shonenjump/section/naruto-boruto' },
  { id: 'dragon-ball', name: 'Dragon Ball', path: '/manga-books/shonenjump/section/dragon-ball' },
  { id: 'anime-manga', name: 'Anime Tie-Ins', path: '/manga-books/shonenjump/section/anime-manga' },
];

const MONTHS = {
  january: 0,
  february: 1,
  march: 2,
  april: 3,
  may: 4,
  june: 5,
  july: 6,
  august: 7,
  september: 8,
  october: 9,
  november: 10,
  december: 11,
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

function parseDateMs(text) {
  const m = (text || '').match(/([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})/);
  if (!m) return undefined;
  const month = MONTHS[m[1].toLowerCase()];
  if (month === undefined) return undefined;
  return Date.UTC(parseInt(m[3], 10), month, parseInt(m[2], 10));
}

function extractSeriesSlug(href) {
  const m = (href || '').match(/\/shonenjump\/chapters\/([^/?#]+)/);
  return m ? m[1] : '';
}

function parseSeriesTile($, wrapper) {
  const $wrapper = $(wrapper);
  const titleLink = $wrapper.find('a[href*="/shonenjump/chapters/"]').first();
  const href = titleLink.attr('href') || '';
  const slug = extractSeriesSlug(href);
  if (!slug) return null;

  const img = titleLink.find('img').first();
  const image = (img.attr('data-original') || img.attr('src') || '').trim();

  const titleDiv = titleLink.children('div').last();
  const title =
    normalizeWhitespace(titleDiv.text()) || normalizeWhitespace(titleLink.attr('rel') || '') || slug;

  const manga = {
    mangaId: slug,
    title,
    image,
    webURL: `${SITE_BASE}/shonenjump/chapters/${slug}`,
    medium: 'comics',
    publisher: 'VIZ Media',
  };

  const latestLink = $wrapper.find('a.o_inner-link').first();
  if (latestLink.length) {
    const latestText = normalizeWhitespace(latestLink.find('span').first().text());
    const m = latestText.match(/Chapter\s+([\d.]+)/i);
    if (m) manga.chapters = parseFloat(m[1]);
  }

  return manga;
}

function parseSeriesTiles($) {
  const results = [];
  $('.p-cs-tile').each((_, el) => {
    const manga = parseSeriesTile($, el);
    if (manga) results.push(manga);
  });
  return results;
}

function seriesKey(slug) {
  return String(slug || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}

class Source {
  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    if (this.genreTags && this.genreTags.length) return this.genreTags;
    const $ = cheerio.load(await this.requestHTML(`${SITE_BASE}/manga-books/genres`));
    const tags = [];
    const seen = new Set();
    $('a[href]').each((_, el) => {
      const a = $(el);
      const label = normalizeWhitespace(a.find('h4').first().text());
      const m = (a.attr('href') || '').match(/^\/([a-z0-9-]+)$/);
      if (!label || !m || seen.has(m[1])) return;
      seen.add(m[1]);
      tags.push({ id: m[1], label });
    });
    this.genreTags = tags;
    return tags;
  }

  async genreSeriesKeys(genreId) {
    this.genreKeys = this.genreKeys || {};
    if (this.genreKeys[genreId]) return this.genreKeys[genreId];
    const page = await this.requestHTML(`${SITE_BASE}/${genreId}`);
    let sectionId = '';
    const sections = /<h3[^>]*section_title[^>]*>([\s\S]*?)<\/h3>[\s\S]*?\/section\/(\d+)\/more"/g;
    let m;
    while ((m = sections.exec(page)) !== null) {
      if (!sectionId) sectionId = m[2];
      if (/manga/i.test(m[1])) {
        sectionId = m[2];
        break;
      }
    }
    if (!sectionId) {
      const any = page.match(/\/section\/(\d+)\/more"/);
      sectionId = any ? any[1] : '';
    }
    const keys = new Set();
    if (sectionId) {
      const $ = cheerio.load(await this.requestHTML(`${SITE_BASE}/manga-books/${genreId}/section/${sectionId}/more`));
      $('a[href^="/manga-books/"]').each((_, el) => {
        const sm = ($(el).attr('href') || '').match(/^\/manga-books\/([^/]+)\/section\//);
        if (sm) keys.add(seriesKey(sm[1]));
      });
    }
    this.genreKeys[genreId] = keys;
    return keys;
  }

  async chosenGenreKeys(tagIds) {
    const genres = await this.getSearchTags();
    let common = null;
    for (const id of tagIds) {
      if (!genres.some((g) => g.id === id)) return null;
      const keys = await this.genreSeriesKeys(id);
      common = common ? new Set([...common].filter((k) => keys.has(k))) : keys;
    }
    return common;
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium === 'novel') return { results: [] };

    const query = (request && request.title) || '';
    const tagIds = ((request && request.includedTags) || [])
      .map((t) => t && t.id)
      .filter((id) => id !== undefined && id !== null && id !== '')
      .map(String);
    let chosen = null;
    if (tagIds.length) {
      chosen = await this.chosenGenreKeys(tagIds);
      if (!chosen) return { results: [] };
    }
    const keep = (list) => (chosen ? list.filter((r) => chosen.has(seriesKey(r.mangaId))) : list);

    if (query) {
      const url = `${SITE_BASE}/search?${qs({ search: query, category: 'SjChapterSeries' })}`;
      const html = await this.requestHTML(url);
      const $ = cheerio.load(html);
      return { results: keep(parseSeriesTiles($)) };
    }

    const feedId = chosen ? FEEDS[0].id : (request && request.feed) || FEEDS[0].id;
    const feed = FEEDS.find((f) => f.id === feedId) || FEEDS[0];
    const html = await this.requestHTML(`${SITE_BASE}${feed.path}`);
    const $ = cheerio.load(html);
    return { results: keep(parseSeriesTiles($)) };
  }

  async getMangaDetails(mangaId) {
    const url = `${SITE_BASE}/shonenjump/chapters/${encodeURIComponent(mangaId)}`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);

    const intro = $('#series-intro');
    const titleEl = intro.find('h2').first();
    const title = normalizeWhitespace(titleEl.text()) || mangaId;
    const desc = normalizeWhitespace(titleEl.next('div').text()) || undefined;
    const author = normalizeWhitespace(intro.find('span.disp-bl--bm').first().text()) || undefined;
    const image = (($('#hero img.o_hero-media').attr('src') || '')).trim() || undefined;

    const mangaInfo = {
      title,
      image,
      desc,
      author,
      status: 'ONGOING',
      webURL: url,
      medium: 'comics',
      publisher: 'VIZ Media',
    };
    return { mangaInfo };
  }

  async getChapters(mangaId) {
    const url = `${SITE_BASE}/shonenjump/chapters/${encodeURIComponent(mangaId)}`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);

    const chapters = [];
    const seenIds = new Set();

    const pushChapter = (mcId, numAttr, locked, dateText) => {
      if (!mcId || seenIds.has(mcId)) return;
      seenIds.add(mcId);
      const number = parseFloat(numAttr);
      const time = dateText ? parseDateMs(dateText) : undefined;
      const chapter = {
        id: mcId,
        chapterId: mcId,
        name: `Chapter ${numAttr}${locked ? ' (Join to Read)' : ''}`,
        number: Number.isNaN(number) ? undefined : number,
      };
      if (time !== undefined) chapter.time = time;
      chapters.push(chapter);
    };

    $('#chpt_rows a.o_chapter-container[name]').each((_, el) => {
      const $a = $(el);
      const mcId = $a.find('tr.o_chapter').attr('data-mc_id');
      if (!mcId) return;
      const numAttr = $a.attr('name') || '';
      const locked = $a.find('.icon-lock').length > 0;
      const dateText = normalizeWhitespace($a.find('td[align="right"]').first().text());
      pushChapter(mcId, numAttr, locked, dateText);
    });

    $('#chpt_rows tr.o_chapter[data-mc_id]').each((_, el) => {
      const $tr = $(el);
      const mcId = $tr.attr('data-mc_id');
      if (!mcId || seenIds.has(mcId)) return;
      const $numLink = $tr.find('a.o_chapter-container[name]').first();
      const numAttr = $numLink.attr('name') || '';
      const locked = $tr.find('.icon-lock').length > 0;
      pushChapter(mcId, numAttr, locked, '');
    });

    chapters.sort((a, b) => (a.number || 0) - (b.number || 0));
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const url = `${SITE_BASE}/manga/get_manga_url?${qs({
      device_id: DEVICE_ID,
      manga_id: chapterId,
      pages: PAGE_INDICES,
    })}`;
    const json = await this.requestJSON(url, { Referer: API_REFERER });

    const pages = [];
    if (json && json.ok === 1 && json.data) {
      const indices = Object.keys(json.data)
        .filter((k) => k !== '0')
        .map(Number)
        .sort((a, b) => a - b);
      indices.forEach((i) => {
        const pageUrl = json.data[String(i)];
        if (pageUrl) pages.push(pageUrl);
      });
    }
    return { id: chapterId, mangaId, pages };
  }

  async requestHTML(url, extraHeaders) {
    const manager = App.createRequestManager({});
    const request = App.createRequest({
      url,
      method: 'GET',
      headers: Object.assign({ 'User-Agent': UA }, extraHeaders || {}),
    });
    const response = await manager.schedule(request);
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`HTTP ${response.status}`);
    }
    return response.data;
  }

  async requestJSON(url, extraHeaders) {
    const text = await this.requestHTML(url, extraHeaders);
    return JSON.parse(text);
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
