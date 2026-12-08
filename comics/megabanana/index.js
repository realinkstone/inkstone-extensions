const SITE_BASE = 'https://megabanana.mx';
const API_BASE = `${SITE_BASE}/wp-json/megabanana/v1`;
const WP_API = `${SITE_BASE}/wp-json/wp/v2`;
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const FEEDS = [
  { id: 'latest', name: 'Latest Updates', category: 'comics' },
  { id: 'marvel', name: 'Marvel', category: 'marvel' },
  { id: 'dc', name: 'DC', category: 'dc' },
  { id: 'independientes', name: 'Independientes', category: 'independientes' },
  { id: 'random', name: 'Aleatorio', category: 'comics', random: true },
];

const GENRES = [
  { id: 'marvel', label: 'Marvel' },
  { id: 'dc', label: 'DC' },
  { id: 'dark-horse', label: 'Dark Horse' },
  { id: 'image', label: 'Image' },
  { id: 'idw', label: 'IDW' },
  { id: 'dynamite', label: 'Dynamite' },
  { id: 'vertigo', label: 'Vertigo' },
  { id: 'independientes', label: 'Independientes' },
  { id: 'manga', label: 'Manga' },
];

const MATURE = /\b(?:crossed|neonomicon|providence|the boys|preacher|predicador|transmetropolitan|wolverine max|vampirella|sin city|sandman|the darkness|watchmen|v de vendetta|witchblade|lady death)\b|\bhappy!/i;

