const SITE = 'https://www.nfb.ca';
const API = 'https://publicapi.nfb.ca/api/v5';
const IMG = 'https://assets.nfbcdn.ca/medias/norman/';
const PAGE_SIZE = 30;

const FEEDS = [
  { id: 'recent', name: 'Newest Films', query: 'sort=year%3Adesc' },
  { id: 'animation', name: 'Animation', query: 'genre=Animation&sort=year%3Adesc' },
  { id: 'documentary', name: 'Documentaries', query: 'genre=Documentary&sort=year%3Adesc' },
  { id: 'fiction', name: 'Fiction', query: 'genre=Fiction&sort=year%3Adesc' },
  { id: 'family', name: 'For Young Viewers', query: 'age_level_max=8&sort=year%3Adesc' },
  { id: 'classics', name: 'Classics before 1960', query: 'year_max=1959&sort=year%3Aasc' },
];

const GENRES = ['Animation', 'Documentary', 'Fiction', 'Experimental'];
const FIELDS = ['slug', 'year', 'duration', 'thumbnail', 'jacket', 'geoblocked', 'availability', 'warning', 'genres'];

function clean(text) {
  return String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
}

function plain(html) {
  const text = String(html || '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n');
  const $ = cheerio.load(`<div id="t">${text}</div>`);
  return $('#t').text().split('\n').map((l) => clean(l)).filter(Boolean).join('\n\n');
}

function slugOf(mangaId) {
  const slug = String(mangaId || '').trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(slug)) throw new Error('NFB: unknown title id ' + mangaId);
  return slug;
}

function art(item) {
  if (item.jacket) return `${IMG}${item.jacket}?w=480&h=720`;
  if (item.thumbnail) return `${IMG}${item.thumbnail}?w=640&h=360`;
  return '';
}

function free(item) {
  return item && !item.geoblocked && !(item.availability && item.availability.is_public === false);
}

function jsonAt(text, at) {
  let depth = 0;
  let inString = false;
  for (let i = at; i < text.length; i++) {
    const c = text.charAt(i);
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return JSON.parse(text.slice(at, i + 1));
  }
  throw new Error('NFB: the player page holds no readable settings');
}

