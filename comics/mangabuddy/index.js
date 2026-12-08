const SITE_BASE = 'https://mangabuddy1.co.uk';
const PAGE_SIZE = 18;

const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15';

function qs(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

function fixMojibake(text) {
  if (typeof text !== 'string' || !/[\u00c2-\u00f4][\u0080-\u00bf]/.test(text)) return text;
  try {
    return decodeURIComponent(escape(text));
  } catch (e) {
    return text;
  }
}

class Source {
  getSourceFeeds() {
    return [
      { id: 'latest', name: 'Latest' },
      { id: 'ongoing', name: 'Ongoing' },
      { id: 'completed', name: 'Completed' },
      { id: 'manhwa', name: 'Manhwa' },
      { id: 'manga', name: 'Manga' },
      { id: 'manhua', name: 'Manhua' },
    ];
  }

  async getSearchTags() {
    if (genreCache) return genreCache;
    try {
      const html = await this.requestText(`${SITE_BASE}/series`);
      const tags = parseGenreTags(html);
      if (tags.length) genreCache = tags;
      return tags;
    } catch (e) {
      console.error('MangaBuddy getSearchTags failed:', e);
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    const query = (request && request.title) || '';
    const feed = (request && request.feed) || 'latest';
    const page = (metadata && metadata.page) || 1;
    const tagIds = ((request && request.includedTags) || [])
      .map((t) => (t && t.id) || '')
      .filter(Boolean);

    if (tagIds.length) {
      return this.searchByGenres(tagIds, feed, metadata);
    }

    const params = { page };
    let url;
    if (query) {
      params.search = query;
      url = `${SITE_BASE}/api/search?${qs(params)}`;
    } else {
      switch (feed) {
        case 'ongoing':
          params.status = 'ongoing';
          break;
        case 'completed':
          params.status = 'completed';
          break;
        case 'manhwa':
        case 'manga':
        case 'manhua':
          params.type = feed;
          break;
        default:
          break;
      }
      url = `${SITE_BASE}/api/series?${qs(params)}`;
    }

    try {
      const json = await this.requestJSON(url);
      const comics = json.comics || [];
      const results = comics.map((c) => this.toPartialManga(c));
      return {
        results,
        metadata: hasMorePages(json, page, comics.length) ? { page: page + 1 } : undefined,
      };
    } catch (e) {
      console.error('MangaBuddy getSearchResults failed:', e);
      throw e;
    }
  }

  async searchByGenres(tagIds, feed, metadata) {
    const params = { genres: tagIds.join(',') };
    switch (feed) {
      case 'ongoing':
        params.status = 'ongoing';
        break;
      case 'completed':
        params.status = 'completed';
        break;
      case 'manhwa':
      case 'manga':
      case 'manhua':
        params.type = feed;
        break;
      default:
        break;
    }
    const cursor = metadata && typeof metadata.cursor === 'string' ? metadata.cursor : '';
    if (cursor) params.cursor = cursor;

    const html = await this.requestText(`${SITE_BASE}/series?${qs(params)}`);
    const { results, nextCursor } = parseGenreCards(html);
    return {
      results,
      metadata: results.length > 0 && nextCursor ? { cursor: nextCursor } : undefined,
    };
  }

  async getMangaDetails(mangaId) {
    const [seriesJson, html] = await Promise.all([
      this.requestJSON(`${SITE_BASE}/api/series/${encodeURIComponent(mangaId)}`),
      this.requestText(`${SITE_BASE}/series/${encodeURIComponent(mangaId)}`).catch((e) => {
        console.error('MangaBuddy detail HTML fetch failed:', e);
        return '';
      }),
    ]);

    const comic = seriesJson.comic || {};
    const { desc, tags } = parseDetailHtml(html);
    const chapters = Array.isArray(seriesJson.chapters) ? seriesJson.chapters : [];

    return {
      mangaInfo: {
        title: comic.title || mangaId,
        image: comic.cover || undefined,
        author: comic.author && comic.author !== 'Unknown' ? comic.author : undefined,
        desc,
        status: mapStatus(comic.status),
        tags,
        webURL: `${SITE_BASE}/series/${mangaId}`,
        medium: 'comics',
        rating: typeof comic.rating_value === 'number' && comic.rating_value > 0
          ? comic.rating_value
          : undefined,
        chapters: chapters.length || undefined,
        completed: isCompletedStatus(comic.status),
        releaseDate: comic.release_year ? String(comic.release_year) : undefined,
      },
    };
  }

  async getChapters(mangaId) {
    try {
      const json = await this.requestJSON(
        `${SITE_BASE}/api/series/${encodeURIComponent(mangaId)}`
      );
      const chapters = (json.chapters || []).map((c) => {
        const id = chapterIdFromUrl(c.url) || `chapter-${c.number}`;
        return {
          id,
          chapterId: id,
          name: c.name || `Chapter ${c.number}`,
          number: Number(c.number),
        };
      });
      return chapters.sort((a, b) => b.number - a.number);
    } catch (e) {
      console.error('MangaBuddy getChapters failed:', e);
      throw e;
    }
  }

  async getChapterDetails(mangaId, chapterId) {
    try {
      const url = `${SITE_BASE}/series/${encodeURIComponent(mangaId)}/${encodeURIComponent(chapterId)}`;
      const html = await this.requestText(url);
      const pages = parseChapterImages(html);
      return { id: chapterId, mangaId, pages };
    } catch (e) {
      console.error('MangaBuddy getChapterDetails failed:', e);
      throw e;
    }
  }

  toPartialManga(c) {
    return {
      mangaId: c.slug,
      title: c.title,
      image: c.image,
      medium: 'comics',
      rating: typeof c.score === 'number' && c.score > 0 ? c.score : undefined,
      completed: isCompletedStatus(c.status),
      webURL: `${SITE_BASE}/series/${c.slug}`,
    };
  }

  async requestJSON(url) {
    const manager = App.createRequestManager({});
    const request = App.createRequest({
      url,
      method: 'GET',
      headers: { 'User-Agent': UA, Accept: 'application/json' },
    });
    const response = await manager.schedule(request);
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`MangaBuddy API HTTP ${response.status}`);
    }
    return JSON.parse(response.data, (key, value) => (typeof value === 'string' ? fixMojibake(value) : value));
  }

  async requestText(url) {
    const manager = App.createRequestManager({});
    const request = App.createRequest({
      url,
      method: 'GET',
      headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml' },
    });
    const response = await manager.schedule(request);
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`MangaBuddy HTTP ${response.status}`);
    }
    return fixMojibake(response.data);
  }
}

