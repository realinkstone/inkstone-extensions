const SITE_BASE = 'https://www.saiyanmanga.com';
const IMAGE_REFERER = `${SITE_BASE}/`;
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const FEED_SLUGS = {
  latest: 'latest-manga',
  new: 'new-manga',
  hot: 'hot-manga',
  completed: 'completed-manga',
};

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


const NOT_A_GENRE = { all: true };

const AGE_18_GENRES = ['hentai', 'erotica', 'pornographic', 'smut', 'netorare', 'sm-bdsm'];
const AGE_16_GENRES = ['ecchi', 'adult', 'mature', 'doujinshi'];

const RATING_BATCH = 12;

function genreKey(text) {
  return normalizeWhitespace(String(text || '')).toLowerCase().replace(/[\s_]+/g, '-');
}

function ageOfGenres(list) {
  let age = 0;
  for (const g of list || []) {
    const key = genreKey(g);
    if (AGE_18_GENRES.indexOf(key) !== -1) return 18;
    if (AGE_16_GENRES.indexOf(key) !== -1) age = 16;
  }
  return age;
}

function genreLabel(text) {
  return normalizeWhitespace((text || '').replace(/_/g, ' '));
}

function cardOf($, a) {
  const block = $(a).closest('.group');
  return block.length ? block : $(a).parent().parent();
}

