const SITE_BASE = 'https://wuxiaworld.site';
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const FEEDS = [
  { id: 'latest', name: 'Newest', sortBy: 'createdAt', sortOrder: 'desc' },
  { id: 'alphabet', name: 'A-Z', sortBy: 'title', sortOrder: 'asc' },
  { id: 'rating', name: 'Rating', sortBy: 'rating', sortOrder: 'desc' },
  { id: 'chapters', name: 'Most Chapters', sortBy: 'chapterCount', sortOrder: 'desc' },
];

const CHAPTER_PAGE_SIZE = 50;
const CHAPTER_PAGES_AT_ONCE = 6;
const CHAPTER_PAGES_MAX = 400;

const ADULT_GENRE = /^(adult|smut|hentai|erotica|nsfw|18\+|mature romance|sexual content)$/i;
const SUGGESTIVE_GENRE = /^(mature|ecchi|borderline h)$/i;
const BLOCKED_TAG = /^(lolicon|shotacon|loli-?con|shota-?con)$/i;

function cleanText(text) {
  return (text === undefined || text === null ? '' : String(text)).replace(/­/g, '').replace(/\s+/g, ' ').trim();
}

function ageRatingOf(genreNames) {
  if (genreNames.some((g) => ADULT_GENRE.test(g))) return 18;
  if (genreNames.some((g) => SUGGESTIVE_GENRE.test(g))) return 16;
  return 0;
}

function mapStatus(text) {
  const s = (text || '').toLowerCase();
  if (s.indexOf('ongoing') !== -1) return 'ONGOING';
  if (s.indexOf('complet') !== -1) return 'COMPLETED';
  if (s.indexOf('hiatus') !== -1) return 'HIATUS';
  if (s.indexOf('cancel') !== -1 || s.indexOf('dropped') !== -1) return 'CANCELLED';
  return 'UNKNOWN';
}

