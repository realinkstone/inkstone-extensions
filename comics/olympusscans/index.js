const SITE_BASE = 'https://olympusxyz.com';
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const SEARCH_PAGE_SIZE = 24;

function mapStatus(raw) {
  const s = (raw || '').toLowerCase();
  if (s.includes('activo')) return 'ONGOING';
  if (s.includes('final')) return 'COMPLETED';
  if (s.includes('pausado') || s.includes('hiatus')) return 'HIATUS';
  if (s.includes('cancel') || s.includes('abandonado')) return 'CANCELLED';
  return 'UNKNOWN';
}

function cleanText(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

const ACCENT_MAP = {
  á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u', ü: 'u', ñ: 'n',
  Á: 'a', É: 'e', Í: 'i', Ó: 'o', Ú: 'u', Ü: 'u', Ñ: 'n',
};
function foldForSearch(text) {
  let out = '';
  const s = (text || '').toLowerCase();
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    out += ACCENT_MAP[c] || c;
  }
  return out;
}

function absCover(u) {
  u = String(u || '');
  return u.charAt(0) === '/' && u.charAt(1) !== '/' ? SITE_BASE + u : u;
}

function toPartialManga(item) {
  if (!item || !item.slug || !item.name) return null;
  const image = absCover(item.cover);
  if (!image) return null;

  const statusRaw = typeof item.status === 'string' ? item.status : (item.status && item.status.name) || '';
  const manga = {
    mangaId: item.slug,
    title: cleanText(item.name),
    image,
    webURL: `${SITE_BASE}/series/comic-${item.slug}`,
    medium: 'comics',
  };
  if (statusRaw) {
    manga.completed = mapStatus(statusRaw) === 'COMPLETED';
  }
  if (typeof item.chapter_count === 'number') {
    manga.chapters = item.chapter_count;
  }
  return manga;
}

const SLUG_SUFFIX_RE = /-\d{8}-\d{9}$/;

class Source {
  getSourceFeeds() {
    return [
      { id: 'series', name: 'Series' },
      { id: 'capitulos', name: 'Latest Chapters' },
      { id: 'rankings', name: 'Rankings' },
    ];
  }

  async getSearchTags() {
    try {
      const json = await this.requestJSON(`${SITE_BASE}/api/genres-statuses`);
      const genres = (json && json.genres) || [];
      const tags = [];
      for (const g of genres) {
        const label = cleanText(g && g.name);
        if (label && g.id !== undefined && g.id !== null) {
          tags.push({ id: String(g.id), label });
        }
      }
      return tags;
    } catch (e) {
      console.error('OlympusScans getSearchTags failed: ' + (e && e.message));
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium === 'novel') {
      return { results: [] };
    }

    const page = (metadata && metadata.page) || 1;
    const query = (request && request.title) || '';

    if (query) {
      return this.searchByTitle(query, page);
    }

    const includedTags = (request && request.includedTags) || [];
    const genreId = includedTags.length > 0 && includedTags[0] && includedTags[0].id;
    if (genreId) {
      const url = `${SITE_BASE}/api/series?type=comic&direction=asc&page=${page}&genres=${encodeURIComponent(genreId)}`;
      const json = await this.requestJSON(url);
      return this.parseNestedSeriesPage(json, page);
    }

    const feed = (request && request.feed) || 'series';
    if (feed === 'capitulos') {
      const json = await this.requestJSON(`${SITE_BASE}/api/new-chapters?page=${page}`);
      return this.parseFlatSeriesPage(json, page);
    }
    if (feed === 'rankings') {
      const json = await this.requestJSON(`${SITE_BASE}/api/rankings?page=${page}&period=total_ranking`);
      return this.parseFlatSeriesPage(json, page);
    }

    const json = await this.requestJSON(`${SITE_BASE}/api/series?type=comic&direction=asc&page=${page}`);
    return this.parseNestedSeriesPage(json, page);
  }

