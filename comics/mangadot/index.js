const SITE = 'https://mangadot.net';
const API = 'https://mangadot.net/api';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const FEEDS = [
  { id: 'latest', name: 'Latest Updates', sortBy: 'latest', sortOrder: 'desc' },
  { id: 'popular', name: 'Most Viewed', sortBy: 'views', sortOrder: 'desc' },
  { id: 'tracked', name: 'Most Tracked', sortBy: 'tracked', sortOrder: 'desc' },
  { id: 'top', name: 'Top Rated', sortBy: 'rating', sortOrder: 'desc' },
  { id: 'chapters', name: 'Most Chapters', sortBy: 'chapters', sortOrder: 'desc' },
  { id: 'az', name: 'A to Z', sortBy: 'alphabetical', sortOrder: 'asc' },
];

const GENRES_FALLBACK = [
  'Action', 'Adventure', 'Comedy', 'Drama', 'Fantasy', 'Horror', 'Mystery', 'Romance', 'Sci-Fi', 'Slice of Life', 'Sports', 'Supernatural', 'Thriller', 'Isekai', 'Martial Arts',
  'Psychological', 'Shounen', 'Shoujo', 'Seinen', 'Josei', 'Mecha', 'Historical', 'School Life', 'Harem', 'Ecchi', 'Music', 'Cooking', 'Medical', 'Crime', 'Tragedy', 'Reincarnation',
  'Regression', 'System', 'Villainess', 'Webtoon', 'Manhwa', 'Manhua', 'Manga', 'Yuri', 'Gender Bender', 'Mature', 'Gore', 'Loli', 'Shota', 'Femdom',
];

const EXPLICIT_GENRES = ['hentai', 'erotica', 'smut', 'adult', 'uncensored', 'sexual violence', 'lolicon', 'shotacon', 'futanari'];
const SUGGESTIVE_GENRES = ['ecchi', 'mature', 'loli', 'shota', 'gore', 'doujinshi', 'femdom', 'incest'];

const STATUS = { ongoing: 'ONGOING', completed: 'COMPLETED', hiatus: 'HIATUS', cancelled: 'CANCELLED', canceled: 'CANCELLED' };

