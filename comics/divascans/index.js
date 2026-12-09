const SITE = 'https://divascans.org';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';
const PAGE_SIZE = 30;

const FEEDS = [
  { id: 'latest', name: 'Recently Updated', sort: 'updated' },
  { id: 'new', name: 'New Series', sort: 'newest' },
  { id: 'popular', name: 'Most Bookmarked', sort: 'popular' },
  { id: 'top', name: 'Top Rated', sort: 'rating' },
  { id: 'trending', name: 'Trending', sort: 'trending' },
  { id: 'views', name: 'Most Viewed', sort: 'views' },
];

const RATE_18 = ['adult', 'smut', 'erotica', 'adult-romance', 'adultmature', 'erotic-thriller', 'bdsm', 'hentai', 'sexual-violence'];
const RATE_16 = ['mature', 'ecchi', 'haremecchi', 'dark-romance', 'omegaverse'];

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '...', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', ndash: '-', mdash: '-' };

function pause(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function plain(text) {
  return String(text || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|blockquote)>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (m, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => (ENTITIES[n.toLowerCase()] !== undefined ? ENTITIES[n.toLowerCase()] : m))
    .replace(/[ \t\r\f\v ]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function oneLine(text) {
  return plain(text).replace(/\s+/g, ' ').trim();
}

function qs(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

function flightOf(html) {
  const marker = 'self.__next_f.push([1,"';
  const parts = [];
  let at = html.indexOf(marker);
  while (at !== -1) {
    const open = at + marker.length - 1;
    let end = open + 1;
    while (end < html.length) {
      const c = html.charCodeAt(end);
      if (c === 92) end += 2;
      else if (c === 34) break;
      else end += 1;
    }
    parts.push(JSON.parse(html.slice(open, end + 1)));
    at = html.indexOf(marker, end);
  }
  return parts.join('');
}

function endOfJson(text, start) {
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    if (inString) {
      if (c === 92) i += 1;
      else if (c === 34) inString = false;
    } else if (c === 34) {
      inString = true;
    } else if (c === 91 || c === 123) {
      depth += 1;
    } else if (c === 93 || c === 125) {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

function jsonAt(text, from) {
  let start = from;
  while (start < text.length && text.charAt(start) !== '{' && text.charAt(start) !== '[') start += 1;
  const end = endOfJson(text, start);
  if (end === -1) return null;
  return { value: JSON.parse(text.slice(start, end)), end };
}

function sliceUtf8(text, start, bytes) {
  let i = start;
  let used = 0;
  while (i < text.length && used < bytes) {
    const c = text.charCodeAt(i);
    if (c < 0x80) used += 1;
    else if (c < 0x800) used += 2;
    else if (c >= 0xd800 && c <= 0xdbff) {
      used += 4;
      i += 1;
    } else used += 3;
    i += 1;
  }
  return text.slice(start, i);
}

function textOf(flight, value) {
  if (typeof value !== 'string') return '';
  const pointer = /^\$([0-9a-f]+)$/.exec(value);
  if (!pointer) return value;
  const row = new RegExp(`(?:^|\\n)${pointer[1]}:T([0-9a-f]+),`).exec(flight);
  if (!row) return '';
  return sliceUtf8(flight, row.index + row[0].length, parseInt(row[1], 16));
}

function titleFrom(html) {
  const flight = flightOf(html);
  const anchor = '"series":{"id":"';
  let at = flight.indexOf(anchor);
  while (at !== -1) {
    const read = jsonAt(flight, at + anchor.indexOf('{'));
    if (read && read.value && read.value.urlSlug && read.value.chapterCount !== undefined) {
      const series = read.value;
      series.description = textOf(flight, series.description);
      let chapters = null;
      let totalPages = 1;
      if (flight.startsWith(',"chapters":[', read.end)) {
        const rows = jsonAt(flight, read.end + 12);
        if (rows) {
          chapters = rows.value;
          const paging = /"currentPage":(\d+),"totalPages":(\d+)/.exec(flight.slice(rows.end, rows.end + 4000));
          if (paging) totalPages = Number(paging[2]);
        }
      }
      return { series, chapters, totalPages };
    }
    at = flight.indexOf(anchor, at + 1);
  }
  return null;
}

function authorOf(html) {
  const anchor = '"author":{"@type":"Person","name":"';
  const at = html.indexOf(anchor);
  if (at === -1) return undefined;
  const open = at + anchor.length - 1;
  let end = open + 1;
  while (end < html.length) {
    const c = html.charCodeAt(end);
    if (c === 92) end += 2;
    else if (c === 34) break;
    else end += 1;
  }
  try {
    const name = oneLine(JSON.parse(html.slice(open, end + 1)));
    return name || undefined;
  } catch (e) {
    return undefined;
  }
}

function genreSlugs(item) {
  const out = [];
  for (const g of Array.isArray(item && item.genres) ? item.genres : []) {
    const slug = g && (g.slug || (g.genre && g.genre.slug));
    if (slug) out.push(String(slug).toLowerCase());
  }
  return out;
}

function ageOf(item) {
  const slugs = genreSlugs(item);
  const title = String((item && item.title) || '');
  if ((item && item.nsfw === true) || slugs.some((s) => RATE_18.indexOf(s) >= 0) || /\b(r ?19|19\+|18\+)/i.test(title)) return 18;
  if (slugs.some((s) => RATE_16.indexOf(s) >= 0)) return 16;
  return 0;
}

function coverUrl(path, width) {
  const p = String(path || '').trim();
  if (!p) return '';
  if (p.charAt(0) === '/') return `${SITE}/_next/image?url=${encodeURIComponent(p)}&w=${width}&q=75`;
  return /^https?:\/\//.test(p) ? p : '';
}

function statusOf(value) {
  const s = String(value || '').toUpperCase();
  if (s === 'ONGOING') return 'ONGOING';
  if (s === 'COMPLETED') return 'COMPLETED';
  if (s === 'HIATUS') return 'HIATUS';
  if (s === 'DROPPED' || s === 'DISCONTINUED') return 'CANCELLED';
  return 'UNKNOWN';
}

function idOf(kind, urlSlug) {
  return `${kind}~${urlSlug}`;
}

function parseId(mangaId) {
  const text = String(mangaId || '');
  const at = text.indexOf('~');
  const kind = at > 0 ? text.slice(0, at) : 'comic';
  const slug = at > 0 ? text.slice(at + 1) : text;
  if (kind !== 'comic' || !slug) throw new Error(`DivaScans: not a comic id: ${text}`);
  return { kind, slug };
}

function seg(piece) {
  let text = String(piece);
  try {
    text = decodeURIComponent(text);
  } catch (e) {
    text = String(piece);
  }
  return encodeURIComponent(text);
}

function numberText(n) {
  return String(Number(n));
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({});
    this.pages = new Map();
    this.genres = null;
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    if (!this.genres) {
      try {
        const data = await this.json('/api/genres');
        this.genres = (Array.isArray(data && data.genres) ? data.genres : [])
          .filter((g) => g && g.slug && g.name)
          .map((g) => ({ id: String(g.slug), label: oneLine(g.name) }));
      } catch (e) {
        console.error('DivaScans genres failed: ' + (e && e.message));
        return [];
      }
    }
    return this.genres;
  }

  async get(url, accept) {
    let last = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await this.requests.schedule(App.createRequest({ url, method: 'GET', headers: { 'User-Agent': UA, Accept: accept } }));
        if (response.status < 502 || response.status > 504) return response;
        last = response;
      } catch (e) {
        if (attempt === 1) throw e;
      }
      await pause(600);
    }
    throw new Error(`DivaScans: HTTP ${last ? last.status : 0}`);
  }

  async json(path) {
    const response = await this.get(`${SITE}${path}`, 'application/json');
    if (response.status < 200 || response.status >= 300) throw new Error(`DivaScans: HTTP ${response.status}`);
    try {
      return typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
    } catch (e) {
      throw new Error('DivaScans answered something that is not JSON');
    }
  }

  async html(url) {
    const response = await this.get(url, 'text/html');
    if (response.status === 404) throw new Error('DivaScans: not found (HTTP 404)');
    if (response.status < 200 || response.status >= 300) throw new Error(`DivaScans: HTTP ${response.status}`);
    return String(response.data || '');
  }

  titlePage(kind, slug, page) {
    const key = `${kind}/${slug}#${page}`;
    const hit = this.pages.get(key);
    if (hit && Date.now() - hit.at < 180000) return hit.promise;
    const url = `${SITE}/series/${kind}/${seg(slug)}${page > 1 ? `?page=${page}` : ''}`;
    const promise = this.html(url).then((html) => {
      const found = titleFrom(html);
      if (!found) throw new Error('DivaScans: title not found');
      found.author = authorOf(html);
      return found;
    });
    this.pages.set(key, { at: Date.now(), promise });
    promise.catch(() => this.pages.delete(key));
    return promise;
  }

  card(it) {
    const card = {
      mangaId: idOf('comic', it.urlSlug || it.slug),
      title: oneLine(it.title),
      image: coverUrl(it.coverImage, 256),
      medium: 'comics',
      ageRating: ageOf(it),
    };
    if (String(it.status || '').toUpperCase() === 'COMPLETED') card.completed = true;
    return card;
  }

  async getSearchResults(request, metadata) {
    const query = oneLine(request && request.title);
    if (query && query.length < 2) return { results: [] };
    let page = (metadata && metadata.page) || 1;
    const asked = (request && request.feed) || FEEDS[0].id;
    const feed = FEEDS.find((f) => f.id === asked);
    const included = Array.isArray(request && request.includedTags) ? request.includedTags : [];
    const slugs = included.map((t) => String((t && t.id) || t || '').toLowerCase()).filter((s) => /^[a-z0-9-]+$/.test(s));
    if (request && request.medium === 'novel') return { results: [] };
    const type = 'Manhwa';
    const sort = query && !feed ? '' : (feed || FEEDS[0]).sort;
    for (let hops = 0; hops < 4; hops++) {
      const data = await this.json(`/api/series?${qs({ page, limit: PAGE_SIZE, sort, q: query, genre: slugs.join(','), type })}`);
      const meta = (data && data.meta) || {};
      const list = Array.isArray(data && data.data) ? data.data : [];
      const results = [];
      for (const it of list) {
        if (!it || !it.urlSlug || String(it.type || '').toUpperCase() !== 'MANHWA' || !oneLine(it.title) || !Array.isArray(it.chapters) || !it.chapters.length) continue;
        results.push(this.card(it));
      }
      const more = meta.hasMore === true && list.length > 0;
      if (results.length || !more) return { results, metadata: more ? { page: page + 1 } : undefined };
      page += 1;
    }
    return { results: [], metadata: { page } };
  }

  async getMangaDetails(mangaId) {
    const { kind, slug } = parseId(mangaId);
    const found = await this.titlePage(kind, slug, 1);
    const s = found.series;
    const title = oneLine(s.title);
    if (!title) throw new Error('DivaScans: title not found');
    const tags = [];
    for (const g of Array.isArray(s.genres) ? s.genres : []) if (g && g.name && tags.indexOf(oneLine(g.name)) < 0) tags.push(oneLine(g.name));
    for (const g of Array.isArray(s.tags) ? s.tags : []) if (g && g.name && tags.indexOf(oneLine(g.name)) < 0) tags.push(oneLine(g.name));
    const count = Number(s.chapterCount) || 0;
    const noSummary = `No summary on DivaScans. Manhwa, ${statusOf(s.status).toLowerCase()}, ${count} chapter${count === 1 ? '' : 's'}.`;
    const info = {
      title,
      image: coverUrl(s.coverImage, 640),
      desc: plain(s.description) || noSummary,
      status: statusOf(s.status),
      tags,
      webURL: `${SITE}/series/${kind}/${seg(slug)}`,
      medium: 'comics',
      ageRating: ageOf(s),
    };
    if (found.author) info.author = found.author;
    if (Number.isFinite(Number(s.rating)) && Number(s.rating) > 0) info.rating = Number(s.rating);
    if (Number.isFinite(Number(s.viewCount))) info.views = Number(s.viewCount);
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const { kind, slug } = parseId(mangaId);
    const first = await this.titlePage(kind, slug, 1);
    const expected = Number(first.series.chapterCount) || 0;
    if (!expected && !(first.chapters && first.chapters.length)) return [];
    if (!first.chapters) throw new Error('DivaScans: the chapter list is missing from the title page');
    let rows = first.chapters.slice();
    if (first.totalPages > 1) {
      const rest = [];
      for (let p = 2; p <= first.totalPages; p++) rest.push(this.titlePage(kind, slug, p));
      const more = await Promise.all(rest);
      for (const m of more) {
        if (!m.chapters) throw new Error('DivaScans: a page of the chapter list is missing');
        rows = rows.concat(m.chapters);
      }
    }
    const out = [];
    const seen = new Set();
    for (const c of rows) {
      const n = Number(c && c.number);
      if (!c || !Number.isFinite(n)) continue;
      const id = numberText(n);
      if (seen.has(id)) continue;
      seen.add(id);
      let name = oneLine(c.title);
      if (!name) name = `Chapter ${id}`;
      else if (!/^chapter\b/i.test(name)) name = `Chapter ${id} - ${name}`;
      if (c.isLocked === true) name += Number(c.coinPrice) > 0 ? ` (Locked, ${Number(c.coinPrice)} coins)` : ' (Locked)';
      const row = { id, chapterId: id, name, number: n };
      const time = Date.parse(String(c.publishedAt || ''));
      if (Number.isFinite(time)) row.time = time;
      out.push(row);
    }
    if (expected && out.length < expected) throw new Error(`DivaScans: read ${out.length} of ${expected} chapters`);
    out.sort((a, b) => b.number - a.number);
    return out;
  }

  async getChapterDetails(mangaId, chapterId) {
    const { kind, slug } = parseId(mangaId);
    const id = String(chapterId);
    const url = `${SITE}/series/${kind}/${seg(slug)}/chapter/${encodeURIComponent(id)}`;
    const html = await this.html(url);
    const flight = flightOf(html);
    const anchor = `"kind":"${kind}","chapter":{`;
    const at = flight.indexOf(anchor);
    if (at === -1) {
      const heading = /<title>([^<]*)<\/title>/i.exec(html);
      if (heading && /not found/i.test(heading[1])) throw new Error('DivaScans: chapter not found');
      throw new Error('DivaScans: the chapter data is missing from the page');
    }
    const read = jsonAt(flight, at + anchor.length - 1);
    const chapter = read && read.value;
    if (!chapter) throw new Error('DivaScans: the chapter data could not be read');
    if (Number(chapter.number) !== Number(id)) throw new Error(`DivaScans: asked for chapter ${id}, got ${chapter.number}`);
    const pages = (Array.isArray(chapter.pages) ? chapter.pages : [])
      .filter((p) => p && p.imageUrl && p.isRedacted !== true)
      .sort((a, b) => Number(a.pageNumber) - Number(b.pageNumber))
      .map((p) => String(p.imageUrl).trim())
      .filter((u) => /^https?:\/\//.test(u));
    if (!pages.length) {
      if (Array.isArray(chapter.pages) && chapter.pages.length && chapter.pages.every((p) => p && p.isRedacted === true)) return { id, mangaId, pages: [] };
      throw new Error('DivaScans has no pages for this chapter yet');
    }
    return { id, mangaId, pages };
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