  async searchByTitle(query, page) {
    const json = await this.requestJSON(`${SITE_BASE}/api/series/list`);
    const all = (json && json.data) || [];
    const needle = foldForSearch(query);
    const matched = [];
    for (const item of all) {
      if (item.type !== 'comic') continue;
      if (!foldForSearch(item.name).includes(needle)) continue;
      const manga = toPartialManga(item);
      if (manga) matched.push(manga);
    }

    const start = (page - 1) * SEARCH_PAGE_SIZE;
    const results = matched.slice(start, start + SEARCH_PAGE_SIZE);
    const hasNext = start + SEARCH_PAGE_SIZE < matched.length;
    return { results, metadata: results.length > 0 && hasNext ? { page: page + 1 } : undefined };
  }

  parseNestedSeriesPage(json, page) {
    const page_ = (json && json.data && json.data.series) || {};
    const rows = page_.data || [];
    const results = [];
    for (const item of rows) {
      const manga = toPartialManga(item);
      if (manga) results.push(manga);
    }
    const currentPage = page_.current_page || page;
    const lastPage = page_.last_page || currentPage;
    const hasNext = currentPage < lastPage;
    return { results, metadata: results.length > 0 && hasNext ? { page: page + 1 } : undefined };
  }

  parseFlatSeriesPage(json, page) {
    const rows = (json && json.data) || [];
    const results = [];
    for (const item of rows) {
      if (item.type && item.type !== 'comic') continue;
      const manga = toPartialManga(item);
      if (manga) results.push(manga);
    }
    const currentPage = (json && json.current_page) || page;
    const lastPage = (json && json.last_page) || currentPage;
    const hasNext = currentPage < lastPage;
    return { results, metadata: results.length > 0 && hasNext ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    let slug = mangaId;
    let json;
    try {
      json = await this.requestJSON(`${SITE_BASE}/api/series/${encodeURIComponent(slug)}`);
    } catch (e) {
      const resolved = await this.resolveCurrentSlug(mangaId);
      if (resolved) slug = resolved;
      try {
        json = await this.requestJSON(`${SITE_BASE}/api/series/${encodeURIComponent(slug)}`);
      } catch (e2) {
        const listed = await this.findListEntry(mangaId);
        if (!listed) throw e2;
        return {
          mangaInfo: {
            title: cleanText(listed.name) || mangaId,
            image: absCover(listed.cover),
            desc: '',
            status: 'unknown',
            tags: [],
            webURL: `${SITE_BASE}/series/comic-${slug}`,
            medium: 'comics',
          },
        };
      }
    }
    const data = (json && json.data) || {};

    const tags = [];
    const genres = Array.isArray(data.genres) ? data.genres : [];
    for (const g of genres) {
      const label = cleanText(g && g.name);
      if (label) tags.push(label);
    }

    const statusRaw = (data.status && data.status.name) || '';

    return {
      mangaInfo: {
        title: cleanText(data.name) || mangaId,
        image: absCover(data.cover),
        desc: (data.summary || '').trim(),
        status: mapStatus(statusRaw),
        tags,
        chapters: typeof data.chapter_count === 'number' ? data.chapter_count : undefined,
        webURL: `${SITE_BASE}/series/comic-${slug}`,
        medium: 'comics',
      },
    };
  }

  async getChapters(mangaId) {
    let slug = mangaId;
    const chapters = [];
    let page = 1;
    for (let i = 0; i < 200; i++) {
      const url = `${SITE_BASE}/api/series/${encodeURIComponent(slug)}/chapters?page=${page}&direction=asc&type=comic`;
      let json;
      try {
        json = await this.requestJSON(url);
      } catch (e) {
        if (page !== 1) throw e;
        const resolved = await this.resolveCurrentSlug(mangaId);
        if (resolved) slug = resolved;
        try {
          json = await this.requestJSON(
            `${SITE_BASE}/api/series/${encodeURIComponent(slug)}/chapters?page=${page}&direction=asc&type=comic`
          );
        } catch (e2) {
          console.error(`OlympusScans getChapters: chapter list unreachable for "${mangaId}": ${e2 && e2.message}`);
          throw e2;
        }
      }
      const rows = (json && json.data) || [];
      for (const row of rows) {
        if (row.id === undefined || row.id === null || !row.name) continue;
        const chapterId = String(row.id);
        const number = parseFloat(row.name);
        const chapter = {
          id: chapterId,
          chapterId,
          name: `Capítulo ${row.name}`,
          number: Number.isNaN(number) ? 0 : number,
        };
        const groupName = row.team && row.team.name ? cleanText(row.team.name) : '';
        if (groupName) chapter.group = groupName;
        const time = Date.parse(row.published_at);
        if (!Number.isNaN(time)) chapter.time = time;
        chapters.push(chapter);
      }

      const meta = (json && json.meta) || {};
      const currentPage = meta.current_page || page;
      const lastPage = meta.last_page || currentPage;
      if (currentPage >= lastPage || rows.length === 0) break;
      page += 1;
    }
    return chapters;
  }

  async getChapterDetails(mangaId, chapterId) {
    const url = `${SITE_BASE}/capitulo/${encodeURIComponent(chapterId)}/comic-${encodeURIComponent(mangaId)}`;
    const $ = cheerio.load(await this.request(url, 'text/html'));
    const pages = $('main.strip img')
      .map((i, el) => $(el).attr('src'))
      .get()
      .filter((p) => typeof p === 'string' && /^https?:\/\//.test(p));
    if (pages.length === 0) {
      throw new Error(`OlympusScans: chapter ${chapterId} of "${mangaId}" has no readable pages`);
    }
    return { id: chapterId, mangaId, pages };
  }

  async resolveCurrentSlug(staleSlug) {
    const base = staleSlug.replace(SLUG_SUFFIX_RE, '');
    if (base === staleSlug) return undefined;
    try {
      const json = await this.requestJSON(`${SITE_BASE}/api/series/list`);
      const all = (json && json.data) || [];
      for (const item of all) {
        if (item && typeof item.slug === 'string' && item.slug.replace(SLUG_SUFFIX_RE, '') === base) {
          return item.slug;
        }
      }
    } catch (e) {
      console.error('OlympusScans slug resolution failed: ' + (e && e.message));
    }
    return undefined;
  }

  async findListEntry(mangaId) {
    const base = mangaId.replace(SLUG_SUFFIX_RE, '');
    try {
      const json = await this.requestJSON(`${SITE_BASE}/api/series/list`);
      const all = (json && json.data) || [];
      for (const item of all) {
        if (item && typeof item.slug === 'string' && item.slug.replace(SLUG_SUFFIX_RE, '') === base) {
          return item;
        }
      }
    } catch (e) {
      console.error('OlympusScans list-entry fallback failed: ' + (e && e.message));
    }
    return undefined;
  }

  async requestJSON(url) {
    return JSON.parse(await this.request(url, 'application/json'));
  }

  async request(url, accept) {
    const manager = App.createRequestManager({});
    const request = App.createRequest({
      url,
      method: 'GET',
      headers: { 'User-Agent': UA, Accept: accept },
    });
    const response = await manager.schedule(request);
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`HTTP ${response.status}`);
    }
    return response.data;
  }
}

(function dropBadCovers() {
  const proto = Source.prototype;
  const inner = proto.getSearchResults;
  if (typeof inner !== 'function') return;
  proto.getSearchResults = async function () {
    const out = await inner.apply(this, arguments);
    const list = Array.isArray(out) ? out : out && out.results;
    if (Array.isArray(list)) list.forEach((m) => { if (m && !/^https?:\/\//.test(String(m.image || ''))) delete m.image; });
    return out;
  };
})();

module.exports = { Source };

(() => {
  const RULES = [
    {
      match: (u) => /imolbl\d*\.site\/.*-(lg|xl|md|sm)\.(webp|jpe?g|png)(\?.*)?$/i.test(u),
      high: (u) => u.replace(/-(lg|xl|md|sm)(\.(webp|jpe?g|png))/i, '-xl$2'),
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