function pause(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function oneLine(text) {
  return String(text === undefined || text === null ? '' : text).replace(/\s+/g, ' ').trim();
}

function ageOf(x) {
  const word = String((x && x.content_rating) || '').toLowerCase();
  const genres = (Array.isArray(x && x.genres) ? x.genres : []).map((g) => String(g).toLowerCase());
  const has = (list) => genres.some((g) => list.indexOf(g) >= 0);
  if (word === 'pornographic' || word === 'erotica' || (x && x.is_blurworthy) || has(EXPLICIT_GENRES)) return 18;
  if (word === 'suggestive' || (x && x.is_adult) || has(SUGGESTIVE_GENRES)) return 16;
  return 0;
}

function coverOf(photo, width) {
  const p = oneLine(photo);
  if (!p) return '';
  if (/^https?:\/\//i.test(p)) return p;
  const m = /^\/uploads\/([^?#]+)$/.exec(p);
  if (m) return `${SITE}/uploads/thumbs/${width}/${m[1]}.webp`;
  return p.charAt(0) === '/' ? SITE + p : '';
}

function pageUrl(u) {
  const s = oneLine(u);
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  return s.charAt(0) === '/' ? SITE + s : `${SITE}/${s}`;
}

function authorsOf(raw) {
  let list = raw;
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw);
    } catch (e) {
      list = raw ? [raw] : [];
    }
  }
  return (Array.isArray(list) ? list : []).map((a) => oneLine(a)).filter(Boolean);
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.pending = new Map();
    this.genres = null;
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    if (!this.genres) {
      let names = null;
      try {
        const data = await this.api('/manga/genres');
        if (Array.isArray(data) && data.length) names = data.map((g) => oneLine(g)).filter(Boolean);
      } catch (e) {
        console.error('MangaDot genre list failed: ' + (e && e.message));
      }
      this.genres = names || GENRES_FALLBACK;
    }
    return this.genres.map((name) => ({ id: name, label: name }));
  }

  async api(path) {
    let last = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await this.requests.schedule(App.createRequest({ url: `${API}${path}`, method: 'GET', headers: { 'User-Agent': UA, Accept: 'application/json' } }));
        if (response.status !== 429 && (response.status < 502 || response.status > 504)) {
          if (response.status === 404) throw new Error('MangaDot: not found (HTTP 404)');
          if (response.status < 200 || response.status >= 300) throw new Error(`MangaDot: HTTP ${response.status}`);
          try {
            return typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
          } catch (e) {
            throw new Error('MangaDot answered something that is not JSON');
          }
        }
        last = response;
      } catch (e) {
        if (attempt === 1 || /MangaDot/.test(String(e.message))) throw e;
      }
      await pause(700);
    }
    throw new Error(`MangaDot: HTTP ${last ? last.status : 0}`);
  }

  async getSearchResults(request, metadata) {
    const query = oneLine(request && request.title);
    const feed = FEEDS.find((f) => f.id === ((request && request.feed) || FEEDS[0].id)) || FEEDS[0];
    const included = Array.isArray(request && request.includedTags) ? request.includedTags : [];
    const names = included.map((t) => oneLine(t && typeof t === 'object' ? t.id || t.label : t)).filter(Boolean);
    const page = (metadata && Number(metadata.page)) || 1;
    const cursor = metadata && typeof metadata.cursor === 'string' ? metadata.cursor : '';
    const sortBy = query ? 'relevance' : feed.sortBy;
    const sortOrder = query ? 'desc' : feed.sortOrder;
    let path = `/search?sortBy=${sortBy}&sortOrder=${sortOrder}`;
    if (query) path += `&search=${encodeURIComponent(query)}`;
    if (names.length) path += `&genres=${encodeURIComponent(names.join(','))}`;
    path += cursor ? `&cursor=${encodeURIComponent(cursor)}` : `&page=${page}`;
    const data = await this.api(path);
    const list = Array.isArray(data && data.manga_list) ? data.manga_list : [];
    const results = [];
    for (const it of list) {
      const title = oneLine(it && it.title);
      if (!it || !it.id || !title) continue;
      const card = { mangaId: String(it.id), title, image: coverOf(it.photo, 320), medium: 'comics', ageRating: ageOf(it) };
      results.push(card);
    }
    const pagination = (data && data.pagination) || {};
    const next = oneLine(pagination.next_cursor);
    const totalPages = Number(pagination.total_pages) || 0;
    let nextMeta;
    if (list.length) {
      if (next) nextMeta = { page: page + 1, cursor: next };
      else if (!cursor && page < totalPages) nextMeta = { page: page + 1 };
    }
    return { results, metadata: nextMeta };
  }

  once(key, make) {
    const hit = this.pending.get(key);
    if (hit && Date.now() - hit.at < 120000) return hit.promise;
    const promise = make();
    this.pending.set(key, { at: Date.now(), promise });
    promise.catch(() => {
      if (this.pending.get(key) && this.pending.get(key).promise === promise) this.pending.delete(key);
    });
    return promise;
  }

  async getMangaDetails(mangaId) {
    const d = await this.once(`d:${mangaId}`, () => this.api(`/manga/${encodeURIComponent(mangaId)}`));
    const m = d && d.manga;
    const title = oneLine(m && m.title);
    if (!m || !title) throw new Error('MangaDot: title not found');
    const genres = (Array.isArray(m.genres) ? m.genres : []).map((g) => oneLine(g)).filter(Boolean);
    const authors = authorsOf(m.authors);
    const artists = authorsOf(m.artists).filter((a) => authors.indexOf(a) < 0);
    const info = {
      title,
      image: coverOf(m.photo, 640),
      desc: oneLine(m.description) ? String(m.description).replace(/\r/g, '').trim() : undefined,
      status: STATUS[oneLine(m.status).toLowerCase()] || 'UNKNOWN',
      tags: genres,
      webURL: `${SITE}/manga/${m.id}`,
      medium: 'comics',
      ageRating: ageOf(m),
    };
    if (authors.length || artists.length) info.author = authors.concat(artists).join(', ');
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    let rows = await this.once(`c:${mangaId}:en`, () => this.api(`/manga/${encodeURIComponent(mangaId)}/chapters/list?lang=en`));
    let label = '';
    if (!Array.isArray(rows)) throw new Error('MangaDot answered a chapter list in a form this extension does not know');
    if (!rows.length) {
      const all = await this.once(`c:${mangaId}:all`, () => this.api(`/manga/${encodeURIComponent(mangaId)}/chapters/list`));
      if (!Array.isArray(all)) throw new Error('MangaDot answered a chapter list in a form this extension does not know');
      const count = {};
      for (const r of all) count[r.language] = (count[r.language] || 0) + 1;
      const best = Object.keys(count).sort((a, b) => count[b] - count[a])[0];
      rows = best ? all.filter((r) => r.language === best) : [];
      label = best ? String(best).toUpperCase() : '';
    }
    const byNumber = new Map();
    for (const r of rows) {
      if (!r || !r.id) continue;
      const number = Number(r.chapter_number);
      if (!Number.isFinite(number)) continue;
      if (!byNumber.has(number)) byNumber.set(number, []);
      byNumber.get(number).push(r);
    }
    const chapters = [];
    for (const [number, versions] of byNumber) {
      const most = Math.max.apply(null, versions.map((v) => Number(v.page_count) || 0));
      if (most <= 0) continue;
      const keep = versions.filter((v) => (Number(v.page_count) || 0) >= most * 0.6).sort((a, b) => Number(a.id) - Number(b.id))[0];
      const id = `${keep.source === 'scraper' ? 's' : 'u'}${keep.id}`;
      const rawTitle = oneLine(keep.chapter_title);
      const plainNumber = !rawTitle || /^[\d.+\s]+$/.test(rawTitle) || /^(chapter|ch\.?)\s*[\d.]+$/i.test(rawTitle);
      let name = plainNumber ? `Chapter ${number}` : /^(chapter|ch\.?|episode|ep\.?)\s*[\d.]+/i.test(rawTitle) ? rawTitle : `Chapter ${number} - ${rawTitle}`;
      if (label) name = `[${label}] ${name}`;
      const row = { id, chapterId: id, name, number };
      const group = oneLine(keep.group_name || keep.scanlator_name);
      if (group) row.group = group;
      const volume = Number(keep.volume_number);
      if (keep.volume_number !== null && keep.volume_number !== undefined && Number.isFinite(volume) && volume > 0) row.volume = String(volume);
      const time = Date.parse(`${String(keep.date_added || '').replace(' ', 'T').replace(/\+00$/, 'Z')}`);
      if (Number.isFinite(time)) row.time = time;
      chapters.push(row);
    }
    if (!chapters.length) throw new Error('MangaDot has no chapters for this title yet');
    chapters.sort((a, b) => b.number - a.number);
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const raw = String(chapterId);
    const m = /^([su])(\d+)$/.exec(raw);
    if (!m) throw new Error('MangaDot: unknown chapter id ' + raw);
    const first = m[1] === 's' ? 'chapters' : 'uploads';
    const second = first === 'chapters' ? 'uploads' : 'chapters';
    let d = null;
    try {
      d = await this.api(`/${first}/${m[2]}/images`);
    } catch (e) {
      if (!/not found/.test(String(e.message))) throw e;
      d = await this.api(`/${second}/${m[2]}/images`);
    }
    const pages = (Array.isArray(d && d.images) ? d.images : []).map((x) => pageUrl(x && x.url)).filter(Boolean);
    if (!pages.length) throw new Error('MangaDot has no pages for this chapter yet');
    return { id: raw, mangaId, pages };
  }
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      hosts: ['mangadot.net'],
      match: (u) => /\/uploads\/thumbs\/(320|640)\//.test(u),
      low: (u) => u.replace(/\/uploads\/thumbs\/(320|640)\//, '/uploads/thumbs/320/'),
      high: (u) => u.replace(/\/uploads\/thumbs\/(320|640)\//, '/uploads/thumbs/640/'),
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
