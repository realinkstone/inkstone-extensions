const API_BASE = 'https://api.remanga.org/api/v2';
const SITE_BASE = 'https://remanga.org';
const MEDIA_BASE = 'https://api.remanga.org';
const PAGE_SIZE = 30;

const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

function qs(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

const GENRES = [
  { id: 2, name: 'Экшен' },
  { id: 3, name: 'Боевые искусства' },
  { id: 5, name: 'Гарем' },
  { id: 6, name: 'Гендерная интрига' },
  { id: 7, name: 'Героическое фэнтези' },
  { id: 8, name: 'Детектив' },
  { id: 9, name: 'Дзёсэй' },
  { id: 10, name: 'Додзинси' },
  { id: 11, name: 'Драма' },
  { id: 13, name: 'История' },
  { id: 14, name: 'Киберпанк' },
  { id: 15, name: 'Кодомо' },
  { id: 16, name: 'Элементы юмора' },
  { id: 17, name: 'Махо-сёдзё' },
  { id: 18, name: 'Меха' },
  { id: 19, name: 'Мистика' },
  { id: 20, name: 'Научная фантастика' },
  { id: 21, name: 'Повседневность' },
  { id: 22, name: 'Постапокалиптика' },
  { id: 23, name: 'Приключения' },
  { id: 24, name: 'Психология' },
  { id: 25, name: 'Романтика' },
  { id: 27, name: 'Сверхъестественное' },
  { id: 28, name: 'Сёдзё' },
  { id: 30, name: 'Сёнэн' },
  { id: 32, name: 'Спорт' },
  { id: 33, name: 'Сэйнэн' },
  { id: 34, name: 'Трагедия' },
  { id: 35, name: 'Триллер' },
  { id: 36, name: 'Ужасы' },
  { id: 37, name: 'Фантастика' },
  { id: 38, name: 'Фэнтези' },
  { id: 39, name: 'Школьники' },
  { id: 40, name: 'Этти' },
  { id: 42, name: 'Эротика' },
  { id: 50, name: 'Комедия' },
  { id: 51, name: 'Мурим' },
  { id: 53, name: 'Юмор' },
  { id: 56, name: 'Попаданцы' },
  { id: 57, name: 'ЛитРПГ' },
  { id: 59, name: 'Боевик' },
];

class Source {
  getSourceFeeds() {
    return [
      { id: 'latest', name: 'Latest Updates' },
      { id: 'popular', name: 'Popular' },
      { id: 'views', name: 'Most Viewed' },
    ];
  }

  async getSearchTags() {
    return GENRES.map((g) => ({ id: String(g.id), label: g.name }));
  }

  async getSearchResults(request, metadata) {
    const query = (request && request.title) || '';
    const feed = (request && request.feed) || 'latest';
    const tagIds = ((request && request.includedTags) || []).map((t) => t.id).filter(Boolean);
    const page = (metadata && metadata.page) || 1;

    let url;
    if (query) {
      url = `${API_BASE}/search/?${qs({ query, count: PAGE_SIZE, page })}`;
    } else {
      const params = { count: PAGE_SIZE, page };
      if (feed === 'popular') params.ordering = '-votes';
      else if (feed === 'views') params.ordering = '-views';
      else params.ordering = '-chapter_date';
      const genres = tagIds.map((id) => `genres=${encodeURIComponent(String(id))}`).join('&');
      url = `${API_BASE}/search/catalog/?${qs(params)}${genres ? `&${genres}` : ''}`;
    }

    const json = await this.requestJSON(url);
    const items = json.results || [];
    const results = sortHasChaptersFirst(items.map(toPartialManga));
    let more = items.length > 0;
    if (json.meta && typeof json.meta.total_pages === 'number') more = more && page < json.meta.total_pages;
    else if (!query) more = more && !!json.next;
    return { results, metadata: more ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const s = await this.requestJSON(`${API_BASE}/titles/${encodeURIComponent(mangaId)}/`);
    if (!s || !s.dir) throw new Error('ReManga: title not found');
    return { mangaInfo: toMangaInfo(s) };
  }

  async getChapters(mangaId) {
    try {
      const detail = await this.requestJSON(`${API_BASE}/titles/${encodeURIComponent(mangaId)}/`);
      const branch = detail && detail.branches && detail.branches[0];
      if (!branch) return [];
      const branchId = branch.id;

      const WAVE = 6;
      const all = [];
      const seen = new Set();
      let done = false;
      for (let first = 1; first <= 400 && !done; first += WAVE) {
        const pages = [];
        for (let page = first; page < first + WAVE; page++) pages.push(page);
        const waves = await Promise.all(
          pages.map((page) =>
            this.requestJSON(`${API_BASE}/titles/chapters/?${qs({ branch_id: branchId, count: 50, page })}`)
          )
        );
        for (const json of waves) {
          const rows = (json && json.results) || [];
          for (const c of rows) {
            if (seen.has(c.id)) continue;
            seen.add(c.id);
            all.push(toChapter(c));
          }
          if (!rows.length || !json.next) {
            done = true;
            break;
          }
        }
      }
      return all;
    } catch (e) {
      console.error('ReManga getChapters failed:', e);
      throw e;
    }
  }

  async getChapterDetails(mangaId, chapterId) {
    try {
      const c = await this.requestJSON(`${API_BASE}/titles/chapters/${encodeURIComponent(chapterId)}/`);
      const groups = (c && c.pages) || [];
      const pages = [];
      for (const group of groups) {
        for (const img of group) {
          if (img && img.link) pages.push(img.link);
        }
      }
      return { id: chapterId, mangaId, pages };
    } catch (e) {
      console.error('ReManga getChapterDetails failed:', e);
      throw e;
    }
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
      throw new Error(`ReManga API HTTP ${response.status}`);
    }
    return JSON.parse(response.data);
  }
}

function coverUrl(img) {
  if (!img) return undefined;
  const path = img.mid || img.high || img.low;
  if (!path) return undefined;
  if (/^https?:\/\//.test(path)) return path;
  return `${MEDIA_BASE}${path.startsWith('/') ? '' : '/'}${path}`;
}

function mapStatus(status) {
  const id = status && status.id;
  switch (id) {
    case 1:
      return 'COMPLETED';
    case 2:
      return 'ONGOING';
    case 3:
      return 'HIATUS';
    default:
      return 'UNKNOWN';
  }
}

function mapAgeLimit(ageLimit) {
  const id = ageLimit && typeof ageLimit === 'object' ? ageLimit.id : ageLimit;
  switch (id) {
    case 0:
      return 0;
    case 1:
      return 16;
    case 2:
      return 18;
    default:
      return undefined;
  }
}

function ageFromGenres(genres) {
  let age;
  for (const g of genres || []) {
    if (!g) continue;
    if (g.id === 42) return 18;
    if (g.id === 40) age = 16;
  }
  return age;
}

function sortHasChaptersFirst(results) {
  const withChapters = [];
  const withoutChapters = [];
  for (const r of results) {
    if (typeof r.chapters === 'number' && r.chapters > 0) withChapters.push(r);
    else withoutChapters.push(r);
  }
  return withChapters.concat(withoutChapters);
}

function toPartialManga(s) {
  return {
    mangaId: s.dir,
    title: s.main_name || s.rus_name || s.en_name,
    image: coverUrl(s.cover || s.img),
    tags: undefined,
    webURL: s.dir ? `${SITE_BASE}/manga/${encodeURIComponent(s.dir)}` : undefined,
    medium: 'comics',
    rating: s.avg_rating !== undefined ? Number(s.avg_rating) : undefined,
    chapters: typeof s.count_chapters === 'number' ? s.count_chapters : undefined,
    completed: s.status ? mapStatus(s.status) === 'COMPLETED' : undefined,
    releaseDate: s.issue_year ? String(s.issue_year) : undefined,
    ageRating: s.is_erotic ? 18 : ageFromGenres(s.genres),
  };
}

function toMangaInfo(s) {
  let creators = s.creators || {};
  if (Array.isArray(creators)) {
    const byType = {};
    for (const c of creators) {
      if (!c || c.type === undefined || c.type === null) continue;
      (byType[String(c.type)] = byType[String(c.type)] || []).push(c);
    }
    creators = byType;
  }
  const authors = (creators['1'] || []).map((c) => c.name).filter(Boolean);
  const artists = (creators['2'] || []).map((c) => c.name).filter(Boolean);
  const publishers = (creators['3'] || []).map((c) => c.name).filter(Boolean);
  const branch = (s.branches && s.branches[0]) || null;

  return {
    title: s.main_name || s.rus_name || s.en_name,
    image: coverUrl(s.cover || s.img),
    author: [authors.join(', '), artists.join(', ')].filter(Boolean).join(' / ') || undefined,
    desc: htmlToText(s.description),
    status: mapStatus(s.status),
    tags: (s.genres || []).map((g) => g.name),
    webURL: s.dir ? `${SITE_BASE}/manga/${encodeURIComponent(s.dir)}` : undefined,
    medium: 'comics',
    rating: s.avg_rating !== undefined ? Number(s.avg_rating) : undefined,
    chapters:
      typeof s.count_chapters === 'number'
        ? s.count_chapters
        : branch && typeof branch.count_chapters === 'number'
          ? branch.count_chapters
          : undefined,
    completed: mapStatus(s.status) === 'COMPLETED',
    releaseDate: s.issue_year ? String(s.issue_year) : undefined,
    publisher: publishers.join(', ') || undefined,
    ageRating: mapAgeLimit(s.age_limit),
  };
}

function toChapter(c) {
  const parsedNumber = parseFloat(c.chapter);
  const base = c.name && String(c.name).trim() ? c.name : `Глава ${c.chapter}`;
  return {
    id: String(c.id),
    chapterId: String(c.id),
    name: c.is_paid && !c.is_bought ? `${base} (Locked, Paid)` : base,
    number: Number.isFinite(parsedNumber) ? parsedNumber : c.index,
    volume: c.tome !== undefined && c.tome !== null ? String(c.tome) : undefined,
    group: (c.publishers && c.publishers[0] && c.publishers[0].name) || undefined,
    time: c.upload_date ? Date.parse(c.upload_date) : undefined,
  };
}

function htmlToText(html) {
  if (!html) return '';
  const $ = cheerio.load(String(html));
  $('br').each((_, el) => {
    $(el).replaceWith('\n');
  });
  $('p, div, li').each((_, el) => {
    const isParagraph = el.tagName && el.tagName.toLowerCase() === 'p';
    $(el).append(isParagraph ? '\n\n' : '\n');
  });
  return $.root()
    .text()
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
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
