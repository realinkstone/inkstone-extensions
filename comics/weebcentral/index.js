const SITE_BASE = 'https://weebcentral.com';
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const FEEDS = [
  { id: 'latest-updates', name: 'Latest Updates', sort: 'Latest Updates', order: 'Descending' },
  { id: 'recently-added', name: 'Recently Added', sort: 'Recently Added', order: 'Descending' },
  { id: 'popularity', name: 'Popularity', sort: 'Popularity', order: 'Descending' },
  { id: 'subscribers', name: 'Subscribers', sort: 'Subscribers', order: 'Descending' },
  { id: 'alphabet', name: 'Alphabet', sort: 'Alphabet', order: 'Ascending' },
];
const FEED_BY_ID = {};
FEEDS.forEach((f) => { FEED_BY_ID[f.id] = f; });

const PAGE_SIZE = 32;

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

function parseChapterNumber(name) {
  const match = (name || '').match(/(?:ch(?:apter)?\.?\s*)?([\d.]+)/i);
  return match ? parseFloat(match[1]) : 0;
}

function extractSeriesId(href) {
  const m = (href || '').match(/\/series\/([^/?#]+)/);
  return m ? m[1] : '';
}

function extractChapterId(href) {
  const m = (href || '').match(/\/chapters\/([^/?#]+)/);
  return m ? m[1] : '';
}

function findLI($, label) {
  let found = null;
  $('li').each((_, li) => {
    const strongText = cleanText($(li).children('strong').first().text()).replace(/:$/, '');
    if (strongText === label) {
      found = $(li);
      return false;
    }
  });
  return found;
}

function parseSearchResultsPage($) {
  const results = [];
  $('article.bg-base-300').each((_, el) => {
    const article = $(el);
    const titleLink = article.find('a.line-clamp-1').first();
    const href = titleLink.attr('href') || '';
    const mangaId = extractSeriesId(href);
    const title = cleanText(titleLink.text());
    if (!mangaId || !title) return;

    const image = (article.find('picture img').first().attr('src') || '').trim();

    let author = '';
    let tags = [];
    let status = '';
    article.find('strong').each((_, strongEl) => {
      const $strong = $(strongEl);
      const label = cleanText($strong.text()).replace(/:$/, '');
      const container = $strong.parent();
      if (label === 'Author(s)') {
        author = container
          .find('a')
          .map((_i, a) => cleanText($(a).text()))
          .get()
          .filter(Boolean)
          .join(', ');
      } else if (label === 'Tag(s)') {
        tags = container
          .find('span')
          .map((_i, s) => cleanText($(s).text()).replace(/,$/, ''))
          .get()
          .filter(Boolean);
      } else if (label === 'Status') {
        status = cleanText(container.find('span').first().text());
      }
    });

    const manga = {
      mangaId,
      title,
      image,
      webURL: `${SITE_BASE}/series/${mangaId}`,
      medium: 'comics',
    };
    if (author) manga.author = author;
    if (tags.length > 0) manga.tags = tags;
    if (mapStatus(status) === 'COMPLETED') manga.completed = true;
    results.push(manga);
  });
  return results;
}

class Source {
  getSourceFeeds() {
    return FEEDS.map((f) => ({ id: f.id, name: f.name }));
  }

  async getSearchTags() {
    try {
      const html = await this.requestHTML(`${SITE_BASE}/search`);
      const $ = cheerio.load(html);
      const tags = [];
      $('input[id^="tag-"][id$="-value"]').each((_, el) => {
        const label = cleanText($(el).attr('value'));
        if (label) tags.push({ id: label, label });
      });
      return tags;
    } catch (e) {
      console.error('WeebCentral getSearchTags failed: ' + (e && e.message));
      return [];
    }
  }

  async getSearchResults(request, metadata) {
    if (request && request.medium && request.medium !== 'comics') {
      return { results: [] };
    }

    const query = (request && request.title) || '';
    const feedId = (request && request.feed) || 'latest-updates';
    const feed = FEED_BY_ID[feedId] || FEED_BY_ID['latest-updates'];
    const includedTags = (request && request.includedTags) || [];
    const excludedTags = (request && request.excludedTags) || [];
    const offset = (metadata && metadata.offset) || 0;

    const params = [`limit=${PAGE_SIZE}`, `offset=${offset}`, 'display_mode=Full+Display'];
    if (query) {
      params.push(`text=${encodeURIComponent(query)}`);
      params.push('sort=Best+Match');
      params.push('order=Descending');
    } else {
      params.push(`sort=${encodeURIComponent(feed.sort)}`);
      params.push(`order=${encodeURIComponent(feed.order)}`);
    }
    includedTags.forEach((t) => {
      if (t && t.id) params.push(`included_tag=${encodeURIComponent(t.id)}`);
    });
    excludedTags.forEach((t) => {
      if (t && t.id) params.push(`excluded_tag=${encodeURIComponent(t.id)}`);
    });

    const url = `${SITE_BASE}/search/data?${params.join('&')}`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);
    const results = parseSearchResultsPage($);
    const hasNext = $('button[hx-get*="/search/data"]').length > 0;

    return {
      results,
      metadata: results.length > 0 && hasNext ? { offset: offset + PAGE_SIZE } : undefined,
    };
  }

  async getMangaDetails(mangaId) {
    const url = `${SITE_BASE}/series/${encodeURIComponent(mangaId)}`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);

    const title = cleanText($('h1').first().text()) || mangaId;

    const ogImage = $('meta[property="og:image"]').attr('content');
    const pictureImage = $('picture img').first().attr('src');
    const image = (ogImage || pictureImage || '').trim();

    const authorLI = findLI($, 'Author(s)');
    const author = authorLI
      ? authorLI
          .find('a')
          .map((_i, a) => cleanText($(a).text()))
          .get()
          .filter(Boolean)
          .join(', ')
      : '';

    const tagsLI = findLI($, 'Tags(s)');
    const tags = tagsLI
      ? tagsLI
          .find('a')
          .map((_i, a) => cleanText($(a).text()))
          .get()
          .filter(Boolean)
      : [];

    const statusLI = findLI($, 'Status');
    const status = mapStatus(statusLI ? statusLI.find('a').first().text() : '');

    const descLI = findLI($, 'Description');
    const desc = descLI ? cleanText(descLI.find('p').first().text()) : '';

    return {
      mangaInfo: {
        title,
        image,
        author,
        desc,
        status,
        tags,
        webURL: url,
        medium: 'comics',
      },
    };
  }

  async getChapters(mangaId) {
    const url = `${SITE_BASE}/series/${encodeURIComponent(mangaId)}/full-chapter-list`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);

    const raw = [];
    $('a[href^="/chapters/"]').each((_, a) => {
      const $a = $(a);
      const href = $a.attr('href') || '';
      const chapterId = extractChapterId(href);
      if (!chapterId) return;

      const nameSpan = $a.find('span.grow').first().children('span').first();
      const name = cleanText(nameSpan.text());
      const dateText = $a.find('time').first().attr('datetime');
      const time = dateText ? Date.parse(dateText) : undefined;

      raw.push({ chapterId, name, time });
    });

    raw.reverse();

    let lastNumber = -Infinity;
    return raw.map((r) => {
      let number = parseChapterNumber(r.name);
      if (number <= lastNumber) {
        number = Math.round((lastNumber + 0.0001) * 10000) / 10000;
      }
      lastNumber = number;

      const chapter = { id: r.chapterId, chapterId: r.chapterId, name: r.name, number };
      if (r.time !== undefined && !Number.isNaN(r.time)) chapter.time = r.time;
      return chapter;
    });
  }

  async getChapterDetails(mangaId, chapterId) {
    const url = `${SITE_BASE}/chapters/${encodeURIComponent(chapterId)}/images`;
    const html = await this.requestHTML(url);
    const $ = cheerio.load(html);

    const pages = [];
    $('img').each((_, img) => {
      const src = ($(img).attr('src') || '').trim();
      if (/^https?:\/\//.test(src)) pages.push(src);
    });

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
