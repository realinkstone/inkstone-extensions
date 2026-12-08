const BASE = 'https://globalcomix.com';

const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';

const TYPE_FEEDS = [
  { id: 'comics', name: 'Comics' },
  { id: 'graphic-novels', name: 'Graphic Novels' },
  { id: 'manga', name: 'Manga' },
  { id: 'web-comics', name: 'Webcomics' },
];

function normalizeWhitespace(str) {
  return (str || '').replace(/\s+/g, ' ').trim();
}

function parseSqlTime(text) {
  const m = (text || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  if (!m) return undefined;
  return Date.UTC(
    parseInt(m[1], 10),
    parseInt(m[2], 10) - 1,
    parseInt(m[3], 10),
    parseInt(m[4], 10),
    parseInt(m[5], 10),
    parseInt(m[6], 10),
  );
}

function mapComicStatus(statusName) {
  const s = (statusName || '').trim().toLowerCase();
  if (s === 'ongoing') return 'ONGOING';
  if (s === 'cancelled') return 'CANCELLED';
  if (s === 'finished') return 'COMPLETED';
  if (s === 'on hold') return 'HIATUS';
  return 'UNKNOWN';
}

function extractInitialState(html) {
  const marker = 'window.__INITIAL_STATE__';
  const markerIdx = (html || '').indexOf(marker);
  if (markerIdx === -1) throw new Error('__INITIAL_STATE__ not found on page');
  const eqIdx = html.indexOf('=', markerIdx);
  const start = html.indexOf('{', eqIdx);
  const end = html.indexOf('</script>', start);
  if (eqIdx === -1 || start === -1 || end === -1) {
    throw new Error('__INITIAL_STATE__ payload not found');
  }
  let blob = html.slice(start, end).trim();
  if (blob.endsWith(';')) blob = blob.slice(0, -1);
  return JSON.parse(blob);
}

function findQueryData(state, matchFn) {
  const queries = (state && state.queries) || [];
  for (let i = 0; i < queries.length; i++) {
    const q = queries[i];
    if (q && Array.isArray(q.queryKey) && matchFn(q.queryKey)) {
      return q.state && q.state.data;
    }
  }
  return null;
}

function extractBrowseItems(state) {
  const data = findQueryData(state, (k) => k[0] === 'search-query' && k[1] === 'browse' && k[2] === 'series');
  const pages = (data && Array.isArray(data.pages) && data.pages) || [];
  const items = [];
  pages.forEach((p) => {
    const results = p && p.data && p.data.payload && p.data.payload.results;
    const arr = results && results.series && results.series.items;
    if (Array.isArray(arr)) items.push(...arr);
  });
  return items;
}

function toPartialManga(item) {
  const manga = {
    mangaId: item.slug || String(item.id),
    title: normalizeWhitespace(item.name) || String(item.id),
    image: item.cover_image_url || '',
    webURL: item.url ? `${BASE}${item.url}` : `${BASE}/c/${item.slug || ''}`,
    medium: 'comics',
  };
  if (item.artist_name) manga.author = normalizeWhitespace(item.artist_name);
  if (typeof item.total_published_releases === 'number') manga.chapters = item.total_published_releases;
  else if (typeof item.total_releases === 'number') manga.chapters = item.total_releases;
  return manga;
}

class Source {
  getSourceFeeds() {
    return [{ id: 'popular', name: 'Popular' }, ...TYPE_FEEDS];
  }

  async getSearchTags() {
    try {
      const html = await this.requestHTML(BASE);
      const state = extractInitialState(html);
      const data = findQueryData(state, (k) => k[0] === 'APP_INIT');
      const results = data && data.data && data.data.payload && data.data.payload.results;
      const genres = (results && results.comic_genres) || [];
      return genres
        .filter((g) => g && g.slug && g.name && g.is_active !== 0 && g.slug !== 'Unknown')
        .map((g) => ({ id: g.slug, label: g.name }));
    } catch (e) {
      console.error('GlobalComix getSearchTags failed: ' + (e && e.message));
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'comics') {
      return { results: [] };
    }
    if (metadata) return { results: [] };

    const feedId = (request && request.feed) || '';
    const typeSlug = TYPE_FEEDS.some((f) => f.id === feedId) ? feedId : '';
    const includedTags = (request && request.includedTags) || [];
    const genreSlug = includedTags[0] && includedTags[0].id;

    let path = '/browse';
    if (typeSlug) path += `/${encodeURIComponent(typeSlug)}`;
    if (genreSlug) path += `/${encodeURIComponent(genreSlug)}`;

    const html = await this.requestHTML(`${BASE}${path}`);
    const state = extractInitialState(html);
    const items = extractBrowseItems(state);

    const query = ((request && request.title) || '').trim().toLowerCase();
    const filtered = query ? items.filter((it) => (it.name || '').toLowerCase().includes(query)) : items;

    return { results: filtered.map(toPartialManga) };
  }

  async getMangaDetails(mangaId) {
    const url = `${BASE}/c/${encodeURIComponent(mangaId)}`;
    const html = await this.requestHTML(url);
    const state = extractInitialState(html);
    const data = findQueryData(state, (k) => k[0] === 'comicDetailsComic');
    const comic = data && data.data && data.data.payload && data.data.payload.results;
    if (!comic) throw new Error(`Comic details not found for ${mangaId}`);

    const artist = comic.artist || {};
    const author = normalizeWhitespace(artist.roman_name || artist.name || '');
    const status = mapComicStatus(comic.status_name);
    const langInfo = (Array.isArray(comic.comic_langs) && comic.comic_langs[0]) || {};

    const mangaInfo = {
      mangaId,
      title: normalizeWhitespace(comic.name) || mangaId,
      image: comic.image_url || comic.image_medium_url || comic.image_small_url || '',
      desc: normalizeWhitespace(comic.description),
      status,
      webURL: url,
      medium: 'comics',
    };
    if (author) mangaInfo.author = author;
    if (comic.category_name) mangaInfo.tags = [comic.category_name];
    if (typeof comic.total_pageviews === 'number') mangaInfo.views = comic.total_pageviews;
    if (typeof langInfo.total_published_releases === 'number') {
      mangaInfo.chapters = langInfo.total_published_releases;
    } else if (typeof comic.total_releases === 'number') {
      mangaInfo.chapters = comic.total_releases;
    }
    if (comic.year) mangaInfo.releaseDate = String(comic.year);
    if (status === 'COMPLETED') mangaInfo.completed = true;
    return { mangaInfo };
  }

  async getChapters(mangaId) {
    const url = `${BASE}/c/${encodeURIComponent(mangaId)}`;
    const html = await this.requestHTML(url);
    const state = extractInitialState(html);
    const data = findQueryData(state, (k) => k[0] === 'get-comic-releases');
    const releases = (data && data.data && data.data.payload && data.data.payload.results) || [];

    return releases
      .filter((r) => r && r.key && r.is_published === 1 && r.is_deleted !== 1)
      .map((r, idx) => {
        const parsedNum = parseFloat(r.chapter);
        const orderNum = typeof r.order === 'number' ? r.order : idx + 1;
        const number = Number.isFinite(parsedNum) ? parsedNum : orderNum;
        const time = parseSqlTime(r.published_time || r.original_published_time);
        const chapter = {
          id: r.key,
          chapterId: r.key,
          name: normalizeWhitespace(r.title) || `${r.release_type_name || 'Chapter'} ${r.chapter || number}`,
          number,
        };
        if (r.release_type_name) chapter.group = r.release_type_name;
        if (time !== undefined) chapter.time = time;
        return chapter;
      })
      .sort((a, b) => a.number - b.number);
  }

  async getChapterDetails(mangaId, chapterId) {
    const url = `${BASE}/c/${encodeURIComponent(mangaId)}/r/${encodeURIComponent(chapterId)}`;
    const html = await this.requestHTML(url);
    const state = extractInitialState(html);
    const data = findQueryData(state, (k) => k[0] === 'releaseDetailsRelease');
    const release = data && data.data && data.data.payload && data.data.payload.results;
    const thumbs = (release && release.page_thumbnails) || [];
    const objects = (release && release.page_objects) || [];

    const source = objects.length ? objects : thumbs;
    const pages = source
      .slice()
      .sort((a, b) => (a.page || 0) - (b.page || 0))
      .map((p) => (objects.length ? p.image_xl_url || p.image_small_url || p.url : p.url))
      .filter(Boolean);

    const declared = release && typeof release.page_count === 'number' ? release.page_count : null;
    if (declared !== null && pages.length < declared) {
      console.warn(
        `GlobalComix: release ${chapterId} served ${pages.length} of ${declared} pages` +
          (objects.length ? '' : ' (thumbnail set only, full-size pages not available anonymously)')
      );
    }

    return { id: chapterId, mangaId, pages };
  }

  async requestHTML(url) {
    return this.requestRaw(url);
  }

  async requestRaw(url) {
    const manager = App.createRequestManager({});
    const request = App.createRequest({
      url,
      method: 'GET',
      headers: { 'User-Agent': UA, Accept: 'text/html' },
    });
    const response = await manager.schedule(request);
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`HTTP ${response.status} for ${url}`);
    }
    return response.data;
  }
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      match: (u) => /globalcomix\.com\/img\/processed\/comic-cover\/.*_small\.webp/.test(u),
      high: (u) => u.replace(/_small\.webp/, '_large.webp'),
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
