const SITE_BASE = 'https://www.webfic.com';
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const CHAPTERS_PER_CATALOG_PAGE = 18;
const MAX_CATALOG_PAGES = 900;

const LOCKED_CHAPTER_TEXT =
  'This chapter could not be unlocked here. Read it on webfic.com or in the official Webfic app.';

function qs(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

function cleanText(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

function plainText(text) {
  return breakParagraphs(
    String(text || '')
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((line) => line.trim())
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim(),
  );
}

function breakParagraphs(text) {
  const lines = text.split('\n').filter((l) => l.trim());
  const blank = (text.match(/\n\s*\n/g) || []).length;
  if (lines.length < 4 || blank >= lines.length / 3) return text;
  return lines.map((l) => l.trim()).join('\n\n');
}


function mapStatus(writeStatus) {
  const s = String(writeStatus || '').toUpperCase();
  if (s === 'ONGOING') return 'ONGOING';
  if (s === 'COMPLETE' || s === 'COMPLETED') return 'COMPLETED';
  if (s === 'HIATUS') return 'HIATUS';
  if (s === 'CANCELLED' || s === 'DROPPED') return 'CANCELLED';
  return 'UNKNOWN';
}

function parseCompactNumber(text) {
  const s = String(text || '').trim();
  const m = s.match(/^([\d.]+)\s*([KMB])?$/i);
  if (!m) return undefined;
  const n = parseFloat(m[1]);
  if (!isFinite(n)) return undefined;
  const mult = { K: 1e3, M: 1e6, B: 1e9 }[String(m[2] || '').toUpperCase()] || 1;
  return Math.round(n * mult);
}

function parseSiteDate(text) {
  const m = String(text || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  if (!m) return undefined;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const h = Number(m[4]);
  const mi = Number(m[5]);
  const s = Number(m[6]);
  return Date.UTC(y, mo - 1, d, h, mi, s);
}

function coverUrl(raw) {
  if (!raw) return '';
  return String(raw).split('@')[0].trim();
}

function bookInfoUrl(bookId) {
  return `${SITE_BASE}/book_info/${encodeURIComponent(String(bookId))}/all/${encodeURIComponent(String(bookId))}`;
}

function chapterUrl(bookId, chapterId) {
  return `${SITE_BASE}/book/x_${encodeURIComponent(String(bookId))}/x_${encodeURIComponent(String(chapterId))}`;
}

function mapListItem(raw) {
  if (!raw || !raw.bookId) return null;
  const bookId = String(raw.bookId);
  const manga = {
    mangaId: bookId,
    title: cleanText(raw.bookName) || bookId,
    image: coverUrl(raw.cover),
    webURL: bookInfoUrl(bookId),
    medium: 'novel',
  };
  const author = cleanText(raw.author || raw.pseudonym);
  if (author) manga.author = author;
  const summary = cleanText(raw.introduction);
  if (summary) manga.summary = summary;

  const tags = [];
  const seen = {};
  const addTag = (label) => {
    const clean = cleanText(label);
    const key = clean.toLowerCase();
    if (clean && !seen[key]) {
      seen[key] = true;
      tags.push(clean);
    }
  };
  (Array.isArray(raw.typeTwoNames) ? raw.typeTwoNames : []).forEach(addTag);
  (Array.isArray(raw.tags) ? raw.tags : []).forEach(addTag);
  if (tags.length) manga.tags = tags;

  if (typeof raw.ratings === 'number' && raw.ratings > 0) manga.rating = raw.ratings;
  const views = parseCompactNumber(raw.viewCountDisplay);
  if (typeof views === 'number') manga.views = views;
  if (typeof raw.chapterCount === 'number' && raw.chapterCount > 0) manga.chapters = raw.chapterCount;
  const status = mapStatus(raw.writeStatus);
  if (status !== 'UNKNOWN') manga.completed = status === 'COMPLETED';

  return manga;
}

class Source {
  getSourceFeeds() {
    return [
      { id: '0', name: 'All' },
      { id: '11', name: 'Urban Romance' },
      { id: '1', name: 'Urban' },
      { id: '53', name: 'YA/Teen' },
      { id: '24', name: 'ChickLit' },
      { id: '20', name: 'Drama' },
      { id: '12', name: 'Fantasy' },
      { id: '36', name: 'Werewolf' },
      { id: '13', name: 'Romance' },
      { id: '2', name: 'Eastern' },
      { id: '34', name: 'Paranormal' },
      { id: '22', name: 'LGBTQ+' },
    ];
  }

  async getSearchTags() {
    try {
      const pageProps = await this.fetchPageProps(`${SITE_BASE}/browse/0/all`);
      const types = pageProps && Array.isArray(pageProps.types) ? pageProps.types : [];
      const tags = types
        .map((t) => ({ id: String(t.id), label: cleanText(t.name) }))
        .filter((t) => t.id && t.label);
      return tags.length ? tags : this.getSourceFeeds();
    } catch (e) {
      console.error('Webfic getSearchTags failed:', e);
      return this.getSourceFeeds();
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'novel') {
      return { results: [] };
    }

    const page = (metadata && metadata.page) || 1;
    const query = (request && request.title) || '';

    try {
      if (query) {
        const url = `${SITE_BASE}/search?${qs({ searchValue: query, page })}`;
        const pageProps = await this.fetchPageProps(url);
        const bookList = (pageProps && pageProps.bookList) || [];
        const results = bookList.map(mapListItem).filter(Boolean);
        const current = (pageProps && pageProps.current) || page;
        const totalPages = (pageProps && pageProps.pages) || 1;
        return {
          results,
          metadata: current < totalPages && results.length > 0 ? { page: current + 1 } : undefined,
        };
      }

      const tagId = request && request.includedTags && request.includedTags[0] && request.includedTags[0].id;
      const feedId = request && request.feed;
      const typeId = tagId || feedId || '0';

      const url = `${SITE_BASE}/browse/${encodeURIComponent(String(typeId))}/x?${qs({ page })}`;
      const pageProps = await this.fetchPageProps(url);
      const bookList = (pageProps && pageProps.bookList) || [];
      const results = bookList.map(mapListItem).filter(Boolean);
      const pageNo = (pageProps && pageProps.pageNo) || page;
      const totalPages = (pageProps && pageProps.pages) || 1;
      return {
        results,
        metadata: pageNo < totalPages && results.length > 0 ? { page: pageNo + 1 } : undefined,
      };
    } catch (e) {
      console.error('Webfic getSearchResults failed:', e);
      throw e;
    }
  }

  async getMangaDetails(mangaId) {
    const pageProps = await this.fetchPageProps(bookInfoUrl(mangaId));
    const info = pageProps && pageProps.bookInfo;
    if (!info) {
      throw new Error('Webfic: book data not found (page structure may have changed)');
    }

    const bookId = String(info.bookId || mangaId);
    const status = mapStatus(info.writeStatus);

    const mangaInfo = {
      mangaId: bookId,
      title: cleanText(info.bookName) || mangaId,
      image: coverUrl(info.cover),
      desc: cleanText(info.introduction),
      status,
      completed: status === 'COMPLETED',
      webURL: bookInfoUrl(bookId),
      medium: 'novel',
    };

    const author = cleanText(info.author || info.pseudonym);
    if (author) mangaInfo.author = author;

    const tags = [];
    const seen = {};
    const addTag = (label) => {
      const clean = cleanText(label);
      const key = clean.toLowerCase();
      if (clean && !seen[key]) {
        seen[key] = true;
        tags.push(clean);
      }
    };
    (Array.isArray(info.typeTwoNames) ? info.typeTwoNames : []).forEach(addTag);
    (Array.isArray(info.tags) ? info.tags : []).forEach(addTag);
    if (tags.length) mangaInfo.tags = tags;

    if (typeof info.ratings === 'number' && info.ratings > 0) mangaInfo.rating = info.ratings;
    const views = parseCompactNumber(info.viewCountDisplay);
    if (typeof views === 'number') mangaInfo.views = views;
    if (typeof info.chapterCount === 'number' && info.chapterCount > 0) mangaInfo.chapters = info.chapterCount;

    return { mangaInfo };
  }

  async getChapters(mangaId) {
    const chapters = [];
    try {
      const catalogUrl = (page) => `${SITE_BASE}/catalog/${encodeURIComponent(String(mangaId))}/${page}`;
      const firstProps = await this.fetchPageProps(catalogUrl(1));
      const firstList = (firstProps && Array.isArray(firstProps.chapterList) && firstProps.chapterList) || [];
      const totalPage = Math.min((firstProps && firstProps.totalPage) || 1, MAX_CATALOG_PAGES);
      const lists = [firstList];
      if (firstList.length && totalPage > 1) {
        const byPage = {};
        let next = 2;
        let failure = null;
        const lane = async () => {
          while (next <= totalPage && !failure) {
            const page = next;
            next += 1;
            try {
              const props = await this.fetchPageProps(catalogUrl(page));
              const list = (props && Array.isArray(props.chapterList) && props.chapterList) || [];
              if (!list.length) {
                throw new Error(
                  `Webfic: catalog page ${page} of ${totalPage} for ${mangaId} returned no chapters; ` +
                    `refusing to return a partial chapter list`
                );
              }
              byPage[page] = list;
            } catch (e) {
              failure = failure || e;
            }
          }
        };
        await Promise.all(Array.from({ length: Math.min(6, totalPage - 1) }, lane));
        if (failure) throw failure;
        for (let page = 2; page <= totalPage; page++) lists.push(byPage[page]);
      }
      for (const list of lists) {
        for (const c of list) {
          if (!c || (c.id === undefined || c.id === null)) continue;
          const chapterId = String(c.id);
          const number = typeof c.index === 'number' ? c.index + 1 : chapters.length + 1;
          chapters.push({
            id: chapterId,
            chapterId,
            name: cleanText(c.chapterName) || `Chapter ${number}`,
            number,
          });
        }
      }
      return chapters;
    } catch (e) {
      console.error('Webfic getChapters failed:', e);
      throw e;
    }
  }

  async getChapterDetails(mangaId, chapterId) {
    try {
      const pageProps = await this.fetchPageProps(chapterUrl(mangaId, chapterId));
      const info = pageProps && pageProps.chapterInfo;
      if (!info) {
        throw new Error('Webfic: chapter data not found (page structure may have changed)');
      }

      const rawText = typeof info.content === 'string' ? info.content : '';
      const isLocked = info.unlock === false || !rawText.trim();

      const text = isLocked ? LOCKED_CHAPTER_TEXT : plainText(rawText);
      return { id: String(chapterId), mangaId, pages: [], text };
    } catch (e) {
      console.error('Webfic getChapterDetails failed:', e);
      throw e;
    }
  }

  async fetchPageProps(url) {
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);
    const raw = $('#__NEXT_DATA__').first().text();
    if (!raw) {
      throw new Error(`Webfic: no __NEXT_DATA__ payload in response for ${url}`);
    }
    try {
      const data = JSON.parse(raw);
      return (data && data.props && data.props.pageProps) || null;
    } catch (e) {
      console.error('Webfic: failed to parse __NEXT_DATA__ for', url, e);
      throw e;
    }
  }

  async requestHTML(url) {
    const manager = App.createRequestManager({});
    const request = App.createRequest({
      url,
      method: 'GET',
      headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml' },
    });
    const response = await manager.schedule(request);
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`Webfic HTTP ${response.status}`);
    }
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
