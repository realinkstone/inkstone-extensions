const SITE_BASE = 'https://novelarchive.st';
const API_BASE = `${SITE_BASE}/api`;
const PAGE_SIZE = 30;
const FEED_LIMIT = 50;

const ACCEPT_LANGUAGE = 'en-US,en;q=0.9';

const EXPLICIT_GENRES = new Set([
  'adult',
  'adult drama',
  'smut',
  'erotica',
  'explicit sex',
  'r-18',
  'r18',
  'sexy kahani',
  'sex slavery',
  'rape',
  'incest',
  'hentai',
  'nsfw',
  '18+',
  'futanari',
]);

const SUGGESTIVE_GENRES = new Set([
  'mature',
  'ecchi',
  'nudity',
  'sex work',
  'gore',
  'steamy',
  'urban erotica vibes',
  'ntr',
  'prostitution',
  'prostitui\u00e7\u00e3o',
]);

const TITLE_EXPLICIT = /(?:^|[^a-z])(?:r-?18|18\s?\+|hentai|incest|erotica?|nsfw|porn[a-z]*|smut)(?![a-z])/i;
const TITLE_SUGGESTIVE = /(?:^|[^a-z])(?:sex|sexy|sexual|lewd|ntr)(?![a-z])/i;

const BLOCKED_GENRES = ['loli', 'lolicon', 'shota', 'shotacon'];

const FEEDS = [
  { id: 'latest', name: 'Latest Updates', endpoint: '/novels/recently-updated' },
  { id: 'popular', name: 'Popular', sort: 'popular' },
  { id: 'trending', name: 'Trending', endpoint: '/novels/trending' },
  { id: 'newest', name: 'New Additions', sort: 'recent' },
  { id: 'top-rated', name: 'Top Rated', sort: 'rating' },
  { id: 'editors-choice', name: "Editor's Choice", endpoint: '/novels/editors-choice' },
];

function cleanText(text) {
  return String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
}

function parseJsonBody(text) {
  const body = String(text || '').trim();
  if (body.charAt(0) !== '<') return JSON.parse(body);
  const $ = cheerio.load(body);
  const pre = $('pre').first();
  return JSON.parse((pre.length ? pre.text() : $('body').text()).trim());
}

