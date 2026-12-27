const SITE_BASE = 'https://rawkuma.net';
const SEARCH_AJAX_URL = `${SITE_BASE}/wp-admin/admin-ajax.php?action=advanced_search`;
const LIBRARY_URL = `${SITE_BASE}/library/`;
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

function cleanText(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

function mapStatus(text) {
  const s = (text || '').toLowerCase();
  if (s.includes('ongoing')) return 'ONGOING';
  if (s.includes('complet')) return 'COMPLETED';
  if (s.includes('hiatus')) return 'HIATUS';
  if (s.includes('cancel')) return 'CANCELLED';
  return 'UNKNOWN';
}

function extractMangaId(href) {
  const m = (href || '').match(/\/manga\/([^/?#]+)\/?$/);
  if (!m) return '';
  try {
    return decodeURIComponent(m[1]);
  } catch (e) {
    return m[1];
  }
}

function lastPathSegment(href) {
  const parts = (href || '').split('/').filter(Boolean);
  return parts[parts.length - 1] || '';
}

function extractJsonLd($, type) {
  let result = null;
  $('script[type="application/ld+json"]').each((_, el) => {
    if (result) return;
    const text = $(el).html() || $(el).text() || '';
    try {
      const data = JSON.parse(text);
      const types = Array.isArray(data['@type']) ? data['@type'] : [data['@type']];
      if (types.indexOf(type) !== -1) result = data;
    } catch (e) {
    }
  });
  return result;
}

function extractDescription($) {
  let node = $('[itemprop="description"][data-show="false"]').first();
  if (node.length === 0 || cleanText(node.text()) === '') {
    node = $('[itemprop="description"][data-show="true"]').first();
  }
  if (node.length === 0) return '';
  const clone = node.clone();
  clone.find('hr').replaceWith(' ');
  return cleanText(clone.text()).replace(/\s*\[…\]\s*$/, '').trim();
}

function loadFragment(html) {
  return cheerio.load(html, null, false);
}

function parseSearchCards($) {
  const results = [];
  $.root().children('div').each((_, el) => {
    const card = $(el);
    const infoBlock = card.children().first();
    const links = infoBlock.find('a[href*="/manga/"]');
    if (links.length === 0) return;

    const mangaId = extractMangaId(links.first().attr('href'));
    if (!mangaId) return;

    const image = (infoBlock.find('img').first().attr('src') || '').trim();
    if (!image) return;

    const titleLink = links.length > 1 ? links.eq(1) : links.first();
    const title = cleanText(titleLink.text()) || mangaId;

    const statusText = cleanText(infoBlock.find('span.bg-accent.text-xs').first().text());
    const desc = cleanText(infoBlock.find('p.line-clamp-3').first().text());

    const manga = {
      mangaId,
      title,
      image,
      webURL: `${SITE_BASE}/manga/${encodeURIComponent(mangaId)}/`,
      medium: 'comics',
    };
    if (desc) manga.summary = desc;
    if (statusText.toLowerCase() === 'completed') manga.completed = true;
    results.push(manga);
  });
  return results;
}

function hasNextPage($, currentPage) {
  let maxPage = 0;
  $('button[onclick*="addSingularFilter"]').each((_, el) => {
    const onclick = $(el).attr('onclick') || '';
    const m = onclick.match(/addSingularFilter'\]\('page',\s*'(\d+)'/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxPage) maxPage = n;
    }
  });
  return maxPage > currentPage;
}

class Source {
  getSourceFeeds() {
    return [
      { id: 'updated', name: 'Updated' },
      { id: 'popular', name: 'Popular' },
      { id: 'rating', name: 'Rating' },
      { id: 'bookmarked', name: 'Trending' },
      { id: 'title', name: 'Title' },
    ];
  }

  async getSearchTags() {
    try {
      const body = await this.requestJSON(`${SITE_BASE}/api/v1/genres`);
      const tags = [];
      (body && Array.isArray(body.data) ? body.data : []).forEach((g) => {
        if (g && g.slug && g.name) tags.push({ id: g.slug, label: cleanText(g.name) });
      });
      return tags;
    } catch (e) {
      console.error('Rawkuma getSearchTags failed: ' + (e && e.message));
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'comics') {
      return { results: [] };
    }

    const page = (metadata && metadata.page) || 1;
    const feed = (request && request.feed) || 'updated';
    const query = (request && request.title) || '';
    const includedTags = (request && request.includedTags) || [];

    const sort = { updated: 'updated', popular: 'views', rating: 'rating', bookmarked: 'weekly', title: 'title' }[feed] || 'updated';
    const params = [`sort=${sort}`, `order=${sort === 'title' ? 'asc' : 'desc'}`, `page=${page}`, 'limit=24'];
    if (query) params.push(`q=${encodeURIComponent(query)}`);
    const first = includedTags.map((t) => t && t.id).filter(Boolean)[0];
    if (first) params.push(`genre=${encodeURIComponent(first)}`);

    const body = await this.requestJSON(`${SITE_BASE}/api/v1/series?${params.join('&')}`);
    const results = [];
    (body && Array.isArray(body.data) ? body.data : []).forEach((row) => {
      if (!row || !row.slug || !row.title) return;
      const manga = {
        mangaId: row.slug,
        title: cleanText(row.title),
        webURL: `${SITE_BASE}/series/${encodeURIComponent(row.slug)}`,
        medium: 'comics',
      };
      if (/^https?:\/\//.test(row.coverUrl || '')) manga.image = row.coverUrl;
      const rating = parseFloat(row.rating);
      if (Number.isFinite(rating) && rating > 0) manga.rating = rating;
      results.push(manga);
    });
    const pagination = (body && body.pagination) || {};
    const hasNext = results.length > 0 && Number(pagination.currentPage || page) < Number(pagination.totalPages || 0);

    return { results, metadata: hasNext ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const body = await this.requestJSON(`${SITE_BASE}/api/v1/series/${encodeURIComponent(mangaId)}`);
    const d = body && body.data;
    if (!d || !d.title) throw new Error('Rawkuma: title not found');

    const names = (list) => (Array.isArray(list) ? list.map((x) => cleanText(x && x.name)).filter(Boolean) : []);
    const authors = names(d.authors);
    names(d.artists).forEach((n) => {
      if (authors.indexOf(n) === -1) authors.push(n);
    });
    const synopsis = cleanText(String(d.synopsis || '').replace(/<hr\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' '));

    const mangaInfo = {
      title: cleanText(d.title),
      image: /^https?:\/\//.test(d.coverUrl || '') ? d.coverUrl : undefined,
      desc: synopsis,
      status: mapStatus(d.status),
      tags: names(d.genres),
      webURL: `${SITE_BASE}/series/${encodeURIComponent(mangaId)}`,
      medium: 'comics',
    };
    if (authors.length) mangaInfo.author = authors.join(', ');
    return { mangaInfo };
  }

  async getChapters(mangaId) {
    const raw = [];
    for (let page = 1; page <= 50; page++) {
      const body = await this.requestJSON(`${SITE_BASE}/api/v1/series/${encodeURIComponent(mangaId)}/chapters?limit=200&page=${page}`);
      const rows = body && Array.isArray(body.data) ? body.data : [];
      rows.forEach((row) => {
        if (!row || row.number === undefined || row.number === null) return;
        raw.push(row);
      });
      const totalPages = Number(body && body.pagination && body.pagination.totalPages) || 1;
      if (!rows.length || page >= totalPages) break;
    }

    raw.reverse();
    return raw.map((row) => {
      const number = Number(row.number);
      const chapter = {
        id: String(row.number),
        chapterId: String(row.number),
        name: cleanText(row.title) || `Chapter ${row.number}`,
        number: Number.isFinite(number) ? number : 0,
      };
      const time = Date.parse(row.publishedAt || '');
      if (!Number.isNaN(time)) chapter.time = time;
      return chapter;
    });
  }

  async getChapterDetails(mangaId, chapterId) {
    const url = `${SITE_BASE}/series/${encodeURIComponent(mangaId)}/chapter/${encodeURIComponent(chapterId)}`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);

    const pages = [];
    $('img.readerPage').each((_, el) => {
      const src = ($(el).attr('src') || '').trim();
      if (/^https?:\/\//.test(src) && pages.indexOf(src) === -1) pages.push(src);
    });
    if (pages.length === 0) throw new Error('Rawkuma: no pages found in this chapter');

    return { id: chapterId, mangaId, pages };
  }

  async requestJSON(url) {
    const manager = App.createRequestManager({});
    const request = App.createRequest({ url, method: 'GET', headers: { 'User-Agent': UA, Accept: 'application/json' } });
    const response = await manager.schedule(request);
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`HTTP ${response.status}`);
    }
    const data = response.data;
    return typeof data === 'string' ? JSON.parse(data) : data;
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

  async requestSearchCards(fields) {
    const manager = App.createRequestManager({});
    const body = Object.keys(fields)
      .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(fields[key])}`)
      .join('&');
    const request = App.createRequest({
      url: SEARCH_AJAX_URL,
      method: 'POST',
      headers: {
        'User-Agent': UA,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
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
      hosts: ['rawkuma.net'],
      match: (u) => /\/(wp-content\/uploads|WP-manga|uploads)\/.*-\d{2,4}x\d{2,4}\.(jpe?g|png|webp|gif)(\?.*)?$/i.test(u),
      high: (u) => (/\.gif(\?|$)/i.test(u) ? u : u.replace(/-\d{2,4}x\d{2,4}(\.(jpe?g|png|webp))(\?.*)?$/i, '$1$3')),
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
