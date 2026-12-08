const SITE_BASE = 'https://keikomik.net';
const LIST_API = `${SITE_BASE}/api/list`;
const SEARCH_API = `${SITE_BASE}/api/search`;
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const PAGE_LIMIT = 30;

function qs(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

function cleanText(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

const FEED_SORT = {
  update: { sort: 'UpdateAt', direction: 'desc' },
  new: { sort: 'CreateAt', direction: 'desc' },
  popular: { sort: 'views', direction: 'desc' },
  rating: { sort: 'rate', direction: 'desc' },
  az: { sort: 'name', direction: 'asc' },
  za: { sort: 'name', direction: 'desc' },
};

function extractNextData(html) {
  const m = (html || '').match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return null;
  try {
    return JSON.parse(m[1]);
  } catch (e) {
    return null;
  }
}

function toEpochMs(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const t = Date.parse(value);
    if (Number.isFinite(t)) return t;
  }
  return undefined;
}

function mapStatus(text) {
  const s = (text || '').toLowerCase();
  if (s.includes('ongoing')) return 'ONGOING';
  if (s.includes('complet')) return 'COMPLETED';
  if (s.includes('hiatus')) return 'HIATUS';
  if (s.includes('cancel') || s.includes('dropped')) return 'CANCELLED';
  return 'UNKNOWN';
}

function mangaWebURL(mangaId) {
  return `${SITE_BASE}/komik/${encodeURIComponent(mangaId)}`;
}

function toPartialManga(x) {
  if (!x || !x.slug || !x.name || !x.image) return null;
  const manga = {
    mangaId: x.slug,
    title: x.name,
    image: x.image,
    webURL: mangaWebURL(x.slug),
    medium: 'comics',
  };
  if (Number.isFinite(x.largestKey)) {
    manga.chapters = x.largestKey;
  } else if (x.Komik && typeof x.Komik === 'object') {
    const n = Object.keys(x.Komik).length;
    if (n > 0) manga.chapters = n;
  }
  if (Array.isArray(x.genre) && x.genre.length > 0) manga.tags = x.genre.slice();
  if (typeof x.description === 'string' && x.description) manga.summary = x.description;
  if (typeof x.rate === 'number' && Number.isFinite(x.rate)) manga.rating = x.rate;
  if (typeof x.views === 'number' && Number.isFinite(x.views)) manga.views = x.views;
  if (typeof x.status === 'string' && x.status) manga.completed = mapStatus(x.status) === 'COMPLETED';
  return manga;
}

class Source {
  getSourceFeeds() {
    return [
      { id: 'update', name: 'Latest Update' },
      { id: 'new', name: 'New' },
      { id: 'popular', name: 'Popular' },
      { id: 'rating', name: 'Top Rated' },
      { id: 'az', name: 'A-Z' },
      { id: 'za', name: 'Z-A' },
    ];
  }

  async getSearchTags() {
    try {
      const html = await this.requestHTML(`${SITE_BASE}/list`);
      const tags = [];
      const re = /<option value="([^"]*)">([^<]*)<\/option>/g;
      let m;
      while ((m = re.exec(html)) !== null) {
        const id = cleanText(m[1]);
        const label = cleanText(m[2]);
        if (id && label) tags.push({ id, label });
      }
      return tags;
    } catch (e) {
      console.error('Keikomik getSearchTags failed: ' + (e && e.message));
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'comics') {
      return { results: [] };
    }

    const query = (request && request.title) || '';

    if (query) {
      const url = `${SEARCH_API}?${qs({ q: query })}`;
      const json = await this.requestJSON(url);
      const raw = Array.isArray(json) ? json : [];
      const results = raw.map(toPartialManga).filter(Boolean);
      return { results, metadata: undefined };
    }

    const page = (metadata && metadata.page) || 1;
    const feedId = (request && request.feed) || 'update';
    const feed = FEED_SORT[feedId] || FEED_SORT.update;
    const includedTags = (request && request.includedTags) || [];
    const genre = includedTags.length > 0 && includedTags[0] && typeof includedTags[0].id === 'string'
      ? includedTags[0].id
      : undefined;

    const url = `${LIST_API}?${qs({ page, limit: PAGE_LIMIT, sort: feed.sort, direction: feed.direction, genre })}`;
    const json = await this.requestJSON(url);
    const data = json && Array.isArray(json.data) ? json.data : [];
    const results = data.map(toPartialManga).filter(Boolean);
    const hasNext = !!(json && json.hasNextPage);

    return { results, metadata: results.length > 0 && hasNext ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const url = mangaWebURL(mangaId);
    const html = await this.requestHTML(url);
    const next = extractNextData(html);
    const item = next && next.props && next.props.pageProps && next.props.pageProps.item;
    if (!item) {
      throw new Error(`Keikomik: no manga data found for "${mangaId}"`);
    }

    const tags = Array.isArray(item.genre) ? item.genre.slice() : [];
    if (Array.isArray(item.themes)) {
      item.themes.forEach((t) => {
        if (t && tags.indexOf(t) === -1) tags.push(t);
      });
    }

    const author = [item.author, item.artist]
      .filter((v, i, arr) => typeof v === 'string' && v && arr.indexOf(v) === i)
      .join(', ');

    const mangaInfo = {
      title: item.name || mangaId,
      image: item.image || '',
      desc: item.description || '',
      status: mapStatus(item.status),
      tags,
      webURL: url,
      medium: 'comics',
    };
    if (author) mangaInfo.author = author;
    if (typeof item.rate === 'number' && Number.isFinite(item.rate)) mangaInfo.rating = item.rate;
    if (typeof item.views === 'number' && Number.isFinite(item.views)) mangaInfo.views = item.views;
    if (item.rilis) mangaInfo.releaseDate = String(item.rilis);
    mangaInfo.completed = mangaInfo.status === 'COMPLETED';

    return { mangaInfo };
  }

  async getChapters(mangaId) {
    const url = mangaWebURL(mangaId);
    const html = await this.requestHTML(url);
    const next = extractNextData(html);
    const item = next && next.props && next.props.pageProps && next.props.pageProps.item;
    const komik = (item && item.Komik) || {};

    const numbers = Object.keys(komik)
      .map((k) => parseFloat(k))
      .filter((n) => Number.isFinite(n))
      .sort((a, b) => a - b);

    return numbers.map((n) => {
      const key = String(n);
      const entry = komik[key] || {};
      const chapterId = `${mangaId}-chapter-${key}`;
      const chapter = {
        id: chapterId,
        chapterId,
        name: `Chapter ${key}`,
        number: n,
      };
      const time = toEpochMs(entry.UpdateAt !== undefined ? entry.UpdateAt : entry.CreateAt);
      if (time !== undefined) chapter.time = time;
      return chapter;
    });
  }

  async getChapterDetails(mangaId, chapterId) {
    const url = `${SITE_BASE}/chapter/${encodeURIComponent(chapterId)}`;
    const html = await this.requestHTML(url);
    const next = extractNextData(html);
    const pageProps = next && next.props && next.props.pageProps;
    const subItem = pageProps && pageProps.subItem;
    const pages = subItem && Array.isArray(subItem.img)
      ? subItem.img.filter((p) => typeof p === 'string' && p)
      : [];

    return { id: chapterId, mangaId, pages };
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
    const manager = App.createRequestManager({});
    const request = App.createRequest({
      url,
      method: 'GET',
      headers: { 'User-Agent': UA, Accept: 'application/json' },
    });
    const response = await manager.schedule(request);
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`HTTP ${response.status}`);
    }
    return JSON.parse(response.data);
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