function absUrl(path) {
  if (!path) return undefined;
  if (/^https?:\/\//i.test(path)) return path;
  return `${SITE_BASE}${path.charAt(0) === '/' ? '' : '/'}${path}`;
}

function genresOf(novel) {
  return String((novel && novel.genres) || '')
    .split(',')
    .map((g) => cleanText(g))
    .filter((g) => g && g.toLowerCase() !== 'unknown');
}

function isBlocked(novel) {
  return genresOf(novel).some((g) => BLOCKED_GENRES.indexOf(g.toLowerCase()) !== -1);
}

function ageRatingFor(novel) {
  let age = 0;
  genresOf(novel).forEach((g) => {
    const key = g.toLowerCase();
    if (EXPLICIT_GENRES.has(key)) age = 18;
    else if (SUGGESTIVE_GENRES.has(key) && age < 16) age = 16;
  });
  const title = String((novel && novel.title) || '');
  if (age < 18 && TITLE_EXPLICIT.test(title)) age = 18;
  else if (age < 16 && TITLE_SUGGESTIVE.test(title)) age = 16;
  return age;
}

function mapStatus(text) {
  const s = String(text || '').toLowerCase();
  if (s.indexOf('ongoing') !== -1) return 'ONGOING';
  if (s.indexOf('complet') !== -1) return 'COMPLETED';
  if (s.indexOf('hiatus') !== -1) return 'HIATUS';
  if (s.indexOf('cancel') !== -1 || s.indexOf('dropped') !== -1) return 'CANCELLED';
  return 'UNKNOWN';
}

function authorOf(novel) {
  const a = cleanText(novel && novel.author);
  return a && a.toLowerCase() !== 'unknown' ? a : undefined;
}

function plainDescription(text) {
  let s = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
  if (/<[a-z/][^>]*>/i.test(s)) s = cheerio.load(`<div>${s}</div>`)('div').text();
  return s.replace(/\n{3,}/g, '\n\n').trim();
}

function toPartialManga(novel) {
  const genres = genresOf(novel);
  const chapters = parseInt(novel.total_chapters, 10);
  const status = mapStatus(novel.release_status);
  const manga = {
    mangaId: String(novel.id),
    title: cleanText(novel.title) || String(novel.id),
    image: absUrl(novel.cover_url || novel.image_url || novel.novel_image),
    status,
    completed: status === 'COMPLETED',
    ageRating: ageRatingFor(novel),
    webURL: `${SITE_BASE}/novel?id=${novel.id}`,
    medium: 'novel',
  };
  const author = authorOf(novel);
  if (author) manga.author = author;
  if (genres.length) manga.tags = genres;
  if (chapters > 0) manga.chapters = chapters;
  if (typeof novel.rating === 'number' && novel.rating > 0) manga.rating = novel.rating;
  return manga;
}

function chapterText(blocks, name) {
  const lines = blocks.map((b) => cleanText(String(b).replace(/\uFFFD+/g, ' '))).filter(Boolean);
  const squash = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  if (lines.length > 1 && name && squash(lines[0]) === squash(name)) lines.shift();
  return lines.join('\n\n');
}

const ILLUSTRATION = '[Illustration]';
const BLOCK_TAGS = new Set([
  'p', 'div', 'section', 'article', 'blockquote', 'ul', 'ol', 'li', 'pre', 'figure',
  'figcaption', 'table', 'tr', 'hr', 'br', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
]);

function htmlLines(html) {
  const $ = cheerio.load(String(html || ''));
  const lines = [];
  let line = '';
  const flush = () => {
    const text = cleanText(line);
    if (text) lines.push(text);
    line = '';
  };
  const walk = (nodes) => {
    nodes.each((_, node) => {
      if (node.type === 'text') {
        line += node.data;
        return;
      }
      if (node.type !== 'tag') return;
      const tag = String(node.name || '').toLowerCase();
      if (tag === 'img') {
        flush();
        lines.push(ILLUSTRATION);
        return;
      }
      const block = BLOCK_TAGS.has(tag);
      if (block) flush();
      walk($(node).contents());
      if (block) flush();
    });
  };
  walk($.root().contents());
  flush();
  return lines;
}

class Source {
  constructor() {
    this._novels = new Map();
    this._genres = null;
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    try {
      if (!this._genres) {
        const json = await this._get('/novels/genres');
        const seen = new Set();
        this._genres = (Array.isArray(json && json.genres) ? json.genres : [])
          .filter((g) => g && typeof g.value === 'string' && /^[a-z0-9]/i.test(g.value))
          .filter((g) => BLOCKED_GENRES.indexOf(g.value.toLowerCase()) === -1)
          .filter((g) => (seen.has(g.value) ? false : seen.add(g.value)))
          .map((g) => ({ id: g.value, label: cleanText(g.label) || g.value }));
      }
      return this._genres;
    } catch (e) {
      console.error('NovelArchive getSearchTags failed: ' + (e && e.message));
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'novel') return { results: [] };

    const page = Math.max(1, (metadata && metadata.page) || 1);
    const query = cleanText(request && request.title);
    const include = ((request && request.includedTags) || []).map((t) => t && t.id).filter(Boolean);
    const exclude = ((request && request.excludedTags) || []).map((t) => t && t.id).filter(Boolean);
    const feed = FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[1];

    if (feed.endpoint && !query && include.length === 0 && exclude.length === 0) {
      const json = await this._get(`${feed.endpoint}?limit=${FEED_LIMIT}`);
      const list = Array.isArray(json && json.novels) ? json.novels : [];
      return { results: list.filter((n) => !isBlocked(n)).map(toPartialManga), metadata: undefined };
    }

    const params = [`page=${page}`, `per_page=${PAGE_SIZE}`];
    if (query) params.push(`search=${encodeURIComponent(query)}`, 'fuzzy=1');
    else if (feed.sort && feed.sort !== 'recent') params.push(`sort=${feed.sort}`);
    if (include.length) params.push(`genres_include=${encodeURIComponent(include.join(','))}`);
    params.push(`genres_exclude=${encodeURIComponent(exclude.concat(BLOCKED_GENRES).join(','))}`);

    const json = await this._get(`/novels?${params.join('&')}`);
    const list = Array.isArray(json && json.novels) ? json.novels : [];
    const results = list.filter((n) => !isBlocked(n)).map(toPartialManga);
    const hasNext = !!(json && json.pagination && json.pagination.has_next) && list.length > 0;
    return { results, metadata: hasNext ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const novel = await this._novel(mangaId);
    const info = toPartialManga(novel);
    const chapters = Math.max(this._names(novel).length, parseInt(novel.total_chapters, 10) || 0);
    return {
      mangaInfo: {
        ...info,
        desc: plainDescription(novel.description) || undefined,
        chapters: chapters > 0 ? chapters : undefined,
      },
    };
  }

  async getChapters(mangaId) {
    const novel = await this._novel(mangaId);
    const names = this._names(novel);
    const count = Math.max(names.length, parseInt(novel.total_chapters, 10) || 0);
    const chapters = [];
    for (let n = count; n >= 1; n -= 1) {
      chapters.push({
        id: String(n),
        chapterId: String(n),
        name: cleanText(names[n - 1]) || `Chapter ${n}`,
        number: n,
      });
    }
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const number = parseInt(chapterId, 10);
    if (!(number >= 1)) throw new Error(`NovelArchive: ${chapterId} is not a chapter number`);
    const id = encodeURIComponent(mangaId);

    let text = '';
    let missing = null;
    try {
      const json = await this._get(`/novels/${id}/chapters/${number}?prefetch=1`);
      const chapter = (json && json.chapter) || {};
      text = chapterText(String(chapter.content || '').replace(/\r\n?/g, '\n').split('\n'), chapter.name);
    } catch (e) {
      if (!/HTTP 404 \(Chapter does not exist\)/.test(String(e && e.message))) throw e;
      missing = e;
    }
    if (text) return { id: chapterId, mangaId, pages: [], text };

    let sources = [];
    let lookupFailed = false;
    try {
      const json = await this._get(`/novels/${id}/sources`);
      sources = Array.isArray(json && json.sources) ? json.sources : [];
    } catch (e) {
      lookupFailed = true;
    }
    let pictures = 0;
    for (let i = 0; i < sources.length; i += 1) {
      let json = null;
      try {
        json = await this._get(`/novels/${id}/sources/${encodeURIComponent(sources[i].id)}/chapters/${number}`);
      } catch (e) {
        if (!/HTTP 404/.test(String(e && e.message))) lookupFailed = true;
        continue;
      }
      const lines = htmlLines(json && json.content_html);
      const words = lines.filter((l) => l !== ILLUSTRATION);
      if (words.length > 0) {
        return { id: chapterId, mangaId, pages: [], text: chapterText(lines, json && json.title) };
      }
      pictures = Math.max(pictures, lines.length - words.length);
    }
    if (pictures > 0) {
      return {
        id: chapterId,
        mangaId,
        pages: [],
        text:
          `This chapter is only ${pictures === 1 ? 'an illustration' : `${pictures} illustrations`}, ` +
          `and the text reader cannot show pictures.\n\nIt can be opened on the site: ${SITE_BASE}/reader?novel=${mangaId}&chapter=${number}`,
      };
    }
    if (missing && !lookupFailed) {
      return {
        id: chapterId,
        mangaId,
        pages: [],
        text:
          `Novel Archive lists this chapter but has no text for it, so it is missing on the site itself and there is nothing to retry. ` +
          `The next chapter reads normally.\n\nThe site's page for it: ${SITE_BASE}/reader?novel=${mangaId}&chapter=${number}`,
      };
    }
    throw missing || new Error('NovelArchive returned no text for this chapter');
  }

  _novel(mangaId) {
    const hit = this._novels.get(mangaId);
    if (hit && Date.now() - hit.at < 60000) return hit.promise;
    const promise = this._get(`/novels/${encodeURIComponent(mangaId)}`)
      .then((json) => {
        const novel = json && json.novel;
        if (!novel) throw new Error('NovelArchive: no such title');
        if (isBlocked(novel)) throw new Error('This title is not available in this source.');
        return novel;
      })
      .catch((e) => {
        this._novels.delete(mangaId);
        throw e;
      });
    this._novels.set(mangaId, { at: Date.now(), promise });
    return promise;
  }

  _names(novel) {
    return Array.isArray(novel && novel.chapter_names) ? novel.chapter_names : [];
  }

  async _get(path) {
    const manager = App.createRequestManager({ rateLimit: { requestsPerSecond: 3 } });
    const request = App.createRequest({
      url: `${API_BASE}${path}`,
      method: 'GET',
      headers: { Accept: 'application/json', 'Accept-Language': ACCEPT_LANGUAGE },
    });
    const response = await manager.schedule(request);
    if (response.status === 403 && /you have been blocked/i.test(String(response.data || '').slice(0, 8000))) {
      throw new Error('NovelArchive HTTP 403 (the site firewall blocked the request, this is not a check the app can clear)');
    }
    if (response.status < 200 || response.status >= 300) {
      let reason = '';
      try {
        reason = ` (${parseJsonBody(response.data).error})`;
      } catch (e) {
        reason = '';
      }
      throw new Error(`NovelArchive HTTP ${response.status}${reason}`);
    }
    return parseJsonBody(response.data);
  }
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      hosts: ['novelarchive.st'],
      match: (u) => /[?&](w|width)=\d{3,4}(&|$)/.test(u) && !/\/_next\/image/.test(u) && !/i[0-3]\.wp\.com/.test(u),
      low: (u) => (Number(/[?&](?:w|width)=(\d+)/.exec(u)[1]) <= 240 ? u : u.replace(/([?&](?:w|width)=)\d+/, (m, k) => k + '240').replace(/&(?:h|height)=\d+/, '')),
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
