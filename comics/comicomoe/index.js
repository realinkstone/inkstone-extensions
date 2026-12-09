const SITE = 'https://comico.moe';
const API = SITE + '/api';
const UA = 'BoundlessReader/1.0 (+https://inkstone.web.app)';
const PAGE = 30;
const WINDOW = 10000;
const MAX_CHAPTER_PAGES = 200;

const FEEDS = [
  { id: 'latest', name: 'Latest Updates', sort: 'latest' },
  { id: 'popular', name: 'Most Popular', sort: 'popular' },
  { id: 'az', name: 'A to Z', sort: 'title' },
];

const SKIP_TAG_IDS = ['2d1f5d56-a1e5-4d0d-a961-2193588b08ec', 'ddefd648-5140-4e5f-ba18-4eca4071d19b'];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUS = { ongoing: 'ONGOING', completed: 'COMPLETED', hiatus: 'HIATUS', cancelled: 'CANCELLED', canceled: 'CANCELLED' };

function qs(params) {
  const parts = [];
  Object.keys(params).forEach((k) => {
    const v = params[k];
    if (v === undefined || v === null || v === '') return;
    (Array.isArray(v) ? v : [v]).forEach((one) => parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(one))}`));
  });
  return parts.join('&');
}

function oneLine(text) {
  return String(text === undefined || text === null ? '' : text).replace(/\s+/g, ' ').trim();
}

function absolute(u) {
  const s = oneLine(u);
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  return s.charAt(0) === '/' ? SITE + s : '';
}

function tagNames(tags) {
  return (Array.isArray(tags) ? tags : [])
    .filter((t) => t && t.group !== 'content')
    .map((t) => oneLine(t.name))
    .filter(Boolean);
}

function ageOf(t) {
  const rating = String((t && t.contentRating) || '').toLowerCase();
  const names = (Array.isArray(t && t.tags) ? t.tags : []).map((x) => String((x && x.name) || '').toLowerCase());
  if (rating === 'erotica' || rating === 'pornographic' || names.indexOf('sexual violence') >= 0) return 18;
  if (rating === 'suggestive' || names.indexOf('ecchi') >= 0 || names.indexOf('mature') >= 0 || names.indexOf('incest') >= 0) return 16;
  return 0;
}

function card(it) {
  return {
    mangaId: String(it.id),
    title: oneLine(it.title),
    image: absolute(it.coverUrl),
    medium: 'comics',
    ageRating: ageOf(it),
    tags: tagNames(it.tags),
  };
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({ rateLimit: { requestsPerMinute: 100 } });
    this.tagList = null;
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async api(path, query) {
    const url = API + path + (query ? '?' + qs(query) : '');
    const response = await this.requests.schedule(App.createRequest({
      url,
      method: 'GET',
      headers: { 'User-Agent': UA, Accept: 'application/json' },
    }));
    if (response.status === 404) throw new Error('comico.moe: not found (HTTP 404)');
    if (response.status < 200 || response.status >= 300) throw new Error(`comico.moe: HTTP ${response.status}`);
    try {
      return JSON.parse(response.data);
    } catch (e) {
      throw new Error('comico.moe answered something that is not JSON');
    }
  }

  async getSearchTags() {
    if (!this.tagList) {
      const list = await this.api('/tags');
      if (!Array.isArray(list)) throw new Error('comico.moe answered a tag list in a form this extension does not know');
      this.tagList = list
        .filter((t) => t && t.id && (t.group === 'genre' || t.group === 'theme') && SKIP_TAG_IDS.indexOf(t.id) < 0)
        .map((t) => ({ id: String(t.id), label: oneLine(t.name) }));
    }
    return this.tagList;
  }

  async tagIdsFrom(included) {
    const picked = Array.isArray(included) ? included : [];
    const ids = [];
    let table = null;
    for (const t of picked) {
      const raw = t && typeof t === 'object' ? (t.id || t.label) : t;
      const text = oneLine(raw);
      if (!text) continue;
      if (UUID.test(text)) {
        ids.push(text);
        continue;
      }
      if (!table) table = await this.getSearchTags();
      const hit = table.find((x) => x.label.toLowerCase() === text.toLowerCase());
      if (hit) ids.push(hit.id);
    }
    return ids;
  }

  async getSearchResults(request, metadata) {
    const r = request || {};
    const query = oneLine(r.title);
    const feed = FEEDS.find((f) => f.id === r.feed) || FEEDS[0];
    const tags = await this.tagIdsFrom(r.includedTags);
    const offset = metadata && Number(metadata.offset) > 0 ? Math.floor(Number(metadata.offset)) : 0;
    const data = await this.api('/manga', {
      limit: PAGE,
      offset,
      sort: query ? 'relevance' : feed.sort,
      q: query,
      tags,
    });
    const items = Array.isArray(data && data.items) ? data.items : [];
    const results = items.filter((it) => it && it.id && oneLine(it.title)).map(card);
    const total = Math.min(Number(data && data.total) || 0, WINDOW);
    const next = offset + PAGE;
    const more = items.length > 0 && next < total;
    return { results, metadata: more ? { offset: next } : undefined };
  }

  async getMangaDetails(mangaId) {
    const t = await this.api(`/manga/${encodeURIComponent(String(mangaId))}`);
    const authors = (Array.isArray(t.authors) ? t.authors : []).map((a) => oneLine(a && a.name)).filter(Boolean);
    const info = {
      title: oneLine(t.title),
      desc: String(t.description || '').trim(),
      status: STATUS[oneLine(t.status).toLowerCase()] || 'UNKNOWN',
      image: absolute(t.coverUrl),
      medium: 'comics',
      ageRating: ageOf(t),
      tags: tagNames(t.tags),
    };
    if (authors.length) info.author = authors.join(', ');
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const rows = [];
    let offset = 0;
    let total = Infinity;
    for (let pages = 0; offset < total && pages < MAX_CHAPTER_PAGES; pages++) {
      const page = await this.api(`/manga/${encodeURIComponent(String(mangaId))}/chapters`, { language: 'en', limit: 100, offset });
      const items = Array.isArray(page && page.items) ? page.items : [];
      total = Number(page && page.total) || 0;
      rows.push(...items);
      offset += items.length;
      if (!items.length) break;
    }
    const byNumber = new Map();
    for (const r of rows) {
      if (!r || !r.id || r.externalUrl || !(Number(r.pageCount) > 0)) continue;
      const number = Number(r.number);
      const key = Number.isFinite(number) ? number : 0;
      if (!byNumber.has(key)) byNumber.set(key, []);
      byNumber.get(key).push(r);
    }
    const chapters = [];
    for (const [number, versions] of byNumber) {
      const most = Math.max.apply(null, versions.map((v) => Number(v.pageCount) || 0));
      const keep = versions
        .filter((v) => (Number(v.pageCount) || 0) >= most * 0.6)
        .sort((a, b) => (Date.parse(a.publishedAt) || 0) - (Date.parse(b.publishedAt) || 0) || (a.id < b.id ? -1 : 1))[0];
      const title = oneLine(keep.title);
      const plain = !title || title.toLowerCase() === `chapter ${number}`;
      const row = {
        id: String(keep.id),
        name: plain ? `Chapter ${number}` : `Chapter ${number} - ${title}`,
        number,
      };
      const group = oneLine(keep.scanlationGroup);
      if (group) row.group = group;
      const volume = oneLine(keep.volume);
      if (volume && volume !== '0') row.volume = volume;
      const time = Date.parse(keep.publishedAt);
      if (Number.isFinite(time)) row.time = time;
      chapters.push(row);
    }
    if (!chapters.length) throw new Error('comico.moe has no readable English chapters for this title');
    chapters.sort((a, b) => b.number - a.number);
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const id = String(chapterId);
    if (!UUID.test(id)) throw new Error('comico.moe: unknown chapter id');
    const access = await this.api(`/reader/access/${id}`);
    const token = access && access.token;
    if (typeof token !== 'string' || !token) throw new Error('comico.moe did not give a reader token for this chapter');
    let session = null;
    let lastError = null;
    for (const method of ['all', 'api', 'direct']) {
      try {
        session = await this.openSession(id, token, method);
        if (session) break;
      } catch (e) {
        lastError = e;
      }
    }
    if (!session) throw lastError || new Error('comico.moe could not open this chapter');
    const pages = session.pages.map((p) => absolute(p)).filter(Boolean);
    if (!pages.length) throw new Error('comico.moe gave no page addresses for this chapter');
    return { id, mangaId: String(mangaId), pages };
  }

  async openSession(id, token, method) {
    const response = await this.requests.schedule(App.createRequest({
      url: `${API}/reader/chapters/${id}/open?${qs({ d: token })}`,
      method: 'POST',
      headers: { 'User-Agent': UA, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ proxyMethod: method }),
    }));
    if (response.status < 200 || response.status >= 300) throw new Error(`comico.moe: reader HTTP ${response.status}`);
    let data = null;
    try {
      data = JSON.parse(response.data);
    } catch (e) {
      throw new Error('comico.moe answered the reader in a form this extension does not know');
    }
    if (!data || !Array.isArray(data.pages) || !data.pages.length) return null;
    return data;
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
