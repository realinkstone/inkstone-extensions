const SITE_BASE = 'https://manhwahq.com';
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const FEED_SORT = {
  latest: undefined,
  popular: 'popular',
  rating: 'rating',
  az: 'alphabetical',
};

const MONTHS = {
  Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5,
  Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11,
};

function qs(params) {
  return Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
    .join('&');
}

function cleanText(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

function mapStatus(text) {
  const s = (text || '').toLowerCase();
  if (s.includes('ongoing')) return 'ONGOING';
  if (s.includes('complet')) return 'COMPLETED';
  if (s.includes('hiatus')) return 'HIATUS';
  if (s.includes('cancel') || s.includes('dropped')) return 'CANCELLED';
  return 'UNKNOWN';
}

function parseReleaseDate(text) {
  if (!text) return undefined;
  const m = text.trim().match(/^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})$/);
  if (!m) return undefined;
  const mon = MONTHS[m[1]];
  if (mon === undefined) return undefined;
  const day = parseInt(m[2], 10);
  const year = parseInt(m[3], 10);
  return Date.UTC(year, mon, day);
}

function chapterIdToNumber(chapterId) {
  const m = (chapterId || '').match(/chapter-(\d+(?:\.\d+)?)/);
  return m ? parseFloat(m[1]) : 0;
}

