const SITE_BASE = 'https://lhentai.com';
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const FEEDS = [
  { id: 'latest', name: 'Latest Updates', path: '/browse' },
];

const GENRES = [
  { id: 'full-color', label: 'Full Color' },
  { id: 'big-breasts', label: 'Big Breasts' },
  { id: 'sole-female', label: 'Sole Female' },
  { id: 'sole-male', label: 'Sole Male' },
  { id: 'milf', label: 'MILF' },
  { id: 'stockings', label: 'Stockings' },
  { id: 'group', label: 'Group' },
  { id: 'nakadashi', label: 'Nakadashi' },
  { id: 'blowjob', label: 'Blowjob' },
  { id: 'paizuri', label: 'Paizuri' },
  { id: 'anal', label: 'Anal' },
  { id: 'yuri', label: 'Yuri' },
  { id: 'yaoi', label: 'Yaoi' },
  { id: 'harem', label: 'Harem' },
  { id: 'netorare', label: 'Netorare' },
  { id: 'incest', label: 'Incest' },
  { id: 'monster-girl', label: 'Monster Girl' },
  { id: 'elf', label: 'Elf' },
  { id: 'uncensored', label: 'Uncensored' },
];

const HIDDEN_TAGS = ['lolicon', 'shotacon', 'loli', 'shota', 'toddlercon'];

function checkAllowed($) {
  const hidden = $('a[href^="/tag/"]')
    .map((_, el) => String($(el).attr('href') || '').replace('/tag/', '').toLowerCase())
    .get()
    .some((slug) => HIDDEN_TAGS.indexOf(slug) >= 0);
  if (hidden) throw new Error('lHentai: this gallery is not available');
}

function cleanText(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function absolute(url) {
  const u = String(url || '').trim();
  if (!u || u.indexOf('data:') === 0) return '';
  if (/^https?:\/\//i.test(u)) return u;
  if (u.indexOf('//') === 0) return 'https:' + u;
  return SITE_BASE + (u.charAt(0) === '/' ? '' : '/') + u;
}

function extractId(url) {
  const m = String(url || '').match(/\/g\/(\d+)/);
  return m ? m[1] : '';
}

class Source {
  constructor() {
    this.requests = App.createRequestManager({ rateLimit: { requestsPerSecond: 3 } });
  }

  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  getSearchTags() {
    return GENRES.map((g) => ({ id: g.id, label: g.label }));
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'comics') return { results: [] };
    const query = cleanText(request && request.title);
    const tags = ((request && request.includedTags) || [])
      .map((t) => cleanText(t && (t.id || t.label)).toLowerCase())
      .filter(Boolean);
    const page = (metadata && metadata.page) || 1;

    let url;
    if (query) {
      url = `${SITE_BASE}/browse?q=${encodeURIComponent(query)}&page=${page}`;
    } else if (tags.length > 0) {
      url = `${SITE_BASE}/tag/${encodeURIComponent(tags[0])}?page=${page}`;
    } else {
      url = `${SITE_BASE}/browse?page=${page}`;
    }

    const res = await this.fetchHTML(url, true);
    if (res.status === 404) return { results: [] };
    const $ = cheerio.load(res.data);
    const results = [];
    const seen = new Set();

    $('a.grid-card[href^="/g/"], a[href^="/g/"]').each((_, el) => {
      const href = $(el).attr('href') || '';
      const mangaId = extractId(href);
      if (!mangaId || seen.has(mangaId)) return;
      const imgEl = $(el).find('img').first();
      const image = absolute(imgEl.attr('src') || imgEl.attr('data-src'));
      const aria = cleanText($(el).find('[aria-label]').first().attr('aria-label')).replace(/^Portada de\s+/i, '');
      const title = cleanText($(el).find('.grid-card__title, h2, h3').first().text() || aria || imgEl.attr('alt'));
      if (!title || !image) return;
      seen.add(mangaId);
      results.push({
        mangaId,
        title,
        image,
        referer: SITE_BASE + '/',
        webURL: `${SITE_BASE}/g/${mangaId}`,
        medium: 'comics',
        ageRating: 18,
      });
    });

    const hasNext = results.length >= 20 && $(`a[href*="page=${page + 1}"]`).length > 0;
    return { results, metadata: hasNext ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const url = `${SITE_BASE}/g/${encodeURIComponent(mangaId)}`;
    const res = await this.fetchHTML(url);
    const $ = cheerio.load(res.data);
    checkAllowed($);
    const title = cleanText($('h1').first().text()) || `Galería ${mangaId}`;
    const coverImg = $('img[src*="/api/media/"][src*="cover"]').first();
    const image = absolute(coverImg.attr('src') || $('img[src*="/api/media/"]').first().attr('src'));
    const tags = [];
    $('a[href^="/tag/"]').each((_, el) => {
      const t = cleanText($(el).text()).replace(/\s+\d[\d,.]*\s*$/, '');
      if (t && tags.indexOf(t) < 0) tags.push(t);
    });
    const authors = [];
    $('a[href^="/artist/"]').each((_, el) => {
      const a = cleanText($(el).text()).replace(/\s+\d[\d,.]*\s*$/, '');
      if (a && authors.indexOf(a) < 0) authors.push(a);
    });
    const desc = tags.length > 0 ? `Etiquetas: ${tags.join(', ')}` : title;
    const info = {
      title,
      image,
      referer: SITE_BASE + '/',
      desc,
      status: 'COMPLETED',
      completed: true,
      tags,
      webURL: url,
      medium: 'comics',
      ageRating: 18,
    };
    if (authors.length > 0) info.author = authors.join(', ');
    return { mangaInfo: info };
  }

  async getChapters(mangaId) {
    return [
      {
        id: String(mangaId),
        chapterId: String(mangaId),
        name: 'Galería completa',
        number: 1,
      },
    ];
  }

  async getChapterDetails(mangaId, chapterId) {
    const url = `${SITE_BASE}/g/${encodeURIComponent(mangaId)}`;
    const res = await this.fetchHTML(url, false, SITE_BASE + '/');
    const $ = cheerio.load(res.data);
    checkAllowed($);
    const pages = [];
    const seen = new Set();

    $('img[src*="/api/media/"], img[data-src*="/api/media/"]').each((_, el) => {
      const raw = $(el).attr('src') || $(el).attr('data-src') || '';
      if (!raw || /cover\./i.test(raw)) return;
      const full = absolute(raw.replace(/\?.*$/, ''));
      if (full && !seen.has(full)) {
        seen.add(full);
        pages.push(full);
      }
    });

    if (pages.length === 0) throw new Error('lHentai returned no pages for this gallery');
    return { id: chapterId, mangaId, pages, referer: url };
  }

  async fetchHTML(url, allow404, referer) {
    const response = await this.requests.schedule(App.createRequest({
      url,
      method: 'GET',
      headers: {
        'User-Agent': UA,
        Accept: 'text/html,application/xhtml+xml',
        Referer: referer || SITE_BASE + '/',
      },
    }));
    if (allow404 && response.status === 404) return response;
    if (response.status < 200 || response.status >= 300) throw new Error(`lHentai HTTP ${response.status}`);
    return response;
  }
}

module.exports = { Source };

;(function () {
  var Source = module.exports && module.exports.Source;
  if (typeof Source !== 'function') return;

  var FLAGS = {"check":true,"explicit":true};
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