function coverOf(raw, width) {
  const url = cleanText(raw);
  if (!/^https?:\/\//.test(url)) return '';
  return `${SITE_BASE}/_next/image?url=${encodeURIComponent(url)}&w=${width}&q=75`;
}

function flightText(html) {
  const START = 'self.__next_f.push([1,"';
  const END = '"])</script>';
  const parts = [];
  let pos = 0;
  for (;;) {
    const at = html.indexOf(START, pos);
    if (at === -1) break;
    const from = at + START.length;
    const end = html.indexOf(END, from);
    if (end === -1) break;
    try {
      parts.push(JSON.parse(`"${html.slice(from, end)}"`));
    } catch (e) {
    }
    pos = end + END.length;
  }
  return parts.join('');
}

function arraysFor(text, key) {
  const marker = `"${key}":[`;
  const found = [];
  let pos = 0;
  for (;;) {
    const at = text.indexOf(marker, pos);
    if (at === -1) break;
    const start = at + marker.length - 1;
    let depth = 0;
    let i = start;
    for (; i < text.length; i++) {
      const c = text.charAt(i);
      if (c === '"') {
        i++;
        while (i < text.length && text.charAt(i) !== '"') {
          if (text.charAt(i) === '\\') i++;
          i++;
        }
      } else if (c === '[') {
        depth++;
      } else if (c === ']') {
        depth--;
        if (depth === 0) break;
      }
    }
    if (depth === 0) {
      try {
        found.push(JSON.parse(text.slice(start, i + 1)));
      } catch (e) {
      }
    }
    pos = at + marker.length;
  }
  return found;
}

function numberFor(text, key) {
  const m = new RegExp(`"${key}":(\\d+)`).exec(text);
  return m ? parseInt(m[1], 10) : undefined;
}

function toPartial(n) {
  const genres = (n.genres || []).map((g) => cleanText(g && g.name)).filter(Boolean);
  const manga = {
    mangaId: n.slug,
    title: cleanText(n.title) || n.slug,
    image: coverOf(n.coverImage, 384),
    medium: 'novel',
    tags: genres,
    webURL: `${SITE_BASE}/novel/${encodeURIComponent(n.slug)}`,
  };
  const author = cleanText(n.author);
  if (author) manga.author = author;
  if (mapStatus(n.status) === 'COMPLETED') manga.completed = true;
  const age = ageRatingOf(genres);
  if (age) manga.ageRating = age;
  return manga;
}

class Source {
  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    try {
      const text = flightText(await this.requestHTML(`${SITE_BASE}/novels-list`));
      let best = [];
      arraysFor(text, 'genres').forEach((list) => {
        if (Array.isArray(list) && list.length > best.length) best = list;
      });
      const seen = new Set();
      const tags = [];
      best.forEach((g) => {
        const id = cleanText(g && g.slug);
        const label = cleanText(g && g.name);
        if (!id || !label || seen.has(id)) return;
        seen.add(id);
        tags.push({ id, label });
      });
      return tags;
    } catch (e) {
      console.error('WuxiaWorld.site getSearchTags failed: ' + (e && e.message));
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'novel') return { results: [], metadata: undefined };
    const page = Math.max(1, (metadata && metadata.page) || 1);
    const query = cleanText(request && request.title);
    if (query && query.length < 2) return { results: [], metadata: undefined };

    const params = [];
    if (page > 1) params.push(`page=${page}`);
    if (query) {
      params.push(`search=${encodeURIComponent(query)}`);
    } else {
      const feed = FEEDS.find((f) => f.id === (request && request.feed)) || FEEDS[0];
      if (feed.id !== 'latest') params.push(`sortBy=${feed.sortBy}`, `sortOrder=${feed.sortOrder}`);
    }
    const slugs = ((request && request.includedTags) || []).map((t) => t && t.id).filter(Boolean);
    if (slugs.length > 0) params.push(`genre=${slugs.map((s) => encodeURIComponent(s)).join(',')}`);

    const html = await this.requestHTML(`${SITE_BASE}/novels-list${params.length ? '?' + params.join('&') : ''}`);
    const text = flightText(html);
    const lists = arraysFor(text, 'novels');
    const novels = lists.length > 0 ? lists[0] : [];
    if (!Array.isArray(novels)) throw new Error('WuxiaWorld.site: the list page has no novels data');
    const totalPages = numberFor(text, 'totalPages') || 1;
    const seen = new Set();
    const results = [];
    novels.forEach((n) => {
      if (!n || !n.slug || seen.has(n.slug)) return;
      seen.add(n.slug);
      results.push(toPartial(n));
    });
    return { results, metadata: results.length > 0 && page < totalPages ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const $ = cheerio.load(await this.requestHTML(`${SITE_BASE}/novel/${encodeURIComponent(mangaId)}`));
    const title = cleanText($('h1').first().text()) || mangaId;

    const names = (selector) => {
      const out = [];
      $(selector).each((_, el) => {
        const t = cleanText($(el).text());
        if (t && out.indexOf(t) === -1) out.push(t);
      });
      return out;
    };
    const genres = names('a[href^="/novels-list?genre="]');
    const tagSlugs = [];
    $('a[href^="/novels-list?tags="]').each((_, el) => tagSlugs.push(cleanText(($(el).attr('href') || '').replace(/^.*tags=/, ''))));
    const tagNames = names('a[href^="/novels-list?tags="]');
    if (tagSlugs.concat(tagNames).some((t) => BLOCKED_TAG.test(t))) throw new Error('title not available');

    const paragraphs = [];
    $('#novel-synopsis-content p').each((_, el) => {
      const t = cleanText($(el).text());
      if (t) paragraphs.push(t);
    });
    const desc = paragraphs.length > 0 ? paragraphs.join('\n\n') : cleanText($('#novel-synopsis-content').text());

    const status = mapStatus(cleanText($('span[data-slot="badge"]').first().text()));
    const author = cleanText($('a[href^="/novels-list?author="]').first().text());
    const info = {
      title,
      image: coverOf($('meta[property="og:image"]').attr('content'), 640),
      desc,
      status,
      completed: status === 'COMPLETED',
      tags: genres,
      webURL: `${SITE_BASE}/novel/${encodeURIComponent(mangaId)}`,
      medium: 'novel',
    };
    if (author) info.author = author;
    const age = ageRatingOf(genres);
    if (age) info.ageRating = age;
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    const readPage = async (page) => {
      const text = flightText(await this.requestHTML(`${SITE_BASE}/novel/${encodeURIComponent(mangaId)}/chapters${page > 1 ? '?page=' + page : ''}`));
      const rows = [];
      arraysFor(text, 'chapters').forEach((list) => {
        (Array.isArray(list) ? list : []).forEach((r) => {
          if (r && typeof r.slug === 'string' && r.slug && r.chapterNumber !== undefined) rows.push(r);
        });
      });
      return { rows, totalPages: numberFor(text, 'totalPages') || 1, totalCount: numberFor(text, 'totalCount') };
    };

    const first = await readPage(1);
    if (first.rows.length === 0 && first.totalCount === 0) return [];
    const pages = [first.rows];
    const totalPages = Math.min(first.totalPages, CHAPTER_PAGES_MAX);
    for (let from = 2; from <= totalPages; from += CHAPTER_PAGES_AT_ONCE) {
      const batch = [];
      for (let p = from; p < from + CHAPTER_PAGES_AT_ONCE && p <= totalPages; p++) batch.push(readPage(p));
      (await Promise.all(batch)).forEach((r) => pages.push(r.rows));
    }

    const seen = new Set();
    const rows = [];
    pages.forEach((list) =>
      list.forEach((r) => {
        if (seen.has(r.slug)) return;
        seen.add(r.slug);
        rows.push(r);
      }),
    );
    if (rows.length === 0) throw new Error('WuxiaWorld.site: no chapters found for this novel');
    rows.sort((a, b) => a.chapterNumber - b.chapterNumber);

    let last = -Infinity;
    return rows.map((r) => {
      const display = r.displayChapterNumber !== null && r.displayChapterNumber !== undefined ? parseFloat(r.displayChapterNumber) : NaN;
      let number = Number.isNaN(display) ? Number(r.chapterNumber) : display;
      if (number <= last) number = Math.round((last + 0.0001) * 10000) / 10000;
      last = number;
      let name = cleanText(r.title);
      if (!/^chapter\b/i.test(name)) {
        name = name.replace(/^(?:[\s:\-]|\d+(?:\.\d+)?(?=[\s:\-]|$))+/, '').trim();
        const label = `Chapter ${r.displayChapterNumber || r.chapterNumber}`;
        name = name ? `${label}: ${name}` : label;
      }
      const chapter = { id: r.slug, chapterId: r.slug, name, number };
      const time = Date.parse(String(r.createdAt || '').replace(/^\$D/, ''));
      if (!Number.isNaN(time)) chapter.time = time;
      return chapter;
    });
  }

  async getChapterDetails(mangaId, chapterId) {
    const $ = cheerio.load(await this.requestHTML(`${SITE_BASE}/novel/${encodeURIComponent(mangaId)}/${encodeURIComponent(chapterId)}`));
    const body = $('div.content-rendered').first();
    body.find('script, style, ins, noscript, .adsbygoogle').remove();
    const paragraphs = [];
    body.find('p').each((_, el) => {
      const t = cleanText($(el).text());
      if (t) paragraphs.push(t);
    });
    if (paragraphs.length === 0) throw new Error('WuxiaWorld.site: no text found in this chapter');
    return { id: chapterId, mangaId, pages: [], text: paragraphs.join('\n\n') };
  }

  async requestHTML(url) {
    const manager = App.createRequestManager({});
    const request = App.createRequest({ url, method: 'GET', headers: { 'User-Agent': UA } });
    const response = await manager.schedule(request);
    if (response.status < 200 || response.status >= 300) throw new Error(`WuxiaWorld.site HTTP ${response.status}`);
    return response.data;
  }
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      hosts: ['wuxiaworld.site'],
      match: (u) => /\/_next\/image\?url=/.test(u) && /[?&]w=\d+/.test(u),
      low: (u) => (Number(/[?&]w=(\d+)/.exec(u)[1]) <= 256 ? u : u.replace(/([?&])w=\d+/, '$1w=256')),
      high: (u) => (Number(/[?&]w=(\d+)/.exec(u)[1]) >= 828 ? u : u.replace(/([?&])w=\d+/, '$1w=828')),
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