function mangaIdFromHref(href) {
  const m = (href || '').match(/^\/title\/([^/?#]+)\/?(?:[?#]|$)/);
  return m ? m[1] : '';
}

function encodePiece(piece) {
  let raw = piece || '';
  try {
    raw = decodeURIComponent(raw);
  } catch (e) {
  }
  return encodeURIComponent(raw);
}

function isPlainNumberBasename(url) {
  const base = (url.split('/').pop() || '').replace(/\.[a-zA-Z0-9]+$/, '');
  return /^\d+$/.test(base);
}

function stripTrailingCreditImage(pages) {
  if (pages.length < 2) return pages;
  const allButLast = pages.slice(0, -1);
  if (allButLast.every(isPlainNumberBasename) && !isPlainNumberBasename(pages[pages.length - 1])) {
    return allButLast;
  }
  return pages;
}

function parseCards($, ratingHint) {
  const results = [];
  const seen = new Set();

  $('a[href^="/title/"]').each((_, el) => {
    const $el = $(el);
    const mangaId = mangaIdFromHref($el.attr('href'));
    if (!mangaId || seen.has(mangaId)) return;

    const box = $el.parent();
    const title = cleanText($el.attr('title') || $el.find('img').first().attr('alt') || box.attr('title') || '');
    if (!title) return;

    const image = ($el.find('img').first().attr('src') || '').trim();
    if (!image) return;

    seen.add(mangaId);

    const manga = {
      mangaId,
      title,
      image,
      webURL: `${SITE_BASE}/title/${mangaId}`,
      medium: 'comics',
    };

    if (ratingHint) manga.ageRating = ratingHint;

    const info = box.find('a[href^="/title/"]').filter((__, a2) => $(a2).attr('href') !== $el.attr('href')).first();
    let typeText = '';
    info.find('div').each((__, d) => {
      if ($(d).children().length > 0) return;
      const t = cleanText($(d).text());
      if (!t) return;
      const chapMatch = t.match(/^Ch(?:ap(?:ter)?)?\.?\s*(\d+(?:\.\d+)?)$/i);
      if (chapMatch && manga.chapters === undefined) manga.chapters = parseFloat(chapMatch[1]);
      else if (/^(Manga|Manhwa|Manhua|Webtoon|Comic|Novel|OEL|Doujinshi)$/i.test(t) && !typeText) typeText = t;
    });
    if (typeText) manga.tags = [typeText];

    results.push(manga);
  });

  return results;
}

class Source {
  getSourceFeeds() {
    return [
      { id: 'latest', name: 'Latest Updates' },
      { id: 'popular', name: 'Most Popular' },
      { id: 'rating', name: 'Top Rated' },
      { id: 'az', name: 'A-Z' },
    ];
  }

  async getSearchTags() {
    try {
      const html = await this.requestHTML(`${SITE_BASE}/browse`);
      const $ = cheerio.load(html);
      const seen = new Set();
      const tags = [];
      $('select').each((_, sel) => {
        const options = $(sel).find('option');
        if (cleanText(options.first().text()) !== 'All Genres') return;
        options.each((__, o) => {
          const id = cleanText($(o).attr('value'));
          if (!id || seen.has(id)) return;
          seen.add(id);
          tags.push({ id, label: cleanText($(o).text()) || id });
        });
      });
      return tags;
    } catch (e) {
      console.error('ManhwaHQ getSearchTags failed: ' + (e && e.message));
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'comics') {
      return { results: [] };
    }

    const query = (request && request.title) || '';
    const feedId = (request && request.feed) || 'latest';
    const includedTags = (request && request.includedTags) || [];
    const page = (metadata && metadata.page) || 1;

    const params = { page };
    if (query) params.search = query;
    const sortParam = FEED_SORT[feedId];
    if (sortParam) params.sort = sortParam;
    if (includedTags.length > 0 && includedTags[0] && includedTags[0].id) {
      params.genre = includedTags[0].id;
    }

    const url = `${SITE_BASE}/browse?${qs(params)}`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);
    const wanted = includedTags.map((t) => String((t && t.id) || '').toLowerCase());
    const hint = wanted.indexOf('adult') !== -1 ? 18 : wanted.indexOf('mature') !== -1 ? 16 : undefined;
    const results = parseCards($, hint);

    return { results, metadata: results.length > 0 ? { page: page + 1 } : undefined };
  }

  async getMangaDetails(mangaId) {
    const url = `${SITE_BASE}/title/${encodePiece(mangaId)}`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);

    const title = cleanText($('h1').first().text()) || mangaId;
    const image = ($('meta[property="og:image"]').attr('content') || '').trim();

    const desc = this.extractDescription($);
    const series = this.readSeries($);
    const author = (series.author || [])
      .map((a) => cleanText(a && a.name))
      .filter(Boolean)
      .join(', ') || this.fieldValue($, 'Author');
    const status = mapStatus(series.creativeWorkStatus || this.fieldValue($, 'Status'));

    const tags = [];
    const seenTags = new Set();
    const addTag = (value) => {
      const t = cleanText(value);
      if (t && !seenTags.has(t)) {
        seenTags.add(t);
        tags.push(t);
      }
    };
    (Array.isArray(series.genre) ? series.genre : []).forEach(addTag);
    if (tags.length === 0) {
      $('a[href^="/browse?genre="][title^="Filter by "]').each((_, el) => addTag($(el).text()));
    }

    const mangaInfo = {
      title,
      image,
      desc,
      status,
      tags,
      webURL: url,
      medium: 'comics',
    };
    if (author) mangaInfo.author = author;

    if (tags.indexOf('Adult') !== -1) mangaInfo.ageRating = 18;
    else if (tags.indexOf('Mature') !== -1) mangaInfo.ageRating = 16;

    return { mangaInfo };
  }

  extractDescription($) {
    const comic = this.readSeries($);
    if (comic.description) return cleanText(String(comic.description).split(/\s-{3}\s/)[0]);
    return cleanText($('meta[name="description"]').attr('content') || '');
  }

  readSeries($) {
    let found = {};
    $('script[type="application/ld+json"]').each((_, el) => {
      try {
        const parsed = JSON.parse($(el).html());
        const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed && parsed['@graph']) ? parsed['@graph'] : [parsed];
        const hit = list.find((x) => x && [].concat(x['@type'] || []).indexOf('ComicSeries') !== -1);
        if (hit) {
          found = hit;
          return false;
        }
      } catch (e) {
      }
    });
    return found;
  }

  fieldValue($, label) {
    let value = '';
    $('span').each((_, el) => {
      const t = cleanText($(el).text());
      if (t === label) {
        const next = $(el).next('span');
        value = cleanText(next.attr('title') || next.text());
        return false;
      }
    });
    return value;
  }

  async getChapters(mangaId) {
    const url = `${SITE_BASE}/title/${encodePiece(mangaId)}`;
    const html = await this.requestHTML(url);

    const raw = [];
    const seen = new Set();
    const re = /\{\\"id\\":\\"[^"\\]*\\",\\"mangaId\\":\\"[^"\\]*\\",\\"title\\":\\"((?:[^"\\]|\\\\.)*?)\\",\\"slug\\":\\"[^"\\]*\\",\\"urlCode\\":\\"(\d+)\\",\\"chapterNumber\\":(-?\d+(?:\.\d+)?),\\"releasedAt\\":(?:\\"([^"\\]*)\\"|null)/g;
    let m;
    while ((m = re.exec(html))) {
      const chapterId = `${m[2]}-chapter-${m[3]}`;
      if (seen.has(chapterId)) continue;
      seen.add(chapterId);
      let name = m[1];
      try {
        name = JSON.parse(`"${m[1]}"`);
      } catch (e) {
      }
      raw.push({ chapterId, name: cleanText(name), number: parseFloat(m[3]), date: m[4] });
    }

    if (raw.length > 0) {
      raw.sort((a, b) => a.number - b.number);
      return raw.map((r) => {
        const chapter = {
          id: r.chapterId,
          chapterId: r.chapterId,
          name: r.name || `Chapter ${r.number}`,
          number: r.number,
        };
        const time = r.date ? Date.parse(r.date) : NaN;
        if (!Number.isNaN(time)) chapter.time = time;
        return chapter;
      });
    }

    const $ = cheerio.load(html);
    const rows = [];
    $('a[href^="/title/"]').each((_, el) => {
      const mm = ($(el).attr('href') || '').match(/^\/title\/[^/?#]+\/([^/?#]+)/);
      if (!mm || seen.has(mm[1])) return;
      const label = cleanText($(el).find('span').first().text());
      if (!/^Ch\.?\s*\d/i.test(label)) return;
      seen.add(mm[1]);
      rows.push({ chapterId: mm[1], name: label });
    });
    rows.reverse();
    return rows.map((r) => ({ id: r.chapterId, chapterId: r.chapterId, name: r.name, number: chapterIdToNumber(r.chapterId) }));
  }

  async getChapterDetails(mangaId, chapterId) {
    const url = `${SITE_BASE}/title/${encodePiece(mangaId)}/${encodePiece(chapterId)}`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);

    const found = [];
    $('img[id^="page-"]').each((_, el) => {
      const src = ($(el).attr('src') || '').trim();
      if (/^https?:\/\//.test(src)) found.push(src);
    });
    const pages = stripTrailingCreditImage(found);
    if (pages.length === 0) throw new Error('ManhwaHQ: no pages found in this chapter');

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
      match: (u) => /\/uploads\/covers\/[^/]+_card\.webp/.test(u),
      high: (u) => u.replace(/_card\.webp/, '.webp'),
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
