const SITE_BASE = 'https://platinumlilyscan.com';
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const PAGE_SIZE = 24;
const FEEDS = [
  { id: 'latest', name: 'Latest Updates' },
  { id: 'title', name: 'A-Z' },
];

const ADULT_GENRE = /^(adult|adulto|hentai|smut|erotica|erótico|erotico|nsfw|\+18|18\+|porn)$/i;
const SUGGESTIVE_GENRE = /^(mature|maduro|ecchi)$/i;

function cleanText(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function absolute(url) {
  const u = String(url || '').trim();
  if (!u) return '';
  if (/^https?:\/\//i.test(u)) return u;
  if (u.indexOf('//') === 0) return 'https:' + u;
  return SITE_BASE + (u.charAt(0) === '/' ? '' : '/') + u;
}

function mapStatus(text) {
  const s = String(text || '').toLowerCase();
  if (s.includes('complet') || s.includes('finaliz') || s.includes('finished')) return 'COMPLETED';
  if (s.includes('hiatus') || s.includes('pausa')) return 'HIATUS';
  if (s.includes('cancel') || s.includes('dropped')) return 'CANCELLED';
  if (s.includes('ongoing') || s.includes('curso') || s.includes('emisi') || s.includes('public')) return 'ONGOING';
  return 'UNKNOWN';
}

function genreNames(genres) {
  if (!Array.isArray(genres)) return [];
  return genres.map((g) => cleanText(g && (g.name || (g.genre && g.genre.name)))).filter(Boolean);
}

function ageOf(cr, tags) {
  const c = String(cr || '').toLowerCase();
  if (c === 'pornographic' || c === 'erotica' || c === 'adult' || tags.some((t) => ADULT_GENRE.test(t))) return 18;
  if (c === 'suggestive' || c === 'mature' || tags.some((t) => SUGGESTIVE_GENRE.test(t))) return 16;
  return undefined;
}

class Source {
  constructor() {
    this.catalogCache = null;
    this.detailCache = new Map();
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 4 } });
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async loadCatalog() {
    if (this.catalogCache && Date.now() - this.catalogCache.at < 300000) return this.catalogCache.items;
    const arr = await this.requestJSON(`${SITE_BASE}/api/series`);
    const items = (Array.isArray(arr) ? arr : []).filter((s) => s && s.slug && s.title && s.visible !== false);
    this.catalogCache = { at: Date.now(), items };
    return items;
  }

  async getSearchTags() {
    try {
      const items = await this.loadCatalog();
      const map = new Map();
      items.forEach((s) => {
        genreNames(s.genres).forEach((name) => {
          const key = name.toLowerCase();
          if (!map.has(key)) map.set(key, { id: key, label: name });
        });
      });
      return [...map.values()].sort((a, b) => a.label.localeCompare(b.label));
    } catch (e) {
      console.error('PlatinumLilyScan getSearchTags failed: ' + (e && e.message));
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'comics') return { results: [] };
    const query = cleanText(request && request.title).toLowerCase();
    const tags = ((request && request.includedTags) || []).map((t) => cleanText(t && (t.id || t.label)).toLowerCase()).filter(Boolean);
    const feed = (request && request.feed) || 'latest';
    const page = (metadata && metadata.page) || 1;

    let list = (await this.loadCatalog()).slice();
    if (query) {
      list = list.filter((s) => `${s.title || ''} ${s.altTitles || ''} ${s.slug || ''}`.toLowerCase().indexOf(query) >= 0);
    }
    if (tags.length > 0) {
      list = list.filter((s) => {
        const g = genreNames(s.genres).map((x) => x.toLowerCase());
        return tags.every((t) => g.indexOf(t) >= 0);
      });
    }
    if (feed === 'title') list.sort((a, b) => String(a.title || '').localeCompare(String(b.title || '')));
    else list.sort((a, b) => (Date.parse(b.updatedAt || b.createdAt || '') || 0) - (Date.parse(a.updatedAt || a.createdAt || '') || 0));

    const start = (page - 1) * PAGE_SIZE;
    const results = list.slice(start, start + PAGE_SIZE).map((s) => {
      const g = genreNames(s.genres);
      const age = ageOf(s.contentRating, g);
      const card = {
        mangaId: s.slug,
        title: cleanText(s.title),
        image: absolute(s.coverUrl),
        referer: SITE_BASE + '/',
        tags: g,
        summary: cleanText(s.description) || undefined,
        webURL: `${SITE_BASE}/series/${encodeURIComponent(s.slug)}`,
        medium: 'comics',
      };
      if (age !== undefined) card.ageRating = age;
      return card;
    }).filter((r) => r.mangaId && r.title && r.image);
    return { results, metadata: start + PAGE_SIZE < list.length ? { page: page + 1 } : undefined };
  }

  async loadSeries(mangaId) {
    const kept = this.detailCache.get(mangaId);
    if (kept && Date.now() - kept.at < 300000) return kept.data;
    const data = await this.requestJSON(`${SITE_BASE}/api/series/${encodeURIComponent(mangaId)}`);
    if (!data || !data.id) throw new Error('PlatinumLilyScan: title not found');
    this.detailCache.set(mangaId, { at: Date.now(), data });
    return data;
  }

  async getMangaDetails(mangaId) {
    const data = await this.loadSeries(mangaId);
    const tags = genreNames(data.genres);
    const status = mapStatus(data.status);
    const people = [cleanText(data.author), cleanText(data.artist)].filter((p, i, a) => p && a.indexOf(p) === i);
    const age = ageOf(data.contentRating, tags);
    const info = {
      title: cleanText(data.title) || mangaId,
      image: absolute(data.coverUrl),
      referer: SITE_BASE + '/',
      author: people.join(', '),
      desc: cleanText(data.description) || cleanText(data.title),
      status,
      completed: status === 'COMPLETED',
      tags,
      webURL: `${SITE_BASE}/series/${encodeURIComponent(data.slug || mangaId)}`,
      medium: 'comics',
    };
    if (data.year) info.releaseDate = String(data.year);
    if (age !== undefined) info.ageRating = age;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const data = await this.loadSeries(mangaId);
    const raw = Array.isArray(data.chapters) ? data.chapters : [];
    const rows = [];
    const seen = new Set();
    raw.forEach((c) => {
      if (!c || !c.id || seen.has(c.id)) return;
      seen.add(c.id);
      const num = typeof c.number === 'number' ? c.number : parseFloat(String(c.number || 0));
      const name = c.title ? `Capítulo ${num} - ${cleanText(c.title)}` : `Capítulo ${num}`;
      const time = Date.parse(c.publishedAt || c.createdAt || '');
      const ch = {
        id: c.id,
        chapterId: c.id,
        name,
        number: Number.isFinite(num) ? num : 0,
      };
      if (c.volume !== null && c.volume !== undefined && String(c.volume).trim()) ch.volume = String(c.volume);
      if (Number.isFinite(time)) ch.time = time;
      rows.push(ch);
    });
    rows.sort((a, b) => a.number - b.number);
    let last = -Infinity;
    return rows.map((r) => {
      let number = r.number;
      if (number <= last) number = Math.round((last + 0.0001) * 10000) / 10000;
      last = number;
      const ch = { id: r.id, chapterId: r.id, name: r.name, number };
      if (r.volume !== undefined) ch.volume = r.volume;
      if (r.time !== undefined) ch.time = r.time;
      return ch;
    });
  }

  async getChapterDetails(mangaId, chapterId) {
    const data = await this.loadSeries(mangaId);
    const ch = (data.chapters || []).find((c) => c && c.id === chapterId);
    if (!ch || !Array.isArray(ch.pages)) throw new Error('PlatinumLilyScan: chapter pages not found');
    const pages = ch.pages
      .slice()
      .sort((a, b) => (Number(a.pageNum) || 0) - (Number(b.pageNum) || 0))
      .map((p) => absolute(p && p.imageUrl))
      .filter(Boolean);
    if (pages.length === 0) throw new Error('PlatinumLilyScan returned no pages for this chapter');
    return { id: chapterId, mangaId, pages, referer: SITE_BASE + '/' };
  }

  async requestJSON(url) {
    const response = await this.requests.schedule(App.createRequest({
      url,
      method: 'GET',
      headers: { 'User-Agent': UA, Accept: 'application/json' },
    }));
    if (response.status < 200 || response.status >= 300) throw new Error(`PlatinumLilyScan HTTP ${response.status}`);
    return JSON.parse(response.data);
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