let genreCache = null;

function parseGenreTags(html) {
  if (!html) return [];
  const $ = cheerio.load(html);
  const tags = [];
  const seen = {};
  $('#genres-menu .genre-item-row').each((_, el) => {
    const row = $(el);
    const id = (row.find('input.genre-item-checkbox').attr('value') || row.attr('data-slug') || '').trim();
    const label = row.find('span').first().text().replace(/\s+/g, ' ').trim();
    if (!id || !label || seen[id]) return;
    seen[id] = true;
    tags.push({ id, label });
  });
  return tags;
}

function parseGenreCards(html) {
  if (!html) return { results: [], nextCursor: '' };
  const $ = cheerio.load(html);
  const results = [];
  $('#comics-container .comic-item').each((_, el) => {
    const card = $(el);
    const slug = (card.attr('data-comic-slug') || '').trim();
    if (!slug) return;
    const title = card.find('h1').first().text().replace(/\s+/g, ' ').trim();
    const img = card.find('img.series-card-img').first();
    const image = (img.attr('data-src') || img.attr('src') || '').trim();
    const score = parseFloat(card.find('.numscore').first().text());
    const status = card.find('p.font-normal').first().text().trim();
    results.push({
      mangaId: slug,
      title: title || slug,
      image: image || undefined,
      medium: 'comics',
      rating: score > 0 ? score : undefined,
      completed: isCompletedStatus(status),
      webURL: `${SITE_BASE}/series/${slug}`,
    });
  });

  let nextCursor = '';
  $('a[href*="cursor="]').each((_, a) => {
    if (nextCursor) return;
    const link = $(a);
    if (!/next/i.test(link.text())) return;
    const m = (link.attr('href') || '').match(/[?&]cursor=([^&]+)/);
    if (m) nextCursor = decodeURIComponent(m[1]);
  });
  return { results, nextCursor };
}

function hasMorePages(json, requestedPage, resultCount) {
  if (resultCount < PAGE_SIZE) return false;
  const reportedPage = (json.pagination && json.pagination.current_page) || requestedPage;
  if (reportedPage !== requestedPage) return false;
  const totalPages = json.pagination && json.pagination.total_pages;
  if (typeof totalPages === 'number' && reportedPage >= totalPages) return false;
  return true;
}

function chapterIdFromUrl(url) {
  if (!url) return '';
  const parts = String(url).split('/').filter(Boolean);
  return parts.length ? parts[parts.length - 1] : '';
}

function parseChapterImages(html) {
  if (!html) return [];
  const $ = cheerio.load(html);
  const pages = [];
  $('img.image-thumb').each((_, el) => {
    const img = $(el);
    const url = img.attr('data-src') || img.attr('src');
    if (!url) return;
    const num = parseInt(img.attr('data-number'), 10);
    pages.push({ num: Number.isNaN(num) ? pages.length : num, url });
  });
  return pages.sort((a, b) => a.num - b.num).map((p) => p.url);
}

function parseDetailHtml(html) {
  if (!html) return { desc: '', tags: [] };
  const $ = cheerio.load(html);

  const descEl = $('[itemprop="description"]').first();
  const desc = descEl.length ? extractParagraphs($, descEl) : '';

  const tags = [];
  const seen = {};
  $('a[itemprop="genre"][href^="/genre/"]').each((_, el) => {
    const tag = $(el).text().trim();
    if (tag && !seen[tag]) {
      seen[tag] = true;
      tags.push(tag);
    }
  });

  return { desc, tags };
}

function extractParagraphs($, el) {
  el.find('br').replaceWith('\n');
  el.find('p, div, li').each((_, node) => {
    $(node).append('\n');
  });
  return el
    .text()
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n\n');
}

function isCompletedStatus(status) {
  const s = String(status || '').toLowerCase();
  return s.indexOf('completed') !== -1 || s.indexOf('ended') !== -1 || s.indexOf('finished') !== -1;
}

function mapStatus(status) {
  const s = String(status || '').toLowerCase();
  if (isCompletedStatus(status)) return 'COMPLETED';
  if (s.indexOf('hiatus') !== -1) return 'HIATUS';
  if (s.indexOf('cancelled') !== -1 || s.indexOf('canceled') !== -1 || s.indexOf('dropped') !== -1)
    return 'CANCELLED';
  if (s.indexOf('ongoing') !== -1 || s.indexOf('releasing') !== -1) return 'ONGOING';
  return 'UNKNOWN';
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
