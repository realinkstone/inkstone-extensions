const SITE_BASE = 'https://kencomics.com';
const API_BASE = `${SITE_BASE}/api/v1`;
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const PER_PAGE = 30;
const COVER_WIDTH = 300;
const DETAIL_COVER_WIDTH = 480;

function imageHeaders(referer) {
  return { 'User-Agent': UA, Referer: referer };
}

const FEEDS = [
  { id: 'newest', name: 'Latest Update' },
  { id: 'popular', name: 'Most Popular' },
  { id: 'rating', name: 'Top Rated' },
  { id: 'chapters', name: 'Most Chapters' },
  { id: 'title', name: 'A-Z' },
];

const BLOCKED_GENRES = new Set(['shotacon', 'shota', 'lolicon', 'loli']);
const BLOCKED_PARAM = 'loli,lolicon,shota,shotacon';

const ADULT_GENRE = /^(adult|hentai|smut|erotica|nsfw|18\+|mature romance|sexual content)$/i;
const SUGGESTIVE_GENRE = /^(mature|ecchi|borderline h)$/i;

function blockedKey(value) {
  return String(value === undefined || value === null ? '' : value)
    .toLowerCase()
    .replace(/[\s-]+/g, '');
}

function isBlockedGenre(genre) {
  return BLOCKED_GENRES.has(blockedKey(genre));
}

function hasBlockedGenre(list) {
  return Array.isArray(list) && list.some(isBlockedGenre);
}

function cleanText(text) {
  return (text === undefined || text === null ? '' : String(text)).replace(/\s+/g, ' ').trim();
}

function creditName(value) {
  const text = cleanText(value);
  return /^(-+|n\/a|unknown|none|\?)$/i.test(text) ? '' : text;
}