function parseMangaListPage($) {
  const results = [];
  const seen = {};
  $('h3 a[href*="/manga/"]').each((_, el) => {
    const mangaId = extractMangaId($(el).attr('href'));
    if (!mangaId || seen[mangaId]) return;

    const title = normalizeWhitespace($(el).attr('title') || $(el).text());
    if (!title) return;

    const image = (cardOf($, el).find('img').first().attr('src') || '').trim();
    if (!image) return;

    seen[mangaId] = true;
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
  const nav = $('nav[aria-label="Pagination"]');
  const links = nav.length ? nav.find('a[href]') : $('a[href*="page="]');
  let next = false;
  links.each((_, a) => {
    const m = ($(a).attr('href') || '').match(/[?&]page=(\d+)/);
    if (m && parseInt(m[1], 10) > currentPage) next = true;
  });
  return next;
}

function readBookLd($) {
  let book = null;
  $('script[type="application/ld+json"]').each((_, el) => {
    if (book) return;
    try {
      const data = JSON.parse($(el).contents().text() || $(el).html() || '');
      if (data && data['@type'] === 'Book') book = data;
    } catch (e) {
    }
  });
  return book;
}

function panelValue($, label) {
  let value;
  $('span').each((_, span) => {
    if (value !== undefined) return;
    if (normalizeWhitespace($(span).text()) !== label) return;
    const next = $(span).next();
    if (next.length) value = normalizeWhitespace(next.text());
  });
  return value;
}

function genresOnPage($, book) {
  const list = Array.isArray(book && book.genre) ? book.genre.slice() : [];
  $('a[href^="/genre/"]').each((_, a) => {
    const id = extractGenreId($(a).attr('href'));
    if (id && !NOT_A_GENRE[id]) list.push(id);
  });
  return list;
}

class Source {
  constructor() {
    this.ages = new Map();
  }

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
      const html = await this.requestHTML(`${SITE_BASE}/genre/action`);
      const $ = cheerio.load(html);
      const seen = new Set();
      const tags = [];
      $('a[href^="/genre/"]').each((_, el) => {
        const id = extractGenreId($(el).attr('href'));
        if (!id || NOT_A_GENRE[id] || seen.has(id)) return;
        const label = genreLabel($(el).text());
        if (!label) return;
        seen.add(id);
        tags.push({ id, label });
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

    let url;
    if (query) {
      const base = `${SITE_BASE}/search?q=${encodeURIComponent(query)}`;
      url = page > 1 ? `${base}&page=${page}` : base;
    } else if (includedTags.length > 0 && includedTags[0] && includedTags[0].id) {
      const base = `${SITE_BASE}/genre/${encodeURIComponent(includedTags[0].id)}`;
      url = page > 1 ? `${base}?page=${page}` : base;
    } else {
      const base = `${SITE_BASE}/manga-list/${FEED_SLUGS[feed] || FEED_SLUGS.latest}`;
      url = page > 1 ? `${base}?page=${page}` : base;
    }

    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);
    const results = parseMangaListPage($);
    const floor = !query && includedTags.length > 0 && includedTags[0] ? ageOfGenres([includedTags[0].id]) : 0;
    await this.rateCards(results, floor);
    const hasNext = results.length > 0 && hasNextPage($, page);
    return { results, metadata: hasNext ? { page: page + 1 } : undefined };
  }

  async rateCards(results, floor) {
    const todo = [];
    for (const r of results) {
      const known = this.ages.get(r.mangaId);
      if (known !== undefined) r.ageRating = Math.max(known, floor);
      else if (floor >= 18) r.ageRating = 18;
      else todo.push(r);
    }
    for (let i = 0; i < todo.length; i += RATING_BATCH) {
      let challenge = null;
      await Promise.all(
        todo.slice(i, i + RATING_BATCH).map(async (r) => {
          try {
            const html = await this.requestHTML(`${SITE_BASE}/manga/${encodeURIComponent(r.mangaId)}`);
            const $ = cheerio.load(html);
            const age = ageOfGenres(genresOnPage($, readBookLd($)));
            this.ages.set(r.mangaId, age);
            r.ageRating = Math.max(age, floor);
          } catch (e) {
            if (e && e.kind === 'challenge') challenge = e;
            if (floor > 0) r.ageRating = floor;
          }
        })
      );
      if (challenge) throw challenge;
    }
  }

  async getMangaDetails(mangaId) {
    const url = `${SITE_BASE}/manga/${encodeURIComponent(mangaId)}`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);
    const book = readBookLd($) || {};

    const title = normalizeWhitespace(book.name || $('h1').first().text()) || mangaId;
    const image = (book.image || $('h1').first().closest('div').parent().find('img').first().attr('src') || $('img').first().attr('src') || '').trim();

    let author = '';
    if (Array.isArray(book.author)) {
      author = book.author.map((a) => a && a.name).filter(Boolean).join(', ');
    } else if (book.author && book.author.name) {
      author = String(book.author.name);
    }
    if (!author) author = panelValue($, 'Authors') || panelValue($, 'Author(s)') || '';
    const status = mapStatus(panelValue($, 'Status') || '');

    let tags = Array.isArray(book.genre) ? book.genre.map((g) => genreLabel(g)).filter(Boolean) : [];
    if (tags.length === 0) {
      $('a[href^="/genre/"]').each((_, a) => {
        const id = extractGenreId($(a).attr('href'));
        const t = genreLabel($(a).text());
        if (id && !NOT_A_GENRE[id] && t && tags.indexOf(t) === -1) tags.push(t);
      });
    }

    let desc = typeof book.description === 'string' ? book.description.trim() : '';
    if (!desc) {
      const first = $('a[href^="/genre/"]').not('[href="/genre/all"]').first();
      desc = normalizeWhitespace(first.parent().prev().text());
    }

    const ageRating = ageOfGenres(genresOnPage($, book));
    this.ages.set(mangaId, ageRating);

    return {
      mangaInfo: {
        title,
        image,
        referer: IMAGE_REFERER,
        author: author || undefined,
        desc,
        status,
        tags,
        ageRating,
        webURL: url,
        medium: 'comics',
      },
    };
  }

  async getChapters(mangaId) {
    const chapters = [];
    let offset = 0;
    for (let i = 0; i < 200; i++) {
      const url = `${SITE_BASE}/api/manga/${encodeURIComponent(mangaId)}/chapters?offset=${offset}`;
      const json = await this.requestJSON(url);
      const data = json && typeof json === 'object' ? json.data : null;
      const page = data && Array.isArray(data.chapters) ? data.chapters : null;
      if (!page) {
        throw new Error(
          `Natomanga: unreadable chapter list response for ${mangaId} at offset ${offset}`
        );
      }
      for (const c of page) {
        if (!c.chapter_slug) continue;
        const time = Date.parse(String(c.updated_at || '').replace(' ', 'T'));
        const chapter = {
          id: c.chapter_slug,
          chapterId: c.chapter_slug,
          name: c.chapter_name,
          number: typeof c.chapter_num === 'number' ? c.chapter_num : parseChapterNumber(c.chapter_name),
        };
        if (!Number.isNaN(time)) chapter.time = time;
        chapters.push(chapter);
      }
      const hasMore = json && json.data && json.data.pagination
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
    $('img').each((_, img) => {
      const alt = $(img).attr('alt') || '';
      const src = ($(img).attr('src') || '').trim();
      if (/\bpage \d+\b/i.test(alt) && /^https?:\/\//.test(src)) images.push(src);
    });
    return images;
  }

  async requestHTML(url) {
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

  async requestJSON(url) {
    const text = await this.requestHTML(url);
    return JSON.parse(text);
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
