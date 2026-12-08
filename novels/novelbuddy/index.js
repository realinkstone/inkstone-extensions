const SITE_BASE = 'https://novelbuddy.me';
const API_BASE = 'https://api.novelbuddy.me';
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const KNOWN_TAG_RE =
  /^<\/?(p|br|strong|em|b|i|u|s|span|div|li|ul|ol|a|h[1-6]|blockquote|sup|sub|hr|img)(?:[\s/>]|$)/i;

function escapeStrayAngleBrackets(html) {
  let out = '';
  for (let i = 0; i < html.length; i++) {
    const ch = html[i];
    if (ch === '<' && !KNOWN_TAG_RE.test(html.slice(i))) {
      out += '&lt;';
    } else {
      out += ch;
    }
  }
  return out;
}

function htmlToText(html) {
  if (!html) return '';
  const $ = cheerio.load(escapeStrayAngleBrackets(String(html)));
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

function cleanText(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

function mapStatus(text) {
  const s = String(text || '').toLowerCase();
  if (s.includes('ongoing')) return 'ONGOING';
  if (s.includes('complet')) return 'COMPLETED';
  if (s.includes('hiatus')) return 'HIATUS';
  if (s.includes('cancel') || s.includes('dropped')) return 'CANCELLED';
  return 'UNKNOWN';
}

function statCount(stats, camelKey, snakeKey) {
  if (!stats) return undefined;
  const v = stats[camelKey] !== undefined ? stats[camelKey] : stats[snakeKey];
  return typeof v === 'number' ? v : undefined;
}

function mapListItem(raw) {
  const manga = {
    mangaId: raw.id,
    title: cleanText(raw.name) || raw.slug || raw.id,
    image: raw.cover || undefined,
    webURL: raw.url ? `${SITE_BASE}${raw.url}` : undefined,
    medium: 'novel',
  };
  const summary = htmlToText(raw.summary);
  if (summary) manga.summary = summary;
  if (raw.status) {
    manga.status = mapStatus(raw.status);
    manga.completed = manga.status === 'COMPLETED';
  }
  if (Array.isArray(raw.genres) && raw.genres.length) {
    manga.tags = raw.genres.map((g) => g.name).filter(Boolean);
  }
  if (typeof raw.rating === 'number' && raw.rating > 0) manga.rating = raw.rating;
  const views = statCount(raw.stats, 'views', 'views');
  if (views !== undefined) manga.views = views;
  const chapters = statCount(raw.stats, 'chaptersCount', 'chapters_count');
  if (chapters !== undefined) manga.chapters = chapters;
  return manga;
}

function parseNextData(html) {
  const $ = cheerio.load(html);
  const raw = $('#__NEXT_DATA__').first().html();
  if (!raw) throw new Error('__NEXT_DATA__ not found on page');
  return JSON.parse(raw);
}

class Source {
  getSourceFeeds() {
    return [
      { id: 'latest', name: 'Latest' },
      { id: 'ranking-day', name: 'Top Day' },
      { id: 'ranking-week', name: 'Top Week' },
      { id: 'ranking-month', name: 'Top Month' },
    ];
  }

  async getSortOptions() {
    return [
      { id: 'latest', label: 'Latest' },
      { id: 'popular', label: 'Popular' },
      { id: 'rating', label: 'Rating' },
      { id: 'views', label: 'Views' },
    ];
  }

  async getSearchTags() {
    try {
      const json = await this.requestJSON(`${API_BASE}/genres`);
      if (!json.success || !json.data || !Array.isArray(json.data.items)) return [];
      return json.data.items
        .map((g) => ({ id: g.slug, label: g.name }))
        .filter((t) => t.id && t.label);
    } catch (e) {
      console.error('NovelBuddy getSearchTags failed:', e);
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'novel') {
      return { results: [] };
    }

    const page = (metadata && metadata.page) || 1;
    const query = (request && request.title) || '';

    try {
      if (query) {
        const url = `${API_BASE}/titles/search?q=${encodeURIComponent(query)}&page=${page}`;
        const json = await this.requestJSON(url);
        if (!json.success || !json.data) return { results: [] };
        const results = (json.data.items || []).map(mapListItem);
        const pagination = json.data.pagination;
        return {
          results,
          metadata: pagination && pagination.has_next ? { page: page + 1 } : undefined,
        };
      }

      const tagIds = ((request && request.includedTags) || []).map((t) => t.id).filter(Boolean);
      if (tagIds.length > 0) {
        const sort = (request && request.sortId) || 'latest';
        const url = `${SITE_BASE}/genres/${encodeURIComponent(tagIds[0])}?sort=${encodeURIComponent(
          sort
        )}&page=${page}`;
        const html = await this.requestHTML(url);
        const pageProps = parseNextData(html).props.pageProps;
        const results = (pageProps.items || []).map(mapListItem);
        const pagination = pageProps.pagination;
        return {
          results,
          metadata: pagination && pagination.has_next ? { page: page + 1 } : undefined,
        };
      }

      const feed = (request && request.feed) || 'latest';
      let url;
      if (feed.indexOf('ranking-') === 0) {
        const tab = `top-${feed.slice('ranking-'.length)}`;
        url = `${SITE_BASE}/ranking?tab=${encodeURIComponent(tab)}&page=${page}`;
      } else {
        url = `${SITE_BASE}/latest?page=${page}`;
      }
      const html = await this.requestHTML(url);
      const pageProps = parseNextData(html).props.pageProps;
      const items = pageProps.items || pageProps.initialItems || [];
      const pagination = pageProps.pagination || pageProps.initialPagination;
      const results = items.map(mapListItem);
      return {
        results,
        metadata: pagination && pagination.has_next ? { page: page + 1 } : undefined,
      };
    } catch (e) {
      console.error('NovelBuddy getSearchResults failed:', e);
      throw e;
    }
  }

  async getMangaDetails(mangaId) {
    const json = await this.requestJSON(`${API_BASE}/titles/${encodeURIComponent(mangaId)}`);
    if (!json.success || !json.data || !json.data.title) {
      throw new Error('NovelBuddy: manga not found');
    }
    const t = json.data.title;

    const author = (t.authors || []).map((a) => a.name).filter(Boolean).join(', ');
    const status = mapStatus(t.status);

    const mangaInfo = {
      title: cleanText(t.name) || mangaId,
      image: t.cover || undefined,
      desc: htmlToText(t.summary),
      status,
      tags: (t.genres || []).map((g) => g.name).filter(Boolean),
      webURL: t.url ? `${SITE_BASE}${t.url}` : `${SITE_BASE}/`,
      medium: 'novel',
      completed: status === 'COMPLETED',
    };
    if (author) mangaInfo.author = author;
    const views = statCount(t.stats, 'views', 'views');
    if (views !== undefined) mangaInfo.views = views;
    const chapters = statCount(t.stats, 'chaptersCount', 'chapters_count');
    if (chapters !== undefined) mangaInfo.chapters = chapters;
    if (typeof t.rating === 'number' && t.rating > 0) mangaInfo.rating = t.rating;

    return { mangaInfo };
  }

  async getChapters(mangaId) {
    try {
      const json = await this.requestJSON(`${API_BASE}/titles/${encodeURIComponent(mangaId)}/chapters`);
      if (!json.success || !json.data || !Array.isArray(json.data.chapters)) return [];

      const chapters = json.data.chapters.map((c) => {
        let number = typeof c.number === 'number' ? c.number : undefined;
        if (number === undefined) {
          const m = String(c.slug || '').match(/chapter-([0-9.]+)/i);
          number = m ? parseFloat(m[1]) : 0;
        }
        const chapter = {
          id: c.id,
          chapterId: c.id,
          name: c.name || `Chapter ${number}`,
          number,
        };
        if (c.updated_at) chapter.time = Date.parse(c.updated_at);
        return chapter;
      });

      return chapters.sort((a, b) => b.number - a.number);
    } catch (e) {
      console.error('NovelBuddy getChapters failed:', e);
      throw e;
    }
  }

  async getChapterDetails(mangaId, chapterId) {
    try {
      const url = `${API_BASE}/titles/${encodeURIComponent(mangaId)}/chapters/${encodeURIComponent(chapterId)}`;
      const json = await this.requestJSON(url);
      if (!json.success || !json.data || !json.data.chapter) {
        throw new Error('NovelBuddy: chapter not found');
      }
      const text = htmlToText(json.data.chapter.content);
      return { id: chapterId, mangaId, pages: [], text };
    } catch (e) {
      console.error('NovelBuddy getChapterDetails failed:', e);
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
      throw new Error(`NovelBuddy API HTTP ${response.status}`);
    }
    return JSON.parse(response.data);
  }

  async requestHTML(url) {
    const manager = App.createRequestManager({});
    const request = App.createRequest({
      url,
      method: 'GET',
      headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml' },
    });
    const response = await manager.schedule(request);
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`NovelBuddy HTTP ${response.status}`);
    }
    return response.data;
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
