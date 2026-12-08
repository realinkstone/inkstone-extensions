const SITE_BASE = 'https://www.mangabats.com';
const IMAGE_REFERER = `${SITE_BASE}/`;
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const FEED_SLUGS = {
  latest: 'latest-manga',
  new: 'new-manga',
  hot: 'hot-manga',
  completed: 'completed-manga',
};

function ageRatingFor(tags) {
  const norm = tags.map((t) => t.toLowerCase().replace(/[^a-z]/g, ''));
  if (norm.some((t) => ['adult', 'hentai', 'erotica', 'pornographic', 'smut', 'netorare', 'smbdsm'].indexOf(t) >= 0)) return { ageRating: 18 };
  if (norm.some((t) => t === 'mature' || t === 'ecchi')) return { ageRating: 16 };
  return {};
}

function normalizeWhitespace(str) {
  return (str || '').replace(/[ \t]+/g, ' ').trim();
}

function extractMangaId(href) {
  const m = (href || '').match(/\/manga\/([^/?#]+)/);
  return m ? m[1] : '';
}

function extractGenreId(href) {
  const m = (href || '').match(/\/genre\/([^/?#]+)/);
  return m ? m[1] : '';
}

function parseChapterNumber(name) {
  const match = (name || '').match(/(?:ch(?:apter)?\.?\s*)?([\d.]+)/i);
  return match ? parseFloat(match[1]) : 0;
}

function mapStatus(raw) {
  const s = (raw || '').toLowerCase();
  if (s.includes('ongoing')) return 'ONGOING';
  if (s.includes('completed') || s.includes('ended') || s.includes('finished')) return 'COMPLETED';
  if (s.includes('hiatus')) return 'HIATUS';
  if (s.includes('cancelled') || s.includes('canceled') || s.includes('dropped')) return 'CANCELLED';
  return 'UNKNOWN';
}

function findIn($, scope, selector) {
  return scope && scope.length ? scope.find(selector) : $(selector);
}

function findLabeledLi($, scope, label) {
  const re = new RegExp('^' + label.replace(/[()]/g, '\\$&') + '\\s*:\\s*(.*)$');
  let value;
  findIn($, scope, 'li').each((_, li) => {
    if (value !== undefined) return;
    const text = normalizeWhitespace($(li).text());
    const m = text.match(re);
    if (m) value = m[1].trim();
  });
  return value;
}

function extractDesc(box) {
  if (!box || box.length === 0) return '';
  const clone = box.clone();
  clone.find('h2').remove();
  clone.find('br').replaceWith('\n');
  return normalizeWhitespace(clone.text());
}

class Source {
  getSourceFeeds() {
    return [
      { id: 'latest', name: 'Latest' },
      { id: 'new', name: 'New Manga' },
      { id: 'hot', name: 'Hot Manga' },
      { id: 'completed', name: 'Completed' },
    ];
  }

  async getSearchTags() {
    try {
      const html = await this.requestHTML(`${SITE_BASE}/`);
      const $ = cheerio.load(html);
      const seen = new Set();
      const tags = [];
      $('.panel-category a[title]').each((_, el) => {
        const id = extractGenreId($(el).attr('href'));
        if (!id || seen.has(id)) return;
        seen.add(id);
        const label = normalizeWhitespace($(el).attr('title'));
        if (label) tags.push({ id, label });
      });
      return tags;
    } catch (e) {
      console.error('Natomanga getSearchTags failed: ' + (e && e.message));
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium === 'novel') return { results: [] };

    const query = (request && request.title) || '';
    const feed = (request && request.feed) || 'latest';
    const includedTags = (request && request.includedTags) || [];
    const page = (metadata && metadata.page) || 1;

    if (query) return this.searchByName(query);
    let url;
    let parse;
    if (includedTags.length > 0 && includedTags[0] && includedTags[0].id) {
      const base = `${SITE_BASE}/genre/${encodeURIComponent(includedTags[0].id)}`;
      url = page > 1 ? `${base}?page=${page}` : base;
      parse = parseMangaListPage;
    } else {
      const base = `${SITE_BASE}/manga-list/${FEED_SLUGS[feed] || FEED_SLUGS.latest}`;
      url = page > 1 ? `${base}?page=${page}` : base;
      parse = parseMangaListPage;
    }

    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);
    const results = parse($);
    const hasNext = results.length > 0 && hasNextPage($, page);
    return { results, metadata: hasNext ? { page: page + 1 } : undefined };
  }

  async searchByName(query) {
    const alias = String(query).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    if (alias.length < 3) return { results: [], metadata: undefined };
    const json = await this.requestJSON(`${SITE_BASE}/home/search/json?searchword=${encodeURIComponent(alias)}`, {
      'X-Requested-With': 'XMLHttpRequest',
      Referer: SITE_BASE + '/',
    });
    const results = (Array.isArray(json) ? json : [])
      .filter((x) => x && x.slug && x.name)
      .map((x) => ({
        mangaId: x.slug,
        title: normalizeWhitespace(x.name),
        image: (x.thumb || '').trim(),
        referer: IMAGE_REFERER,
        author: normalizeWhitespace(x.author) || undefined,
        webURL: `${SITE_BASE}/manga/${x.slug}`,
        medium: 'comics',
      }));
    return { results, metadata: undefined };
  }

  async getMangaDetails(mangaId) {
    const url = `${SITE_BASE}/manga/${encodeURIComponent(mangaId)}`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);
    const infoScope = $('.manga-info-top');

    const title = normalizeWhitespace(findIn($, infoScope, 'h1').first().text()) || mangaId;
    const image = (findIn($, infoScope, '.manga-info-pic img').first().attr('src') || '').trim();

    const author = findLabeledLi($, infoScope, 'Author(s)');
    const status = mapStatus(findLabeledLi($, infoScope, 'Status') || '');

    const tags = [];
    findIn($, infoScope, 'li.genres a').each((_, a) => {
      const t = normalizeWhitespace($(a).text());
      if (t) tags.push(t);
    });

    const desc = extractDesc($('#contentBox'));

    return {
      mangaInfo: {
        title,
        image,
        referer: IMAGE_REFERER,
        author,
        desc,
        status,
        tags,
        webURL: url,
        medium: 'comics',
        ...ageRatingFor(tags),
      },
    };
  }

  async getChapters(mangaId) {
    const chapters = [];
    let offset = 0;
    for (let i = 0; i < 200; i++) {
      const url = `${SITE_BASE}/api/manga/${encodeURIComponent(mangaId)}/chapters?offset=${offset}`;
      const json = await this.requestJSON(url);
      if (!json || !json.data || !Array.isArray(json.data.chapters)) {
        throw new Error(
          `Natomanga: unreadable chapter list response at offset ${offset} for ${mangaId}`
        );
      }
      const page = json.data.chapters;
      for (const c of page) {
        if (!c.chapter_slug) continue;
        const time = Date.parse(c.updated_at);
        const chapter = {
          id: c.chapter_slug,
          chapterId: c.chapter_slug,
          name: c.chapter_name,
          number: typeof c.chapter_num === 'number' ? c.chapter_num : parseChapterNumber(c.chapter_name),
        };
        if (!Number.isNaN(time)) chapter.time = time;
        chapters.push(chapter);
      }
      const hasMore = json.data.pagination
        ? json.data.pagination.has_more === true
        : page.length >= 50;
      if (!hasMore) break;
      offset += 50;
    }
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const url = `${SITE_BASE}/manga/${encodeURIComponent(mangaId)}/${encodeURIComponent(chapterId)}`;
    const html = await this.requestHTML(url);
    const pages = this.extractPageImages(html);
    return { id: chapterId, mangaId, pages, referer: IMAGE_REFERER };
  }

  extractPageImages(html) {
    const $ = cheerio.load(html);
    const images = [];
    $('.container-chapter-reader img').each((_, img) => {
      const src = ($(img).attr('src') || '').trim();
      if (/^https?:\/\//.test(src)) images.push(src);
    });
    return images;
  }

  async requestHTML(url, extraHeaders) {
    const manager = App.createRequestManager({});
    const request = App.createRequest({
      url,
      method: 'GET',
      headers: { 'User-Agent': UA, ...(extraHeaders || {}) },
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

function parseMangaListPage($) {
  const results = [];
  $('.list-comic-item-wrap').each((_, el) => {
    const card = $(el);
    const mangaId = extractMangaId(card.find('a[href*="/manga/"]').first().attr('href'));
    if (!mangaId) return;

    const title = normalizeWhitespace(card.find('h3 a').first().text());
    if (!title) return;

    const image = (card.find('img').first().attr('src') || '').trim();
    if (!image) return;

    results.push({
      mangaId,
      title,
      image,
      referer: IMAGE_REFERER,
      webURL: `${SITE_BASE}/manga/${mangaId}`,
      medium: 'comics',
    });
  });
  return results;
}

function hasNextPage($, currentPage) {
  const lastEl = $('[class*="page_last"], [id*="page_last"]').first();
  if (lastEl.length) {
    const m = lastEl.text().match(/Last\((\d+)\)/);
    if (m) return currentPage < parseInt(m[1], 10);
  }
  let hasNext = false;
  $('a').each((_, a) => {
    const $a = $(a);
    if (!hasNext && $a.attr('href') && $a.text().trim() === 'Next') hasNext = true;
  });
  return hasNext;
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