class Source {
  constructor() {
    this.requests = App.createRequestManager();
    this.films = new Map();
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async get(url, accept) {
    let response = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        response = await this.requests.schedule(
          App.createRequest({ url: attempt ? `${url}${url.indexOf('?') >= 0 ? '&' : '?'}r=${Date.now()}` : url, method: 'GET', headers: { Accept: accept || 'application/json' } })
        );
      } catch (e) {
        if (e && (e.kind === 'challenge' || e.kind === 'blocked')) throw e;
        if (attempt) throw e;
        continue;
      }
      if (response.status < 500 && response.status !== 429) break;
    }
    if (response.status === 404) throw new Error('NFB: not found (HTTP 404)');
    if (response.status < 200 || response.status >= 300) throw new Error(`NFB: HTTP ${response.status}`);
    return String(response.data || '');
  }

  async json(url) {
    const text = await this.get(url);
    try {
      return JSON.parse(text);
    } catch (e) {
      throw new Error('NFB: the catalog did not answer with data');
    }
  }

  card(item) {
    const bits = [];
    if (item.year) bits.push(String(item.year));
    if (item.duration >= 60) bits.push(`${Math.round(item.duration / 60)} min`);
    const out = { mangaId: item.slug, title: clean(item.title), image: art(item), summary: bits.join(', '), ageRating: item.warning ? 16 : 0, medium: 'anime' };
    if (item.year) out.year = String(item.year);
    return out;
  }

  async getSearchTags() {
    if (this.tags) return this.tags;
    const tags = GENRES.map((g) => ({ id: `genre:${g}`, label: g }));
    try {
      const data = await this.json(`${API}/subjects?category_type=general&locale=en`);
      for (const s of (data && data.items) || []) {
        if (s && s.slug && s.name) tags.push({ id: `subject:${s.slug}`, label: clean(s.name) });
      }
      this.tags = tags;
    } catch (e) {
      console.error('NFB: the subject list failed:', e && e.message);
    }
    return tags;
  }

  async getSearchResults(request, metadata) {
    const title = clean(request && request.title);
    const page = Math.max(1, (metadata && metadata.page) || 1);
    const picked = ((request && request.includedTags) || []).map((t) => String((t && t.id) || ''));
    const filters = [];
    for (const id of picked) {
      const [kind, value] = id.split(':');
      if ((kind === 'genre' || kind === 'subject') && value) filters.push(`${kind}=${encodeURIComponent(value)}`);
    }
    if (title) filters.push(`query=${encodeURIComponent(title)}`);
    let query = filters.join('&');
    if (!query) {
      const feed = FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0];
      query = feed.query;
    }
    const fields = FIELDS.map((f) => `include_fields=${f}`).join('&');
    const data = await this.json(`${API}/works?category=film&subset=nfb%2Fpublished&locale=en&size=${PAGE_SIZE}&page=${page}&${fields}&${query}`);
    const items = (data && data.items) || [];
    const results = items.filter((i) => i && i.slug && free(i)).map((i) => this.card(i));
    const pages = (data && data.meta && data.meta.pagination && data.meta.pagination.pages) || 0;
    return { results, metadata: page < pages ? { page: page + 1 } : undefined };
  }

  async film(slug) {
    const hit = this.films.get(slug);
    if (hit && Date.now() - hit.at < 60000) return hit.item;
    const data = await this.json(`${API}/films/${encodeURIComponent(slug)}?locale=en`);
    const item = data && data.item;
    if (!item || !item.title) throw new Error('NFB: film not found');
    this.films.set(slug, { at: Date.now(), item });
    if (this.films.size > 30) this.films.delete(this.films.keys().next().value);
    return item;
  }

  async getMangaDetails(mangaId) {
    const slug = slugOf(mangaId);
    const f = await this.film(slug);
    const names = (list) => (list || []).map((p) => clean(`${p.first_name || ''} ${p.last_name || ''}`)).filter(Boolean);
    const directors = names(f.directors);
    const tags = (f.genres || []).concat((f.subjects || []).map((s) => s && s.name)).map((t) => clean(t)).filter(Boolean);
    const summary = [plain(f.description), f.warning ? clean(f.warning) : ''].filter(Boolean).join('\n\n');
    const info = {
      title: clean(f.title),
      image: art(f),
      desc: summary || undefined,
      author: directors.join(', ') || undefined,
      status: 'COMPLETED',
      completed: true,
      tags,
      webURL: `${SITE}/film/${slug}/`,
      medium: 'anime',
      ageRating: f.warning ? 16 : 0,
    };
    if (f.year) info.year = String(f.year);
    if (f.story_art_horizontal) info.banner = `${IMG}${f.story_art_horizontal}?w=1280&h=720`;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const slug = slugOf(mangaId);
    const f = await this.film(slug);
    if (!free(f)) throw new Error('NFB: this film is not free to watch in your country');
    const row = { id: 'film', chapterId: 'film', name: 'Full film', number: 1 };
    if (f.duration >= 60) row.duration = Math.round(f.duration);
    if (f.thumbnail) row.thumbnail = `${IMG}${f.thumbnail}?w=640&h=360`;
    return [row];
  }

  async getVideos(mangaId, chapterId) {
    const slug = slugOf(mangaId);
    const html = await this.get(`${SITE}/film/${slug}/embed/player/`, 'text/html');
    const at = html.indexOf('window.IFRAME_OPTIONS = ');
    if (at < 0) throw new Error('NFB: this film has no player here');
    const options = jsonAt(html, html.indexOf('{', at));
    const videos = [];
    if (/^https:\/\/\S+\.m3u8/.test(String(options.source || ''))) videos.push({ url: String(options.source), quality: 'Auto', server: 'NFB' });
    if (/^https:\/\/\S+\.m3u8/.test(String(options.dvSource || ''))) videos.push({ url: String(options.dvSource), quality: 'Auto', server: 'NFB Described Video' });
    if (!videos.length) throw new Error('NFB: this film has no stream here (it may not be free in your country)');
    return videos;
  }

  async getChapterDetails(mangaId, chapterId) {
    return { id: chapterId, mangaId, pages: [] };
  }
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      hosts: ['assets.nfbcdn.ca'],
      match: (u) => /[?&](w|width)=\d{3,4}(&|$)/.test(u) && !/\/_next\/image/.test(u) && !/i[0-3]\.wp\.com/.test(u),
      low: (u) => (Number(/[?&](?:w|width)=(\d+)/.exec(u)[1]) <= 240 ? u : u.replace(/([?&](?:w|width)=)\d+/, (m, k) => k + '240').replace(/&(?:h|height)=\d+/, '')),
      high: (u) => (Number(/[?&](?:w|width)=(\d+)/.exec(u)[1]) >= 720 ? u : u.replace(/([?&](?:w|width)=)\d+/, (m, k) => k + '720').replace(/&(?:h|height)=\d+/, '')),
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