function cleanText(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function stripHtml(html) {
  if (!html) return '';
  return cleanText(cheerio.load(String(html)).text());
}

function extractDescription(html) {
  if (!html) return '';
  const $ = cheerio.load(String(html));
  $('script, style, ins, noscript, iframe, .megab-entity-placement').remove();
  const paras = [];
  $('p').each((_, el) => {
    const t = cleanText($(el).text());
    if (t) paras.push(t);
  });
  if (paras.length > 0) return paras.join('\n\n');
  return cleanText($.root().text());
}

function cleanComicTitle(raw) {
  let t = stripHtml(raw);
  t = t.replace(/^Leer\s+/i, '');
  t = t.replace(/\s*(?:C[óo]mics?\s+)?Online\s+en\s+Espa[ñn]ol\s*$/i, '');
  t = t.replace(/\s*C[óo]mic\s+en\s+Espa[ñn]ol\s*$/i, '');
  return cleanText(t) || stripHtml(raw);
}

function absolute(url) {
  const u = String(url || '').trim();
  if (!u) return '';
  if (/^https?:\/\//i.test(u)) return u;
  if (u.indexOf('//') === 0) return 'https:' + u;
  return SITE_BASE + (u.charAt(0) === '/' ? '' : '/') + u;
}

class Source {
  constructor() {
    this.readerCache = new Map();
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 4 } });
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  getSearchTags() {
    return GENRES.map((g) => ({ id: g.id, label: g.label }));
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'comics') return { results: [] };
    const query = cleanText(request && request.title);
    const feed = FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0];
    const tags = ((request && request.includedTags) || []).map((t) => cleanText(t && (t.id || t.label)).toLowerCase()).filter(Boolean);
    const page = (metadata && metadata.page) || 1;
    const perPage = 30;

    const category = tags.length > 0 ? tags[0] : (query ? 'comics' : feed.category);
    const results = [];
    const seen = new Set();
    let at = page;
    let totalPages = 1;
    for (let fetched = 0; ; fetched++) {
      const params = [`page=${at}`, `per_page=${perPage}`, `category=${encodeURIComponent(category)}`];
      if (query) params.push(`search=${encodeURIComponent(query)}`);
      else if (feed.random && tags.length === 0) params.push('random=true');

      const json = await this.requestJSON(`${API_BASE}/catalog?${params.join('&')}`);
      const items = Array.isArray(json && json.items) ? json.items : [];

      items.forEach((it) => {
        if (!it || !it.id || it.readerReady === false) return;
        const mangaId = String(it.id);
        if (seen.has(mangaId)) return;
        const title = cleanComicTitle(it.title);
        const image = absolute(it.thumbnail);
        if (!title || !image) return;
        seen.add(mangaId);
        results.push({
          mangaId,
          title,
          image,
          referer: SITE_BASE + '/',
          summary: cleanText(it.excerpt) || undefined,
          webURL: absolute(it.url || `/?p=${mangaId}`),
          medium: 'comics',
          ageRating: MATURE.test(title) ? 16 : 0,
        });
      });

      totalPages = Number(json && json.pages) || 1;
      if (feed.random || results.length >= 10 || at >= totalPages || fetched >= 9) break;
      at += 1;
    }

    const hasNext = at < totalPages && !feed.random;
    return { results, metadata: hasNext ? { page: at + 1 } : undefined };
  }

  async loadReader(mangaId, chapterNum) {
    const key = `${mangaId}:${chapterNum || 'default'}`;
    const kept = this.readerCache.get(key);
    if (kept && Date.now() - kept.at < 300000) return kept.data;
    const qs = chapterNum ? `?chapter=${encodeURIComponent(chapterNum)}` : '';
    const data = await this.requestJSON(`${API_BASE}/reader/${encodeURIComponent(mangaId)}${qs}`);
    this.readerCache.set(key, { at: Date.now(), data });
    if (!chapterNum && data && data.currentChapter !== undefined) {
      this.readerCache.set(`${mangaId}:${data.currentChapter}`, { at: Date.now(), data });
    }
    return data;
  }

  async getMangaDetails(mangaId) {
    const post = await this.requestJSON(`${WP_API}/posts/${encodeURIComponent(mangaId)}?_embed`);
    const title = cleanComicTitle(post && post.title && post.title.rendered) || mangaId;
    const media = post && post._embedded && post._embedded['wp:featuredmedia'] && post._embedded['wp:featuredmedia'][0];
    const image = absolute(media && media.source_url);
    const desc = extractDescription(post && post.content && post.content.rendered) || stripHtml(post && post.excerpt && post.excerpt.rendered) || title;
    const tags = [];
    const termGroups = (post && post._embedded && post._embedded['wp:term']) || [];
    termGroups.forEach((group) => {
      if (!Array.isArray(group)) return;
      group.forEach((t) => {
        const name = cleanText(t && t.name);
        if (name && name.toLowerCase() !== 'comics' && tags.indexOf(name) < 0) tags.push(name);
      });
    });
    const status = /\(fin\)|completa|completo/i.test(title) ? 'COMPLETED' : 'ONGOING';
    return {
      mangaInfo: {
        title,
        image,
        referer: SITE_BASE + '/',
        desc,
        status,
        completed: status === 'COMPLETED',
        tags,
        webURL: absolute((post && post.link) || `/?p=${mangaId}`),
        medium: 'comics',
        ageRating: MATURE.test(title) ? 16 : 0,
      },
    };
  }

  async getChapters(mangaId) {
    const data = await this.loadReader(mangaId);
    const raw = Array.isArray(data && data.chapters) ? data.chapters : [];
    const rows = [];
    const seen = new Set();
    raw.forEach((c, idx) => {
      if (!c) return;
      const cid = String(c.number !== undefined && c.number !== null ? c.number : idx + 1);
      if (seen.has(cid)) return;
      seen.add(cid);
      const num = parseFloat(cid);
      const name = cleanText(c.title) || `Capítulo ${cid}`;
      rows.push({
        id: cid,
        chapterId: cid,
        name,
        number: Number.isFinite(num) ? num : idx + 1,
      });
    });
    rows.sort((a, b) => a.number - b.number);
    let last = -Infinity;
    return rows.map((r) => {
      let number = r.number;
      if (number <= last) number = Math.round((last + 0.0001) * 10000) / 10000;
      last = number;
      return { id: r.id, chapterId: r.id, name: r.name, number };
    });
  }

  async getChapterDetails(mangaId, chapterId) {
    const data = await this.loadReader(mangaId, chapterId);
    const list = Array.isArray(data && data.pages) ? data.pages : [];
    const pages = list.map((u) => absolute(u)).filter(Boolean);
    if (pages.length === 0) throw new Error('MegaBanana returned no pages for this chapter');
    return { id: chapterId, mangaId, pages, referer: SITE_BASE + '/' };
  }

  async requestJSON(url) {
    const response = await this.requests.schedule(App.createRequest({
      url,
      method: 'GET',
      headers: { 'User-Agent': UA, Accept: 'application/json', Referer: SITE_BASE + '/' },
    }));
    if (response.status < 200 || response.status >= 300) throw new Error(`MegaBanana HTTP ${response.status}`);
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
