const SITE_BASE = 'https://komiku.to';
const API_BASE = 'https://api.komiku.org';
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const PAGE_SIZE = 10;

function cleanText(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

function extractMangaId(href) {
  const m = (href || '').match(/\/manga\/([^/?#]+)/);
  return m ? m[1] : '';
}

function lastPathSegment(href) {
  const parts = (href || '').split('/').filter(Boolean);
  return parts[parts.length - 1] || '';
}

function parseChapterNumber(name) {
  const m = (name || '').match(/(\d+(?:\.\d+)?)/);
  return m ? parseFloat(m[1]) : 0;
}

function parseChapterDate(text) {
  if (!text) return undefined;
  const m = text.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return undefined;
  const day = parseInt(m[1], 10);
  const month = parseInt(m[2], 10) - 1;
  const year = parseInt(m[3], 10);
  return Date.UTC(year, month, day);
}

function parseAgeRating(text) {
  const m = (text || '').match(/(\d+)/);
  return m ? parseInt(m[1], 10) : undefined;
}

function parseViews(text) {
  const m = (text || '').match(/Total:\s*(\d+)/i);
  if (!m) return undefined;
  const n = parseInt(m[1], 10);
  return Number.isNaN(n) ? undefined : n;
}

function mapStatus(text) {
  const s = (text || '').toLowerCase();
  if (s.includes('ongoing')) return 'ONGOING';
  if (s.includes('complet')) return 'COMPLETED';
  if (s.includes('hiatus')) return 'HIATUS';
  if (s.includes('cancel') || s.includes('dropped')) return 'CANCELLED';
  return 'UNKNOWN';
}

function parseBgeCards($) {
  const results = [];
  $('.bge').each((_, el) => {
    const card = $(el);
    const link = card.find('.bgei a').first();
    const mangaId = extractMangaId(link.attr('href'));
    if (!mangaId) return;

    const title = cleanText(card.find('.kan h3').first().text());
    if (!title) return;

    let image = (link.find('img').first().attr('src') || '').trim();
    if (!/^https?:\/\//.test(image)) image = '';

    results.push({
      mangaId,
      title,
      image,
      webURL: `${SITE_BASE}/manga/${mangaId}/`,
      medium: 'comics',
    });
  });
  return results;
}

function findTableValue($, label) {
  let found = null;
  $('.inftable tr').each((_, tr) => {
    const tds = $(tr).find('td');
    if (tds.length < 2) return;
    const key = cleanText($(tds[0]).text()).replace(/:$/, '');
    if (key === label) {
      found = $(tds[1]);
      return false;
    }
  });
  return found;
}

class Source {
  getSourceFeeds() {
    return [
      { id: 'latest', name: 'Latest' },
      { id: 'new', name: 'New' },
      { id: 'popular', name: 'Popular' },
      { id: 'manga', name: 'Manga' },
      { id: 'manhwa', name: 'Manhwa' },
      { id: 'manhua', name: 'Manhua' },
    ];
  }

  async getSearchTags() {
    try {
      const raw = await this.requestHTML(`${SITE_BASE}/pustaka/__data.json`);
      const doc = typeof raw === 'string' ? JSON.parse(raw) : raw;
      let tags = [];
      for (const node of doc.nodes || []) {
        const table = node && node.data;
        if (!Array.isArray(table)) continue;
        const get = (i) => (typeof i === 'number' && i >= 0 ? table[i] : undefined);
        for (const entry of table) {
          if (!entry || typeof entry !== 'object' || Array.isArray(entry) || !Array.isArray(get(entry.genres))) continue;
          const found = [];
          for (const gi of get(entry.genres)) {
            const g = get(gi);
            const id = g && get(g.slug);
            const label = g && get(g.name);
            if (typeof id === 'string' && typeof label === 'string' && id && label) found.push({ id, label });
          }
          if (found.length > tags.length) tags = found;
        }
      }
      return tags;
    } catch (e) {
      console.error('Komiku getSearchTags failed: ' + (e && e.message));
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'comics') {
      return { results: [] };
    }

    const query = (request && request.title) || '';
    const includedTags = (request && request.includedTags) || [];
    const feed = (request && request.feed) || 'latest';
    const page = (metadata && metadata.page) || 1;

    let basePath;
    let extraQuery;
    if (query) {
      basePath = '/';
      extraQuery = `post_type=manga&s=${encodeURIComponent(query)}`;
    } else if (includedTags.length > 0 && includedTags[0] && includedTags[0].id) {
      basePath = `/genre/${encodeURIComponent(includedTags[0].id)}/`;
      extraQuery = undefined;
    } else if (feed === 'popular') {
      basePath = '/other/hot/';
      extraQuery = undefined;
    } else if (feed === 'new') {
      basePath = '/manga/';
      extraQuery = 'orderby=date';
    } else if (feed === 'manga' || feed === 'manhwa' || feed === 'manhua') {
      basePath = '/manga/';
      extraQuery = `tipe=${feed}`;
    } else {
      basePath = '/manga/';
      extraQuery = undefined;
    }

    const path = page > 1 ? `${basePath}page/${page}/` : basePath;
    const url = extraQuery ? `${API_BASE}${path}?${extraQuery}` : `${API_BASE}${path}`;

    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);
    const results = parseBgeCards($);

    return {
      results,
      metadata: results.length >= PAGE_SIZE ? { page: page + 1 } : undefined,
    };
  }

  async getMangaDetails(mangaId) {
    const url = `${SITE_BASE}/manga/${encodeURIComponent(mangaId)}`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);

    let ld = {};
    $('script[type="application/ld+json"]').each((_, el) => {
      try {
        const j = JSON.parse($(el).contents().text());
        if (j && j['@type'] === 'ComicSeries') ld = j;
      } catch (e) {}
    });
    const title = cleanText(ld.name || '') || cleanText($('#comic-title').first().text()).replace(/^Komik\s+/i, '') || mangaId;

    let image = String(ld.image || $('meta[property="og:image"]').attr('content') || '').trim();
    if (!/^https?:\/\//.test(image)) image = '';

    const author = undefined;
    const status = mapStatus($('a[href^="/status/"]').first().text());
    const ageMatch = /age_rating:(\d+)/.exec(html);
    const ageRating = ageMatch ? parseInt(ageMatch[1], 10) : undefined;
    const viewsMatch = /views_total:(\d+)/.exec(html);
    const views = viewsMatch ? parseInt(viewsMatch[1], 10) : undefined;

    const tags = [];
    const genreDd = $('dt').filter((_, dt) => cleanText($(dt).text()) === 'Genre').first().next('dd');
    genreDd.find('a[href^="/genre/"]').each((_, a) => {
      const t = cleanText($(a).text());
      if (t && tags.indexOf(t) === -1) tags.push(t);
    });

    const desc = cleanText(ld.description || '');

    const mangaInfo = {
      title,
      image,
      author,
      desc,
      status,
      tags,
      webURL: url,
      medium: 'comics',
    };
    if (ageRating !== undefined) mangaInfo.ageRating = ageRating;
    if (views !== undefined) mangaInfo.views = views;

    return { mangaInfo };
  }

  async getChapters(mangaId) {
    const url = `${SITE_BASE}/manga/${encodeURIComponent(mangaId)}`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);

    const raw = [];
    $('li.chapter-row').each((_, li) => {
      const $li = $(li);
      const link = $li.find('a[href]').first();
      const href = link.attr('href') || '';
      const chapterId = lastPathSegment(href);
      if (!chapterId) return;

      const name = cleanText($li.find('a span.visit').first().text()) || cleanText(link.text());
      const iso = $li.find('time[datetime]').first().attr('datetime') || '';
      const parsed = Date.parse(iso);
      const time = Number.isNaN(parsed) ? undefined : parsed;

      raw.push({ chapterId, name, number: parseChapterNumber(name), time });
    });

    raw.reverse();

    return raw.map((r) => {
      const chapter = { id: r.chapterId, chapterId: r.chapterId, name: r.name, number: r.number };
      if (r.time !== undefined) chapter.time = r.time;
      return chapter;
    });
  }

  async getChapterDetails(mangaId, chapterId) {
    const url = `${SITE_BASE}/${encodeURIComponent(chapterId)}`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);

    const pages = [];
    const section = $('section[data-chapter]').first();
    section.find('[data-page] img').each((_, img) => {
      const src = ($(img).attr('src') || $(img).attr('data-src') || '').trim();
      if (/^https?:\/\//.test(src) && pages.indexOf(src) === -1) pages.push(src);
    });
    if (pages.length === 0) {
      $('#Baca_Komik img.ww').each((_, img) => {
        const src = ($(img).attr('data-src') || $(img).attr('data-lazy-src') || $(img).attr('src') || '').trim();
        if (/^https?:\/\//.test(src)) pages.push(src);
      });
    }
    if (pages.length === 0) throw new Error('Komiku: no pages found in this chapter');

    return { id: chapterId, mangaId, pages };
  }

  async requestHTML(url) {
    const manager = App.createRequestManager({});
    const request = App.createRequest({
      url,
      method: 'GET',
      headers: { 'User-Agent': UA },
    });
    const response = await manager.schedule(request);
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`HTTP ${response.status}`);
    }
    return response.data;
  }
}

module.exports = { Source };

(() => {
  const RULES = [
    {
      hosts: ['thumbnail.komiku.org'],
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