function descriptionText(raw) {
  if (!raw) return '';
  const frag = cheerio.load(`<div id="ikn-root">${raw}</div>`);
  frag('br').replaceWith('\n');
  const root = frag('#ikn-root');
  const paragraphs = root.find('> p');
  let text;
  if (paragraphs.length > 0) {
    const parts = [];
    paragraphs.each((_, el) => {
      const t = frag(el).text().replace(/[ \t]+/g, ' ').trim();
      if (t) parts.push(t);
    });
    text = parts.join('\n\n');
  } else {
    text = root.text();
  }
  return text.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

function mapStatus(status) {
  const s = (status || '').toUpperCase();
  if (s === 'ONGOING') return 'ONGOING';
  if (s === 'COMPLETED') return 'COMPLETED';
  if (s === 'HIATUS') return 'HIATUS';
  if (s === 'DROPPED' || s === 'CANCELLED') return 'CANCELLED';
  return 'UNKNOWN';
}

function ageRatingOf(tags) {
  if (tags.some((t) => ADULT_GENRE.test(t))) return 18;
  if (tags.some((t) => SUGGESTIVE_GENRE.test(t))) return 16;
  return undefined;
}

function coverOf(raw, width) {
  const value = cleanText(raw);
  if (!value) return '';
  let path = '';
  const wrapped = /^https?:\/\/images\.weserv\.nl\/\?(?:[^#]*&)?url=([^&#]+)/.exec(value);
  const source = wrapped ? decodeURIComponent(wrapped[1]) : value;
  const sized = /\/uploads\/_img\/\d+\/(.+)$/.exec(source);
  if (sized) path = sized[1];
  else {
    const plain = /\/uploads\/(.+)$/.exec(source);
    if (plain) path = plain[1];
  }
  if (!path) return /^https?:\/\//.test(value) ? value : '';
  return `${SITE_BASE}/uploads/_img/${width}/${path}`;
}

function parseItem(p) {
  const tags = (p.genres || []).map(cleanText).filter(Boolean);
  const manga = {
    mangaId: p.slug,
    title: cleanText(p.title) || p.slug,
    image: coverOf(p.cover, COVER_WIDTH),
    tags,
    webURL: `${SITE_BASE}/manga/${p.slug}`,
    medium: 'comics',
    headers: imageHeaders(`${SITE_BASE}/series`),
  };
  if (mapStatus(p.status) === 'COMPLETED') manga.completed = true;
  const age = ageRatingOf(tags);
  if (age) manga.ageRating = age;
  return manga;
}

function chapterDisplayName(ch) {
  const title = cleanText(ch.title);
  const base = title || `Chapter ${ch.chapter_number}`;
  if (!ch.is_locked) return base;
  if (typeof ch.coins === 'number' && ch.coins > 0) return `${base} (Locked, ${ch.coins} coins)`;
  return `${base} (Locked)`;
}

function headerValue(headers, name) {
  if (!headers) return undefined;
  const wanted = name.toLowerCase();
  const keys = Object.keys(headers);
  for (let i = 0; i < keys.length; i++) {
    if (keys[i].toLowerCase() === wanted) return headers[keys[i]];
  }
  return undefined;
}

class Source {
  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    try {
      const genres = await this.requestJSON(`${API_BASE}/genres`, `${SITE_BASE}/series`);
      const seen = new Set();
      const tags = [];
      (Array.isArray(genres) ? genres : []).forEach((g) => {
        const label = cleanText(g && g.title);
        if (!label || isBlockedGenre(label)) return;
        const id = label.toLowerCase();
        if (seen.has(id)) return;
        seen.add(id);
        tags.push({ id, label });
      });
      return tags;
    } catch (e) {
      console.error('Ken Scans getSearchTags failed: ' + (e && e.message));
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium === 'novel') return { results: [] };
    const page = Math.max(1, (metadata && metadata.page) || 1);
    const params = [`limit=${PER_PAGE}`, `offset=${(page - 1) * PER_PAGE}`];

    const feed = FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0];
    params.push(`sort=${feed.id}`);

    const query = ((request && request.title) || '').trim();
    if (query) params.push(`q=${encodeURIComponent(query)}`);

    const included = ((request && request.includedTags) || []).map((t) => t && t.id).filter(Boolean).map((id) => String(id).toLowerCase());
    if (included.some(isBlockedGenre)) return { results: [], metadata: undefined };
    if (included.length > 0) params.push(`genres=${encodeURIComponent(included.join(','))}`);

    const excluded = ((request && request.excludedTags) || []).map((t) => t && t.id).filter(Boolean).map((id) => String(id).toLowerCase());
    BLOCKED_PARAM.split(',').forEach((g) => {
      if (excluded.indexOf(g) === -1) excluded.push(g);
    });
    params.push(`exclude_genres=${encodeURIComponent(excluded.join(','))}`);

    const response = await this.requestRaw(`${API_BASE}/manga?${params.join('&')}`, `${SITE_BASE}/series`);
    const list = JSON.parse(response.data);
    const items = Array.isArray(list) ? list : [];
    const results = items
      .filter((p) => p && p.slug && !hasBlockedGenre(p.genres) && !/novel/i.test(p.type || ''))
      .map(parseItem);
    const total = parseInt(headerValue(response.headers, 'x-total-count'), 10);
    const more = Number.isNaN(total) ? items.length >= PER_PAGE : (page - 1) * PER_PAGE + items.length < total;
    return { results, metadata: more && items.length > 0 ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const post = await this.requestManga(mangaId);
    const tags = (post.genres || []).map(cleanText).filter(Boolean);
    const credits = [];
    [post.author, post.artist].forEach((value) => {
      const name = creditName(value);
      if (name && credits.indexOf(name) === -1) credits.push(name);
    });
    const status = mapStatus(post.status);
    const info = {
      title: cleanText(post.title) || mangaId,
      image: coverOf(post.cover, DETAIL_COVER_WIDTH),
      desc: descriptionText(post.description),
      status,
      tags,
      webURL: `${SITE_BASE}/manga/${encodeURIComponent(mangaId)}`,
      medium: 'comics',
      headers: imageHeaders(`${SITE_BASE}/manga/${encodeURIComponent(mangaId)}`),
    };
    if (credits.length > 0) info.author = credits.join(' / ');
    if (status === 'COMPLETED') info.completed = true;
    const age = ageRatingOf(tags);
    if (age) info.ageRating = age;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const post = await this.requestManga(mangaId);
    const raw = post.chapters;
    if (!Array.isArray(raw)) throw new Error(`No chapter list in the response for ${mangaId}`);
    const seen = new Set();
    const chapters = [];
    raw.forEach((ch) => {
      if (!ch || ch.id === undefined || ch.id === null) return;
      const id = String(ch.id);
      if (seen.has(id)) return;
      seen.add(id);
      const chapter = {
        id,
        chapterId: id,
        name: chapterDisplayName(ch),
        number: typeof ch.chapter_number === 'number' ? ch.chapter_number : parseFloat(ch.chapter_number) || 0,
      };
      let time = Date.parse(ch.released_at);
      if (Number.isNaN(time) || time < 946684800000) time = Date.parse(ch.created_at);
      if (!Number.isNaN(time)) chapter.time = time;
      chapters.push(chapter);
    });
    chapters.sort((a, b) => a.number - b.number);
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const [, data] = await Promise.all([
      this.requestManga(mangaId),
      this.requestJSON(`${API_BASE}/chapters/${encodeURIComponent(chapterId)}`, `${SITE_BASE}/manga/${encodeURIComponent(mangaId)}`),
    ]);
    const content = data && Array.isArray(data.content) ? data.content : [];
    if (content.length === 0) {
      if (data && (data.is_locked || data.unlocked === false)) {
        const price = typeof data.coins === 'number' && data.coins > 0 ? ` (${data.coins} coins)` : '';
        throw new Error(`Ken Scans: this chapter is locked${price}, it cannot be read without buying it on the site`);
      }
      throw new Error('Ken Scans: no pages for this chapter (not published yet)');
    }
    const pages = content.map((p) => (/^https?:\/\//.test(p) ? p : `${SITE_BASE}/uploads/${String(p).replace(/^\/+/, '')}`));
    return { id: chapterId, mangaId, pages, headers: imageHeaders(`${SITE_BASE}/manga/${encodeURIComponent(mangaId)}`) };
  }

  async requestManga(mangaId) {
    const post = await this.requestJSON(`${API_BASE}/manga/${encodeURIComponent(mangaId)}`, `${SITE_BASE}/manga/${encodeURIComponent(mangaId)}`);
    if (!post || post.id === undefined || post.id === null) throw new Error(`Could not find series data for ${mangaId}`);
    if (hasBlockedGenre(post.genres)) throw new Error('title not available');
    return post;
  }

  async requestRaw(url, referer) {
    const manager = App.createRequestManager({});
    const request = App.createRequest({
      url,
      method: 'GET',
      headers: { 'User-Agent': UA, Accept: 'application/json', Referer: referer || `${SITE_BASE}/series` },
    });
    const response = await manager.schedule(request);
    if (response.status < 200 || response.status >= 300) throw new Error(`Ken Scans HTTP ${response.status} for ${url}`);
    return response;
  }

  async requestJSON(url, referer) {
    return JSON.parse((await this.requestRaw(url, referer)).data);
  }
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      hosts: ['kencomics.com'],
      match: (u) => /\/uploads\/_img\/\d{3}\//.test(u),
      high: (u) => (Number(/\/_img\/(\d{3})\//.exec(u)[1]) >= 720 ? u : u.replace(/\/uploads\/_img\/\d{3}\//, '/uploads/_img/720/')),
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
